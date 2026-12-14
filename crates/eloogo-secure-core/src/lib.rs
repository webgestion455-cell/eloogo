use serde::{Deserialize, Serialize};
use wasm_bindgen::prelude::*;

const MAX_ID_LEN: usize = 128;
const MAX_PERMISSION_LEN: usize = 160;

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct AuthorizationInput {
    actor_id: String,
    actor_tenant_id: String,
    resource_tenant_id: String,
    membership_active: bool,
    granted_permissions: Vec<String>,
    required_permission: String,
    aal: u8,
    require_aal2: bool,
}

#[derive(Debug, Serialize, PartialEq)]
struct Decision {
    allow: bool,
    code: &'static str,
}

impl Decision {
    fn deny(code: &'static str) -> Self {
        Self { allow: false, code }
    }
    fn allow() -> Self {
        Self { allow: true, code: "allowed" }
    }
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct IdempotencyInput {
    key: String,
    request_digest: String,
    existing_digest: Option<String>,
}

#[derive(Debug, Serialize, PartialEq)]
struct IdempotencyDecision {
    accept: bool,
    replay: bool,
    code: &'static str,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct AuditInput {
    event_id: String,
    actor_id: String,
    tenant_id: String,
    action: String,
    target_type: String,
    target_id: String,
    occurred_at: u64,
    outcome: String,
}

#[derive(Debug, Serialize, PartialEq)]
struct Validation {
    valid: bool,
    code: &'static str,
}

fn bounded_nonempty(value: &str, max: usize) -> bool {
    !value.is_empty() && value.len() <= max && !value.trim().is_empty()
}

fn authorize(input: AuthorizationInput) -> Decision {
    if !bounded_nonempty(&input.actor_id, MAX_ID_LEN)
        || !bounded_nonempty(&input.actor_tenant_id, MAX_ID_LEN)
        || !bounded_nonempty(&input.resource_tenant_id, MAX_ID_LEN)
        || !bounded_nonempty(&input.required_permission, MAX_PERMISSION_LEN)
    {
        return Decision::deny("invalid_identity_or_permission");
    }
    if input.actor_tenant_id != input.resource_tenant_id {
        return Decision::deny("tenant_mismatch");
    }
    if !input.membership_active {
        return Decision::deny("inactive_membership");
    }
    if input.require_aal2 && input.aal < 2 {
        return Decision::deny("aal2_required");
    }
    if input.aal > 2 || input.aal == 0 {
        return Decision::deny("invalid_authentication_assurance");
    }
    if !input.granted_permissions.iter().any(|permission| {
        permission == &input.required_permission
    }) {
        return Decision::deny("permission_denied");
    }
    Decision::allow()
}

fn valid_digest(value: &str) -> bool {
    value.len() == 64 && value.bytes().all(|b| b.is_ascii_hexdigit())
}

fn check_idempotency(input: IdempotencyInput) -> IdempotencyDecision {
    let key_valid = (16..=128).contains(&input.key.len())
        && input.key.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_' || b == b'.');
    if !key_valid || !valid_digest(&input.request_digest) {
        return IdempotencyDecision { accept: false, replay: false, code: "invalid_idempotency_input" };
    }
    match input.existing_digest {
        None => IdempotencyDecision { accept: true, replay: false, code: "new_request" },
        Some(existing) if !valid_digest(&existing) => {
            IdempotencyDecision { accept: false, replay: false, code: "invalid_stored_digest" }
        }
        Some(existing) if existing.eq_ignore_ascii_case(&input.request_digest) => {
            IdempotencyDecision { accept: true, replay: true, code: "identical_replay" }
        }
        Some(_) => IdempotencyDecision { accept: false, replay: false, code: "idempotency_conflict" },
    }
}

fn validate_audit(input: AuditInput) -> Validation {
    let valid = bounded_nonempty(&input.event_id, MAX_ID_LEN)
        && bounded_nonempty(&input.actor_id, MAX_ID_LEN)
        && bounded_nonempty(&input.tenant_id, MAX_ID_LEN)
        && bounded_nonempty(&input.action, MAX_PERMISSION_LEN)
        && bounded_nonempty(&input.target_type, 80)
        && bounded_nonempty(&input.target_id, MAX_ID_LEN)
        && input.occurred_at > 0
        && matches!(input.outcome.as_str(), "success" | "denied" | "failure");
    if valid {
        Validation { valid: true, code: "valid" }
    } else {
        Validation { valid: false, code: "invalid_audit_event" }
    }
}

fn json_result<T: Serialize>(value: T) -> String {
    serde_json::to_string(&value).unwrap_or_else(|_| r#"{"error":"serialization_failure"}"#.to_owned())
}

#[wasm_bindgen]
pub fn secure_core_version() -> String {
    "eloogo-secure-core/0.1.0".to_owned()
}

/// Evaluates policy only. Callers must supply identity, membership and permissions
/// obtained from server-verified Supabase claims and server-side database queries.
#[wasm_bindgen]
pub fn authorize_json(input: &str) -> String {
    match serde_json::from_str::<AuthorizationInput>(input) {
        Ok(value) => json_result(authorize(value)),
        Err(_) => json_result(Decision::deny("invalid_authorization_input")),
    }
}

/// Evaluates idempotency semantics. The caller must enforce the key with an
/// atomic database uniqueness constraint/transaction; this function is not a store.
#[wasm_bindgen]
pub fn validate_idempotency_json(input: &str) -> String {
    match serde_json::from_str::<IdempotencyInput>(input) {
        Ok(value) => json_result(check_idempotency(value)),
        Err(_) => json_result(IdempotencyDecision {
            accept: false, replay: false, code: "invalid_idempotency_input"
        }),
    }
}

/// Validates audit event shape. Persistence must be append-only and server-side.
#[wasm_bindgen]
pub fn validate_audit_event_json(input: &str) -> String {
    match serde_json::from_str::<AuditInput>(input) {
        Ok(value) => json_result(validate_audit(value)),
        Err(_) => json_result(Validation { valid: false, code: "invalid_audit_event" }),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn base_auth() -> AuthorizationInput {
        AuthorizationInput {
            actor_id: "user-1".into(),
            actor_tenant_id: "tenant-1".into(),
            resource_tenant_id: "tenant-1".into(),
            membership_active: true,
            granted_permissions: vec!["orders.refund".into()],
            required_permission: "orders.refund".into(),
            aal: 2,
            require_aal2: true,
        }
    }

    #[test]
    fn permits_matching_active_member_with_permission_and_aal2() {
        assert_eq!(authorize(base_auth()), Decision::allow());
    }

    #[test]
    fn denies_cross_tenant_access() {
        let mut input = base_auth();
        input.resource_tenant_id = "tenant-2".into();
        assert_eq!(authorize(input), Decision::deny("tenant_mismatch"));
    }

    #[test]
    fn denies_inactive_membership() {
        let mut input = base_auth();
        input.membership_active = false;
        assert_eq!(authorize(input), Decision::deny("inactive_membership"));
    }

    #[test]
    fn denies_missing_permission() {
        let mut input = base_auth();
        input.granted_permissions.clear();
        assert_eq!(authorize(input), Decision::deny("permission_denied"));
    }

    #[test]
    fn denies_sensitive_action_without_aal2() {
        let mut input = base_auth();
        input.aal = 1;
        assert_eq!(authorize(input), Decision::deny("aal2_required"));
    }

    #[test]
    fn idempotency_accepts_new_request_and_identical_replay() {
        let digest = "a".repeat(64);
        let key = "request-key-123456";
        let fresh = check_idempotency(IdempotencyInput {
            key: key.into(), request_digest: digest.clone(), existing_digest: None
        });
        assert_eq!(fresh.code, "new_request");
        let replay = check_idempotency(IdempotencyInput {
            key: key.into(), request_digest: digest.clone(), existing_digest: Some(digest)
        });
        assert_eq!(replay.code, "identical_replay");
        assert!(replay.replay);
    }

    #[test]
    fn idempotency_rejects_key_reuse_with_different_payload() {
        let result = check_idempotency(IdempotencyInput {
            key: "request-key-123456".into(),
            request_digest: "a".repeat(64),
            existing_digest: Some("b".repeat(64)),
        });
        assert_eq!(result.code, "idempotency_conflict");
        assert!(!result.accept);
    }

    #[test]
    fn audit_rejects_unknown_outcome() {
        let result = validate_audit(AuditInput {
            event_id: "evt-1".into(), actor_id: "user-1".into(),
            tenant_id: "tenant-1".into(), action: "orders.refund".into(),
            target_type: "order".into(), target_id: "order-1".into(),
            occurred_at: 1, outcome: "maybe".into(),
        });
        assert!(!result.valid);
    }
}
