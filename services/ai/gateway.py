from typing import Optional
import httpx
from atlas_api.core.config import get_settings


class ModelGateway:
    """
    Replaceable LLM gateway supporting local Ollama, OpenAI-compatible servers (llama.cpp),
    and an honest deterministic-tools-only fallback when no model endpoint is reachable.
    """

    async def generate_synthesis(self, *, system_prompt: str, user_prompt: str) -> dict:
        settings = get_settings()

        if settings.openai_base_url and settings.openai_model:
            try:
                headers = {"Content-Type": "application/json"}
                if settings.openai_api_key:
                    headers["Authorization"] = f"Bearer {settings.openai_api_key}"
                async with httpx.AsyncClient(timeout=15.0) as client:
                    resp = await client.post(
                        f"{settings.openai_base_url.rstrip('/')}/v1/chat/completions",
                        headers=headers,
                        json={
                            "model": settings.openai_model,
                            "messages": [
                                {"role": "system", "content": system_prompt},
                                {"role": "user", "content": user_prompt},
                            ],
                            "temperature": 0.1,
                        },
                    )
                    resp.raise_for_status()
                    text = resp.json()["choices"][0]["message"]["content"]
                    return {
                        "provider": "openai_compatible",
                        "model": settings.openai_model,
                        "llmAvailable": True,
                        "text": text,
                        "note": "Synthesized via OpenAI-compatible local/hosted endpoint over verified tool evidence.",
                    }
            except Exception as exc:
                return {
                    "provider": "openai_compatible",
                    "model": settings.openai_model,
                    "llmAvailable": False,
                    "text": None,
                    "note": f"Configured LLM endpoint unreachable ({exc}); operating in deterministic-tools-only mode.",
                }

        if settings.ai_provider == "ollama" and settings.ollama_base_url:
            try:
                async with httpx.AsyncClient(timeout=4.0) as client:
                    resp = await client.post(
                        f"{settings.ollama_base_url.rstrip('/')}/api/chat",
                        json={
                            "model": settings.ollama_model,
                            "stream": False,
                            "messages": [
                                {"role": "system", "content": system_prompt},
                                {"role": "user", "content": user_prompt},
                            ],
                            "options": {"temperature": 0.1},
                        },
                    )
                    resp.raise_for_status()
                    text = resp.json().get("message", {}).get("content")
                    if text:
                        return {
                            "provider": "ollama",
                            "model": settings.ollama_model,
                            "llmAvailable": True,
                            "text": text,
                            "note": f"Synthesized locally via Ollama ({settings.ollama_model}) over verified tool evidence.",
                        }
            except Exception:
                pass

        return {
            "provider": "deterministic-tools-only",
            "model": "none-configured",
            "llmAvailable": False,
            "text": None,
            "note": "No local Ollama or LLM server reachable; ATLAS returned verified deterministic tool outputs and RAG knowledge citations without fabricating LLM prose.",
        }


model_gateway = ModelGateway()
