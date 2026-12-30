# ATLAS Horizon — Data Dictionary (`DATA_DICTIONARY.md`)

| Domain | Table / Entity | Key Fields | Notes |
|---|---|---|---|
| **Security Master** | `instruments`, `instrument_identifiers` | `isin` (PK), `nse_symbol`, `bse_code`, `series` (`EQ`/`BE`/`SM`/`ETF`), `segment`, `lot_size`, `tick_size`, `status` (`ACTIVE`/`SUSPENDED`/`DELISTED`/`RENAMED`) | Maps NSE, BSE, and broker identifiers to immutable ISINs |
| **Daily & Intraday Bars** | `daily_bars` (DuckDB/Parquet), `intraday_bars` | `isin`, `exchange`, `trade_date`, `open`, `high`, `low`, `close`, `adj_close`, `prev_close`, `volume`, `turnover_inr`, `deliv_qty`, `deliv_pct`, `source`, `status`, `quality` | Keeps both unadjusted (`close`) and split/bonus adjusted (`adj_close`) series |
| **Corporate Actions** | `corporate_actions` | `isin`, `ex_date`, `action_type` (`SPLIT`/`BONUS`/`DIVIDEND`), `ratio_num`, `ratio_den`, `notes` | Applied backward to produce continuous adjusted charts |
| **Derivatives** | `option_snapshots` (DuckDB/Parquet) | `trad_dt`, `symbol`, `fin_instrm_tp`, `expiry`, `strike`, `option_type`, `open`, `high`, `low`, `close`, `settle_price`, `oi`, `oi_change`, `volume` | Sourced from NSE UDiFF F&O Bhavcopy (`BhavCopy_NSE_FO`) |
| **Mutual Funds & Macro** | `amfi_nav`, `macro_series` | `scheme_code`, `isin_growth`, `scheme_name`, `nav`, `nav_date` | Sourced from official `AMFI NAVAll.txt` and RBI RSS |
| **News & Events** | `news_items`, `news_links` | `id`, `title`, `publisher`, `published_at`, `url`, `isin`, `dedup_hash` | Publisher RSS feeds, deduplicated and attributed |
| **User Workspace** | `users`, `sessions`, `broker_connections`, `watchlists`, `alerts`, `research_trails`, `notes`, `portfolios`, `transactions`, `paper_orders`, `backtest_runs`, `ai_runs` | `user_id` (FK), Fernet-encrypted token columns, recovery code hash | Strictly isolated per user |
| **Data Health** | `ingestion_jobs`, `quality_issues` | `job_id`, `source`, `status`, `rows_ingested`, `quarantined_count`, `mismatch_count`, `ran_at` | Tracks NSE/BSE daily reconciliation & quarantined rows |
