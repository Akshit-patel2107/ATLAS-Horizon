# Changelog — ATLAS Horizon (Void & Ivory Observatory)

## 2026-12-30 — Unified Void/Ivory Observatory UX & Full Product Integration
- **Design Language & Palette Unification:** Unified homepage and inner terminal under `#0D0D0D` Void, `#151515` Surface, `#EEEAE4` Ivory (`▲` gains / hollow candles), `#8A8782` Ash, `#B99C72` Amber, and `#B8796A` Clay (`▼` losses / filled candles). Replaced skeleton placeholders with an animated cross-pixel Particle Convergence loader (`InstrumentSkeleton`).
- **Dot-Matrix Homepage (`/`):** Built the Magnolia cross-pixel bloom (`#bloom`), Bayer 4×4 ordered-dithered rotating orb (`#orb`), and two reaching particle figures over flowing contours (`#land`) alongside interactive Sector Explorer, live `AtlasChart` preview, Opportunity Radar hairline table, live Risk Before Entry widget, FAQ, and deep links into every `/app?stage=...` module.
- **No-Sidebar Observatory Navigation (`/app`):** Removed the fixed left sidebar in favor of top **Investigation Trail** breadcrumbs (`NSE → Today → ...`), `⌘K` Command Bar, Beginner/Expert depth toggle, Bottom-Centre floating **Orbit Switcher**, tabbed Right **Context Rail** (`ATLAS Read`, `Watch (8)` sparklines, `Wire & Notes`), and expandable bottom **`Ask ATLAS`** dock (`Expand Full Screen` / `Dock to Bottom`).
- **Opportunity Radar Radial Field:** Added a concentric SVG Radial Signal Field (`Closer = Stronger`) alongside the sortable screener table in `RadarStage`.
- **Verification:** Rebuilt clean (`tsc`: 0, `vitest`: 3/3, `next build`: 0), passed `pytest` (`33 passed, 1 skipped` Postgres), Playwright E2E (`2/2`), and 4-viewport Chromium audit (`AFTER_AUDIT_TOTAL=41 BAD=0`).

## 2026-12-30 — 91-Session Archive, Standout Features, Groww & Gemini/Ollama Integration
- **Full 91-Session NSE/BSE Archive (`Aug–Dec 2026`):** Expanded Bhavcopy pipeline to **91** CM archives (`7,529` ISINs, `341,705` daily equity bars, `15,197` index bars, `43,633` F&O contracts), fixed F&O IV via put-call parity synthetic forward, and updated AMFI `NAVAll.txt` parser for the 8-column `portal.amfiindia.com` format.
- **Standout Modules, CORS/Rate-Limit & Legal Package:** Built `ATLAS Read`, `Thesis Tracker`, `Filing Changes` diff, `Trading Mirror` + `Risk Before Entry`, purged walk-forward `Forecasting`, read-only `GrowwPrivateAdapter`, `GeminiGateway`, `docs/LEGAL.md`, and DPDP export/deletion routes.
