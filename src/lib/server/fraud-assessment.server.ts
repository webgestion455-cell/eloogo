import { getRuntimeService } from "./runtime-bindings";

type BuyerIdentity = {
  buyerId: string | null;
  guestHash: string | null;
};

export type MarketplaceFraudFeatures = {
  amount_minor: number;
  quantity: number;
  seller_count: number;
  orders_24h: number;
  is_guest: boolean;
  country_code: string;
};

type Assessment = {
  id: string;
  decision: "allow" | "review_required" | "approved" | "blocked";
  risk_score: number;
  reason_codes: string[];
  model_version: string;
};

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function enforceDecision(assessment: Assessment): Assessment {
  if (assessment.decision === "review_required") {
    throw new Error("MARKETPLACE_FRAUD_REVIEW_REQUIRED");
  }
  if (assessment.decision === "blocked") {
    throw new Error("MARKETPLACE_FRAUD_BLOCKED");
  }
  if (!["allow", "approved"].includes(assessment.decision)) {
    throw new Error("MARKETPLACE_FRAUD_DECISION_INVALID");
  }
  return assessment;
}

async function findAssessment(db: any, assessmentKey: string): Promise<Assessment | null> {
  const { data, error } = await db
    .from("fraud_assessments")
    .select("id,decision,risk_score,reason_codes,model_version")
    .eq("assessment_key", assessmentKey)
    .maybeSingle();
  if (error) throw new Error("MARKETPLACE_FRAUD_ASSESSMENT_LOOKUP_FAILED");
  return data as Assessment | null;
}

/** Score checkout before the order/payment transaction; persist the decision for review and replay safety. */
export async function assessMarketplaceFraud(
  db: any,
  buyer: BuyerIdentity,
  requestDigest: string,
  features: MarketplaceFraudFeatures,
): Promise<Assessment> {
  const identityScope = buyer.buyerId ?? ("guest:" + (buyer.guestHash ?? "missing"));
  const assessmentKey = await sha256("eloogo-fraud-v1\n" + identityScope + "\n" + requestDigest);
  const existing = await findAssessment(db, assessmentKey);
  if (existing) return enforceDecision(existing);

  const service = getRuntimeService("FRAUD_ENGINE");
  if (!service) throw new Error("MARKETPLACE_FRAUD_ENGINE_UNAVAILABLE");

  const response = await service.fetch(
    new Request("https://fraud.internal/v1/fraud/score", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ features }),
    }),
  );
  if (!response.ok) throw new Error("MARKETPLACE_FRAUD_ENGINE_UNAVAILABLE");

  const result = (await response.json()) as {
    risk_score?: number;
    decision?: "allow" | "review_required";
    reason_codes?: string[];
    model_version?: string;
  };
  if (
    !Number.isInteger(result.risk_score) ||
    (result.risk_score ?? -1) < 0 ||
    (result.risk_score ?? 101) > 100 ||
    !["allow", "review_required"].includes(result.decision ?? "") ||
    typeof result.model_version !== "string" ||
    !Array.isArray(result.reason_codes)
  ) {
    throw new Error("MARKETPLACE_FRAUD_RESPONSE_INVALID");
  }

  const row = {
    assessment_key: assessmentKey,
    request_digest: requestDigest,
    buyer_user_id: buyer.buyerId,
    guest_session_hash: buyer.guestHash,
    country_code: features.country_code,
    amount_minor: features.amount_minor,
    item_quantity: features.quantity,
    seller_count: features.seller_count,
    orders_24h: features.orders_24h,
    risk_score: result.risk_score,
    decision: result.decision,
    reason_codes: result.reason_codes,
    model_version: result.model_version,
    features,
  };
  const { data, error } = await db
    .from("fraud_assessments")
    .insert(row)
    .select("id,decision,risk_score,reason_codes,model_version")
    .single();

  if (error?.code === "23505") {
    const raced = await findAssessment(db, assessmentKey);
    if (raced) return enforceDecision(raced);
  }
  if (error || !data) throw new Error("MARKETPLACE_FRAUD_ASSESSMENT_PERSISTENCE_FAILED");
  return enforceDecision(data as Assessment);
}

export async function attachFraudAssessmentToOrder(
  db: any,
  assessmentId: string,
  orderId: string,
): Promise<void> {
  const { error } = await db
    .from("fraud_assessments")
    .update({ order_id: orderId, updated_at: new Date().toISOString() })
    .eq("id", assessmentId)
    .is("order_id", null);
  if (error) throw new Error("MARKETPLACE_FRAUD_ORDER_LINK_FAILED");
}
