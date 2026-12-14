import {
  authorize_json,
  validate_audit_event_json,
  validate_idempotency_json,
} from "../secure-core-wasm/eloogo_secure_core.js";

type AuthorizationInput = {
  actor_id: string;
  actor_tenant_id: string;
  resource_tenant_id: string;
  membership_active: boolean;
  granted_permissions: string[];
  required_permission: string;
  aal: number;
  require_aal2: boolean;
};

type AuthorizationDecision = { allow: boolean; code: string };
type IdempotencyDecision = { accept: boolean; replay: boolean; code: string };
type AuditValidation = { valid: boolean; code: string };

function parseResult<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

/** Rust/WASM is the fail-closed policy evaluator used by server authorization. */
export function evaluateSecureAuthorization(input: AuthorizationInput): AuthorizationDecision {
  try {
    return parseResult<AuthorizationDecision>(
      authorize_json(JSON.stringify(input)),
      { allow: false, code: "secure_core_unavailable" },
    );
  } catch {
    return { allow: false, code: "secure_core_unavailable" };
  }
}

/** Validate an idempotency decision in Rust; persistence and uniqueness remain database responsibilities. */
export function evaluateSecureIdempotency(input: {
  key: string;
  request_digest: string;
  existing_digest: string | null;
}): IdempotencyDecision {
  try {
    return parseResult<IdempotencyDecision>(
      validate_idempotency_json(JSON.stringify(input)),
      { accept: false, replay: false, code: "secure_core_unavailable" },
    );
  } catch {
    return { accept: false, replay: false, code: "secure_core_unavailable" };
  }
}

/** Validate audit event shape in Rust before append-only server-side persistence. */
export function validateSecureAuditEvent(input: {
  event_id: string;
  actor_id: string;
  tenant_id: string;
  action: string;
  target_type: string;
  target_id: string;
  occurred_at: number;
  outcome: "success" | "denied" | "failure";
}): AuditValidation {
  try {
    return parseResult<AuditValidation>(
      validate_audit_event_json(JSON.stringify(input)),
      { valid: false, code: "secure_core_unavailable" },
    );
  } catch {
    return { valid: false, code: "secure_core_unavailable" };
  }
}
