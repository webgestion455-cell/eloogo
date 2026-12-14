# ElooGo polyglot runtime architecture

## Production boundaries

- TypeScript / Cloudflare Worker remains the public application, API gateway, identity-aware orchestrator, and owner of web integrations.
- Elixir / AtomVM through Beamflare is an internal, request-scoped event-envelope validator compiled to WebAssembly and deployed as a Cloudflare Worker. It accepts only allow-listed distributed task types, bounds input sizes, and validates actor scope, idempotency keys, and SHA-256 digest syntax. It is called only through a Service Binding after TypeScript authorization.
- Go / Cloudflare Worker (WASM) is an internal, stateless distributed-job service that derives deterministic job IDs. PostgreSQL remains the durable idempotency authority.
- Python / Cloudflare Python Worker runs an explainable checkout-risk model. It receives minimized transaction features only. High-risk assessments enter an admin review queue; the model does not autonomously confiscate funds or declare fraud.
- Ada/SPARK formally proves bounded arithmetic for line totals and accumulation in minor currency units. It is a proof artifact, not a second production business-logic implementation.
- Rust Secure Core remains the fail-closed authorization/idempotency/audit policy evaluator.
- PostgreSQL remains authoritative for transaction atomicity, uniqueness, foreign keys, monetary constraints, RLS, and private fraud-assessment storage.

## Request path

1. TypeScript validates the request and verifies the Supabase session or guest token.
2. Rust evaluates the security/idempotency policy where the secure-core contract applies.
3. Elixir validates and normalizes the distributed event envelope through the private ELIXIR_ENGINE Service Binding.
4. Go validates the same envelope and produces its deterministic job ID.
5. TypeScript calculates minimized cart features and calls the private Python fraud service through a Cloudflare Service Binding.
6. Python returns a versioned risk score and reason codes. A review decision is persisted in a private PostgreSQL table and stops payment initiation until a platform admin reviews it.
7. PostgreSQL's existing checkout RPC remains the only operation that creates the order, reserves stock, and creates payment attempts atomically.
8. The admin review endpoint requires an active platform admin session at AAL2; review decisions are audited through the append-only Secure Core audit table.

## Operational notes

- The Elixir runtime uses Beamflare 0.1.0 and AtomVM's supported subset, not a full OTP/BEAM runtime. It is request/response and does not provide Phoenix Channels, long-lived GenServers, or WebSocket presence. Supabase Realtime remains responsible for live chat and presence.
- The Elixir worker has no public workers.dev endpoint. The main Worker calls it using a Cloudflare Service Binding; it does not replace TypeScript authorization or PostgreSQL RLS.
- The Go and Python services are also isolated behind Service Bindings. The Python model is an explainable baseline and must be recalibrated using reviewed labels before being described as trained production ML.
