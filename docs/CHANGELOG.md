# ATLAS Horizon — Changelog (`CHANGELOG.md`)

## 2026-12-30 — Obsidian Instrument Transition (Phase 0 Audit & Phase 1 Setup)
- Audited prior `#F5F8F2`/`#398B78` build against the Obsidian Instrument Master Build Prompt (Part A & Part B).
- Removed Yahoo Finance historical CSVs, `providers/public/`, and `historicalTourData.json` as source-of-truth datasets.
- Staged official NSE UDiFF Cash, Delivery, Indices, F&O, and BSE UDiFF Cash bhavcopies in `data/raw/bhavcopy/`.
- Self-hosted `BodoniModa.woff2` and `InstrumentSans.woff2` under `apps/web/src/fonts/`.
- Saved visual motion reference to `design-reference/atlas-horizon.html`.
- Initialized Git repository and added `docs/SOURCES.md`, `DECISIONS.md`, `DATA_DICTIONARY.md`, `FEATURE_STATUS.md`.
