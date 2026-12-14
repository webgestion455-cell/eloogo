import "@testing-library/jest-dom/vitest";
import { vi } from "vitest";

// Vitest runs in Node/jsdom: mock the generated WASM boundary, while Rust unit
// tests validate the real policy engine and production still loads real WASM.
vi.mock("../lib/secure-core-wasm/eloogo_secure_core.js", () => ({
  authorize_json: (raw: string) => {
    const input = JSON.parse(raw);
    const allow = input.actor_tenant_id === input.resource_tenant_id
      && input.membership_active === true
      && input.granted_permissions?.includes(input.required_permission)
      && (!input.require_aal2 || input.aal >= 2);
    return JSON.stringify({ allow, code: allow ? "ok" : "denied" });
  },
  validate_idempotency_json: (raw: string) => {
    const input = JSON.parse(raw);
    const valid = /^[A-Za-z0-9_.:-]{16,128}$/.test(input.key ?? "")
      && /^[a-f0-9]{64}$/.test(input.request_digest ?? "");
    const replay = valid && input.existing_digest === input.request_digest;
    const accept = valid && (input.existing_digest == null || replay);
    return JSON.stringify({ accept, replay, code: accept ? (replay ? "replay" : "accepted") : "invalid" });
  },
  validate_audit_event_json: (raw: string) => {
    const input = JSON.parse(raw);
    const strings = ["event_id", "actor_id", "tenant_id", "action", "target_type", "target_id"];
    const valid = strings.every((key) => typeof input[key] === "string" && input[key].trim().length > 0)
      && Number.isFinite(input.occurred_at) && input.occurred_at > 0
      && ["success", "denied", "failure"].includes(input.outcome);
    return JSON.stringify({ valid, code: valid ? "ok" : "invalid" });
  },
}));

Object.defineProperty(window, "scrollTo", {
  writable: true,
  value: () => {},
});

Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => {},
  }),
});
