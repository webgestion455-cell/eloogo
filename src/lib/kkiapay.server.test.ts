import { afterEach, describe, expect, it, vi } from "vitest";
import { kkiapayApiBase, verifyKkiapayWebhookSecret, verifyKkiapayTransaction, verifyKkiapayCredentials } from "./kkiapay.server";
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();});
describe("KKiaPay adapter",()=>{
 it("selects sandbox unless live is explicitly selected",()=>{
  expect(kkiapayApiBase("test")).toBe("https://api-sandbox.kkiapay.me");
  expect(kkiapayApiBase("live")).toBe("https://api.kkiapay.me");
 });
 it("checks the webhook shared secret without accepting empty values",()=>{
  expect(verifyKkiapayWebhookSecret("hash","hash")).toBe(true);
  expect(verifyKkiapayWebhookSecret("wrong","hash")).toBe(false);
  expect(verifyKkiapayWebhookSecret(null,"hash")).toBe(false);
 });
 it("verifies transaction status server-side with the official key headers",async()=>{
  vi.stubEnv("KKIAPAY_PUBLIC_KEY","public");vi.stubEnv("KKIAPAY_PRIVATE_KEY","private");
  vi.stubEnv("KKIAPAY_SECRET","secret");vi.stubEnv("KKIAPAY_ENV","test");
  const fetchMock=vi.fn().mockResolvedValue(new Response(JSON.stringify({status:"SUCCESS",transactionId:"abc123",amount:1000}),{status:200}));
  vi.stubGlobal("fetch",fetchMock);
  const result=await verifyKkiapayTransaction("abc123");
  expect(result.status).toBe("SUCCESS");
  expect(fetchMock).toHaveBeenCalledWith("https://api-sandbox.kkiapay.me/api/v1/transactions/status",expect.objectContaining({
   method:"POST",headers:expect.objectContaining({"x-api-key":"public","x-private-key":"private","x-secret-key":"secret"})
  }));
 });
 it("confirms credentials with a read-only transaction lookup and never creates a charge",async()=>{
  vi.stubEnv("KKIAPAY_PUBLIC_KEY","public");vi.stubEnv("KKIAPAY_PRIVATE_KEY","private");
  vi.stubEnv("KKIAPAY_SECRET","secret");vi.stubEnv("KKIAPAY_ENV","live");
  const fetchMock=vi.fn().mockResolvedValue(new Response(JSON.stringify({status:"NOT_FOUND",message:"Transaction not found"}),{status:200}));
  vi.stubGlobal("fetch",fetchMock);
  await expect(verifyKkiapayCredentials()).resolves.toEqual({httpStatus:200});
  expect(fetchMock).toHaveBeenCalledWith("https://api.kkiapay.me/api/v1/transactions/status",expect.objectContaining({
   method:"POST",body:JSON.stringify({transactionId:"ELG_HEALTHCHECK_0000000000"})
  }));
 });
 it("rejects invalid KKiaPay credentials during the read-only connection check",async()=>{
  vi.stubEnv("KKIAPAY_PUBLIC_KEY","public");vi.stubEnv("KKIAPAY_PRIVATE_KEY","private");
  vi.stubEnv("KKIAPAY_SECRET","secret");vi.stubEnv("KKIAPAY_ENV","live");
  vi.stubGlobal("fetch",vi.fn().mockResolvedValue(new Response(JSON.stringify({message:"Invalid credentials"}),{status:401})));
  await expect(verifyKkiapayCredentials()).rejects.toThrow("kkiapay_invalid_credentials");
 });
 it("rejects malformed references before contacting the provider",async()=>{
  await expect(verifyKkiapayTransaction("../bad")).rejects.toThrow("kkiapay_invalid_transaction_reference");
 });
});
