# Draft Privacy Policy — ATLAS Horizon *(For Indian Legal Counsel Review)*

**[DRAFT — NOT LEGAL ADVICE. REVIEW UNDER INDIA DPDP ACT REQUIRED BEFORE PUBLIC LAUNCH.]**

1. **Data Fiduciary Notice:** ATLAS Horizon collects account identifiers (email, display name), hashed passwords, user-uploaded trade CSVs/journals, theses, and encrypted per-user broker OAuth tokens strictly to provide requested analytical tools inside the user's isolated account.
2. **Explicit Consent & Purpose Limitation:** Optional AI synthesis (`Gemini` or local `Ollama`) and encrypted broker synchronization are strictly opt-in. Personal portfolio holdings and trade logs are **never** sent to free-tier external AI endpoints.
3. **Zero Cross-User Sharing:** Each user's records are isolated by authenticated `user_id` at the API and database layers. Broker tokens are encrypted at rest and never exposed in client bundles or shared across accounts.
4. **User Rights (Access, Export, Erasure):** Users may download a full machine-readable JSON archive (`GET /api/v1/privacy/export`) or permanently erase their account and all dependent records (`DELETE /api/v1/privacy/delete-account`) at any time inside Settings.
