import math
import re
from collections import Counter
from dataclasses import dataclass
from pathlib import Path
from typing import Optional

from atlas_api.core.config import get_settings


@dataclass(frozen=True)
class KnowledgeChunk:
    doc_id: str
    title: str
    layer: str  # STATIC_KNOWLEDGE
    source: str
    text: str
    tokens: Counter


def _tokenize(text: str) -> list[str]:
    return re.findall(r"[a-z0-9]{2,}", text.lower())


class FinancialRAGEngine:
    """Layer A Static Financial Knowledge retrieval engine."""

    def __init__(self, knowledge_dir: Optional[str] = None):
        self.knowledge_dir = Path(knowledge_dir or get_settings().knowledge_dir)
        self._chunks: list[KnowledgeChunk] = []
        self._idf: dict[str, float] = {}

    def load(self) -> None:
        self._chunks.clear()
        if not self.knowledge_dir.exists():
            return
        for md_path in sorted(self.knowledge_dir.glob("*.md")):
            raw = md_path.read_text(encoding="utf-8")
            sections = re.split(r"\n(?=## )", raw)
            doc_title = raw.splitlines()[0].lstrip("# ").strip() if raw.splitlines() else md_path.stem
            for idx, sec in enumerate(sections):
                text = sec.strip()
                if not text:
                    continue
                sec_title = text.splitlines()[0].lstrip("# ").strip()
                toks = Counter(_tokenize(text))
                self._chunks.append(
                    KnowledgeChunk(
                        doc_id=f"{md_path.stem}:{idx}",
                        title=f"{doc_title} — {sec_title}",
                        layer="STATIC_KNOWLEDGE",
                        source=f"data/knowledge/{md_path.name}",
                        text=text,
                        tokens=toks,
                    )
                )
        n_docs = max(len(self._chunks), 1)
        df: Counter[str] = Counter()
        for ch in self._chunks:
            df.update(ch.tokens.keys())
        self._idf = {tok: math.log((n_docs + 1) / (cnt + 1)) + 1.0 for tok, cnt in df.items()}

    def retrieve(self, query: str, top_k: int = 3) -> list[KnowledgeChunk]:
        if not self._chunks:
            self.load()
        q_toks = Counter(_tokenize(query))
        if not q_toks or not self._chunks:
            return []

        def _score(chunk: KnowledgeChunk) -> float:
            num = sum(q_toks[t] * chunk.tokens[t] * (self._idf.get(t, 1.0) ** 2) for t in q_toks if t in chunk.tokens)
            if num == 0:
                return 0.0
            q_norm = math.sqrt(sum((v * self._idf.get(t, 1.0)) ** 2 for t, v in q_toks.items()))
            c_norm = math.sqrt(sum((v * self._idf.get(t, 1.0)) ** 2 for t, v in chunk.tokens.items()))
            return num / max(q_norm * c_norm, 1e-9)

        scored = sorted(self._chunks, key=_score, reverse=True)
        return [c for c in scored[:top_k] if _score(c) > 0]


rag_engine = FinancialRAGEngine()
