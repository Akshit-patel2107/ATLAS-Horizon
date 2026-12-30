from pathlib import Path


def test_no_server_secrets_in_frontend_source():
    web_src = Path(__file__).resolve().parents[2] / "apps" / "web" / "src"
    forbidden = [
        "ATLAS_SECRET_KEY",
        "ATLAS_ENCRYPTION_KEY",
        "ATLAS_OPENAI_API_KEY",
        "atlas-dev-only-change-in-production",
        "BEGIN PRIVATE KEY",
    ]
    for path in web_src.rglob("*"):
        if path.is_file() and path.suffix in (".ts", ".tsx", ".js", ".jsx"):
            text = path.read_text(encoding="utf-8", errors="ignore")
            for needle in forbidden:
                assert needle not in text, f"Forbidden secret token '{needle}' found in {path}"
