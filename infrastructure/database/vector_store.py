import hashlib
import json
import math
import re
from typing import Iterable

import numpy as np
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from atlas_infra.database.models import KnowledgeEmbedding

EMBEDDING_DIM = 128


def compute_text_embedding(text_input: str, dim: int = EMBEDDING_DIM) -> list[float]:
    """
    Deterministic L2-normalized 128-dim hashed unigram+bigram embedding.
    Produces identical vectors across PostgreSQL+pgvector and SQLite environments
    without requiring external embedding API keys.
    """
    tokens = re.findall(r"[a-z0-9]{2,}", text_input.lower())
    vec = np.zeros(dim, dtype=float)
    features = list(tokens) + [f"{tokens[i]}_{tokens[i+1]}" for i in range(len(tokens) - 1)]
    for feat in features:
        digest = hashlib.blake2b(feat.encode("utf-8"), digest_size=8).digest()
        val = int.from_bytes(digest, "little")
        idx = val % dim
        sign = 1.0 if ((val >> 8) & 1) == 0 else -1.0
        vec[idx] += sign
    norm = float(np.linalg.norm(vec))
    if norm > 0:
        vec /= norm
    return [round(float(x), 6) for x in vec]


def cosine_similarity(a: Iterable[float], b: Iterable[float]) -> float:
    va = np.array(list(a), dtype=float)
    vb = np.array(list(b), dtype=float)
    na = float(np.linalg.norm(va))
    nb = float(np.linalg.norm(vb))
    if na == 0 or nb == 0:
        return 0.0
    return float(np.dot(va, vb) / (na * nb))


async def upsert_knowledge_embeddings(session: AsyncSession, chunks: list[dict]) -> int:
    """Upserts Layer A static financial knowledge chunks into SQL + pgvector."""
    bind = session.get_bind()
    dialect = bind.dialect.name if bind is not None else "sqlite"
    count = 0
    for ch in chunks:
        vec = compute_text_embedding(f"{ch['title']}\n{ch['text']}")
        vec_json = json.dumps(vec)
        res = await session.execute(select(KnowledgeEmbedding).where(KnowledgeEmbedding.doc_id == ch["doc_id"]))
        row = res.scalar_one_or_none()
        if row is None:
            row = KnowledgeEmbedding(
                doc_id=ch["doc_id"],
                title=ch["title"],
                layer=ch.get("layer", "STATIC_KNOWLEDGE"),
                source=ch["source"],
                content=ch["text"],
                embedding_json=vec_json,
            )
            session.add(row)
        else:
            row.title = ch["title"]
            row.source = ch["source"]
            row.content = ch["text"]
            row.embedding_json = vec_json
        await session.flush()
        if dialect == "postgresql":
            vec_literal = "[" + ",".join(str(x) for x in vec) + "]"
            await session.execute(
                text("UPDATE knowledge_embeddings SET embedding = CAST(:vec AS vector) WHERE doc_id = :doc_id"),
                {"vec": vec_literal, "doc_id": ch["doc_id"]},
            )
        count += 1
    await session.commit()
    return count


async def query_knowledge_embeddings(session: AsyncSession, query: str, top_k: int = 3) -> list[dict]:
    """
    Uses pgvector `<=>` cosine distance on PostgreSQL and identical numpy cosine similarity on SQLite.
    """
    q_vec = compute_text_embedding(query)
    bind = session.get_bind()
    dialect = bind.dialect.name if bind is not None else "sqlite"

    if dialect == "postgresql":
        vec_literal = "[" + ",".join(str(x) for x in q_vec) + "]"
        rows = (
            await session.execute(
                text(
                    "SELECT doc_id, title, layer, source, content, "
                    "1 - (embedding <=> CAST(:vec AS vector)) AS score "
                    "FROM knowledge_embeddings "
                    "ORDER BY embedding <=> CAST(:vec AS vector) LIMIT :k"
                ),
                {"vec": vec_literal, "k": top_k},
            )
        ).all()
        return [
            {
                "doc_id": r[0],
                "title": r[1],
                "layer": r[2],
                "source": r[3],
                "text": r[4],
                "score": round(float(r[5]), 4),
            }
            for r in rows
        ]

    rows = (await session.execute(select(KnowledgeEmbedding))).scalars().all()
    scored = []
    for r in rows:
        emb = json.loads(r.embedding_json)
        s = cosine_similarity(q_vec, emb)
        scored.append(
            {
                "doc_id": r.doc_id,
                "title": r.title,
                "layer": r.layer,
                "source": r.source,
                "text": r.content,
                "score": round(s, 4),
            }
        )
    scored.sort(key=lambda x: x["score"], reverse=True)
    return scored[:top_k]
