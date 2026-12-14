# ElooGo Secure Core (Rust)

This crate is the first Rust implementation for ElooGo's security-critical policy layer.
It compiles as both a native Rust library and a WebAssembly module for a future Cloudflare
Worker integration.

## Implemented contracts

- Fail-closed tenant authorization: identity fields, same-tenant boundary, active membership,
  exact permission match, and optional AAL2 requirement.
- Idempotency decision logic: bounded key format, SHA-256 digest shape, identical replay
  recognition, and conflicting payload rejection.
- Audit-event shape validation with bounded fields and a closed outcome vocabulary.

## Build and test

Native tests:

```sh
cargo test --manifest-path crates/eloogo-secure-core/Cargo.toml
```

WebAssembly build (requires Rust, the `wasm32-unknown-unknown` target, and wasm-pack):

```sh
rustup target add wasm32-unknown-unknown
cargo install wasm-pack
wasm-pack build crates/eloogo-secure-core --target bundler --release --out-dir ../../src/lib/secure-core-wasm
```

## Security boundary — do not bypass

This library is a policy evaluator, not an identity provider, database, cryptographic key
store, or transaction coordinator.

- Only pass claims after Supabase Auth has cryptographically verified the token.
- Only pass tenant membership and permissions read by trusted server-side code.
- Keep authorization enforcement in PostgreSQL RLS and server-side RPCs as defense in depth.
- Enforce idempotency atomically in PostgreSQL with a unique constraint and transaction.
- Persist audit events server-side in append-only storage; never accept client-supplied audit
  records as authoritative.
- Do not put secrets, access tokens, payment credentials, or raw personal data in audit events.

## Deployment status

The Rust source and test suite are committed on the dedicated security branch. The compiled
WASM artifact and Cloudflare Worker integration must be built and validated before this crate
can be used in production. No production route should depend on an unbuilt artifact.
