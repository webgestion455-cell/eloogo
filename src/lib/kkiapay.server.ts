export type KkiapayTransaction = {
  status?: string;
  transactionId?: string;
  amount?: number | string;
  currency?: string;
  fees?: number | string;
  [key: string]: unknown;
};

function credentials() {
  const publicKey=process.env["KKIAPAY_PUBLIC_KEY"]?.trim();
  const privateKey=process.env["KKIAPAY_PRIVATE_KEY"]?.trim();
  const secretKey=process.env["KKIAPAY_SECRET"]?.trim();
  if(!publicKey||!privateKey||!secretKey) throw new Error("kkiapay_not_configured");
  return {publicKey,privateKey,secretKey};
}
export function kkiapayApiBase(environment=process.env["KKIAPAY_ENV"]):string {
  return environment==="live" ? "https://api.kkiapay.me" : "https://api-sandbox.kkiapay.me";
}
function safeEqual(a:string,b:string):boolean {
  const left=new TextEncoder().encode(a), right=new TextEncoder().encode(b);
  if(left.length!==right.length) return false;
  let diff=0; for(let i=0;i<left.length;i++) diff|=left[i]!^right[i]!;
  return diff===0;
}
export function verifyKkiapayWebhookSecret(header:string|null, expected=process.env["KKIAPAY_WEBHOOK_SECRET"]??""):boolean {
  return Boolean(header&&expected&&safeEqual(header,expected));
}

/** Server-side transaction lookup using the official KKiaPay Admin SDK REST contract. */
export async function verifyKkiapayTransaction(transactionId:string):Promise<KkiapayTransaction> {
  if(!/^[A-Za-z0-9_-]{4,120}$/.test(transactionId)) throw new Error("kkiapay_invalid_transaction_reference");
  const keys=credentials();
  const response=await fetch(`${kkiapayApiBase()}/api/v1/transactions/status`,{
    method:"POST",
    headers:{"Content-Type":"application/json","x-api-key":keys.publicKey,"x-private-key":keys.privateKey,"x-secret-key":keys.secretKey},
    body:JSON.stringify({transactionId}),
    signal:AbortSignal.timeout(15000),
  });
  const payload=await response.json().catch(()=>null) as KkiapayTransaction|null;
  if(!response.ok||!payload||typeof payload!=="object") {
    console.error("KKiaPay verification rejected",{httpStatus:response.status});
    throw new Error("kkiapay_verification_failed");
  }
  return payload;
}

/** Read-only credential probe: a valid "transaction not found" response still proves API authentication. */
export async function verifyKkiapayCredentials(): Promise<{ httpStatus: number }> {
  const keys = credentials();
  const response = await fetch(`${kkiapayApiBase()}/api/v1/transactions/status`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-api-key": keys.publicKey, "x-private-key": keys.privateKey, "x-secret-key": keys.secretKey },
    body: JSON.stringify({ transactionId: "ELG_HEALTHCHECK_0000000000" }),
    signal: AbortSignal.timeout(12000),
  });
  const payload = await response.json().catch(() => null) as Record<string, unknown> | null;
  const code = String(payload?.responseCode ?? payload?.code ?? payload?.statusCode ?? "");
  const message = String(payload?.message ?? payload?.error ?? "").toLowerCase();
  if ([401, 403].includes(response.status) || ["401", "403"].includes(code)
    || /unauthori[sz]ed|invalid (api )?key|invalid credentials|access denied/.test(message)) {
    throw new Error("kkiapay_invalid_credentials");
  }
  const missingTransaction = /transaction.{0,30}(not found|does not exist|inexistant)|not found.{0,30}transaction/.test(message);
  if (response.ok || (missingTransaction && [400, 404, 422].includes(response.status))) {
    return { httpStatus: response.status };
  }
  throw new Error(response.status >= 500 ? "kkiapay_api_unavailable" : "kkiapay_connection_check_failed");
}

/** Refund is deliberately explicit and must only be called after an admin authorization check. */
export async function refundKkiapayTransaction(transactionId:string):Promise<Record<string,unknown>> {
  if(!/^[A-Za-z0-9_-]{4,120}$/.test(transactionId)) throw new Error("kkiapay_invalid_transaction_reference");
  const keys=credentials();
  const response=await fetch(`${kkiapayApiBase()}/api/v1/transactions/revert`,{
    method:"POST",
    headers:{"Content-Type":"application/json","x-api-key":keys.publicKey,"x-private-key":keys.privateKey,"x-secret-key":keys.secretKey},
    body:JSON.stringify({transactionId}),
    signal:AbortSignal.timeout(15000),
  });
  const payload=await response.json().catch(()=>null) as Record<string,unknown>|null;
  if(!response.ok||!payload) throw new Error("kkiapay_refund_failed");
  return payload;
}
