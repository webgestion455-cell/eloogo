import { describe, expect, it } from "vitest";
import { verify as verifyStripe } from "@/routes/api/public/stripe-webhook";
import { valid as verifyFedaPay } from "@/routes/api/public/fedapay-webhook";

async function hmac(secret: string, message: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const bytes = new Uint8Array(
    await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message)),
  );
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

describe("payment webhook signature verification", () => {
  const secret = "unit-test-webhook-secret";
  const body = JSON.stringify({ id: "evt_test_123", type: "checkout.session.completed" });

  it("accepts a valid Stripe signature for the exact raw body", async () => {
    const timestamp = String(Math.floor(Date.now() / 1000));
    const signature = await hmac(secret, `${timestamp}.${body}`);
    expect(await verifyStripe(body, `t=${timestamp},v1=${signature}`, secret)).toBe(true);
  });

  it("rejects a modified Stripe body and an expired timestamp", async () => {
    const timestamp = String(Math.floor(Date.now() / 1000));
    const signature = await hmac(secret, `${timestamp}.${body}`);
    expect(await verifyStripe(body + " ", `t=${timestamp},v1=${signature}`, secret)).toBe(false);
    const expired = String(Number(timestamp) - 301);
    const expiredSignature = await hmac(secret, `${expired}.${body}`);
    expect(await verifyStripe(body, `t=${expired},v1=${expiredSignature}`, secret)).toBe(false);
  });

  it("accepts a valid FedaPay signature for the exact raw body", async () => {
    const timestamp = String(Math.floor(Date.now() / 1000));
    const signature = await hmac(secret, `${timestamp}.${body}`);
    expect(await verifyFedaPay(body, `t=${timestamp},s=${signature}`, secret)).toBe(true);
  });

  it("rejects a modified FedaPay body, malformed header, and expired timestamp", async () => {
    const timestamp = String(Math.floor(Date.now() / 1000));
    const signature = await hmac(secret, `${timestamp}.${body}`);
    expect(await verifyFedaPay(body + " ", `t=${timestamp},s=${signature}`, secret)).toBe(false);
    expect(await verifyFedaPay(body, "invalid", secret)).toBe(false);
    const expired = String(Number(timestamp) - 301);
    const expiredSignature = await hmac(secret, `${expired}.${body}`);
    expect(await verifyFedaPay(body, `t=${expired},s=${expiredSignature}`, secret)).toBe(false);
  });
});
