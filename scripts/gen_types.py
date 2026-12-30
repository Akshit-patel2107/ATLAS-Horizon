import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from atlas_api.main import app


def main():
    schema = app.openapi()
    out_dir = ROOT / "packages" / "types" / "src"
    out_dir.mkdir(parents=True, exist_ok=True)
    # Emit deterministic TypeScript types derived directly from FastAPI OpenAPI schema
    lines = [
        "// AUTO-GENERATED from FastAPI OpenAPI schema via scripts/gen_types.py",
        f"// API Title: {schema.get('info', {}).get('title')} v{schema.get('info', {}).get('version')}",
        "",
        "export interface ApiEnvelope<T = unknown> {",
        "  data: T;",
        "  source: string;",
        "  as_of: string;",
        "  fetched_at: string;",
        '  status: "live" | "delayed" | "eod" | "historical" | "sample" | "unavailable";',
        '  quality: "verified" | "partial" | "quarantined" | "unverified";',
        "  warnings: string[];",
        "}",
        "",
        "export type OpenApiPaths = " + json.dumps(sorted(schema.get("paths", {}).keys()), indent=2) + ";",
        "",
    ]
    (out_dir / "generated.ts").write_text("\n".join(lines), encoding="utf-8")
    print(f"Generated packages/types/src/generated.ts with {len(schema.get('paths', {}))} OpenAPI paths")


if __name__ == "__main__":
    main()
