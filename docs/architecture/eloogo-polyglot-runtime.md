# ElooGo polyglot runtime architecture

## Production boundaries

- TypeScript / Cloudflare Worker remains the public application, API gateway, identity-aware orchestrator, and owner of web integrations.
- Go / Cloudflare Worker (WASM) is an internal, stateless distributed-job envelope service. It validates task types, tenant scope, idempotency metadata, and derives deterministic job IDs. PostgreSQL remains the durable idempotency authority.
- Python / Cloudflare Python Worker runs an explainable checkout-risk model. It receives minimized transaction features only (no name, email, phone, address, or raw guest token). High-risk assessments enter an admin review queue; the model does not autonomously confiscate funds or declare fraud.
- Ada/SPARK formally proves bounded arithmetic for line totals and accumulation in minor currency units. It is a proof artifact, not a second production business-logic implementation.
- Rust Secure Core remains the fail-closed authorization/idempotency/audit policy evaluator.
- PostgreSQL remains authoritative for transaction atomicity, uniqueness, foreign keys, monetary constraints, RLS, and private fraud-assessment storage.

## Request path

1. TypeScript validates the checkout request and verifies the Supabase session or guest token.
2. Rust evaluates the security/idempotency policy.
3. Go validates the distributed job envelope and produces its deterministic job ID.
4. TypeScript calculates only minimized cart features and calls the private Python fraud service through a Cloudflare Service Binding.
5. Python returns a versioned risk score and reason codes. A review decision is persisted in a private PostgreSQL table and stops payment initiation until a platform admin reviews it.
6. PostgreSQL's existing checkout RPC remains the only operation that creates the order, reserves stock, and creates payment attempts atomically.
7. The admin review endpoint requires an active platform admin session at AAL2; review decisions are audited through the append-only Secure Core audit table.

## Operational notes

The Go service is intentionally isolated behind a Service Binding and has no public workers.dev route. The same is true of the Python fraud worker. The Python model is an explainable baseline; it must be recalibrated using reviewed labels before being described as a trained production ML model. No external paid AI provider is required.
