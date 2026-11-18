import { afterEach, describe, expect, it, vi } from "vitest";
import { sendResendEmail, getTenantSenderAddress } from "@/lib/resend-email.server";
import { resolveCustomerDisplayName } from "@/lib/customer-email-identity";

describe("sendResendEmail", () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

  it("sends transactional mail through the Resend API", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test_key");
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: "re-message-123" }), {
      status: 200, headers: { "content-type": "application/json" },
    }));
    vi.stubGlobal("fetch", fetchMock);
    const result = await sendResendEmail({
      to: "client@example.com",
      subject: "Confirmation",
      htmlContent: "<p>Bonjour</p>",
      sender: { name: "ElooGo", email: "no-reply@eloogo.app" },
      replyTo: { email: "support@example.com" },
      idempotencyKey: "eloogo-test-123",
    });
    expect(result).toEqual({ ok: true, id: "re-message-123" });
    expect(fetchMock).toHaveBeenCalledWith("https://api.resend.com/emails", expect.objectContaining({
      method: "POST",
      headers: expect.objectContaining({
        Authorization: "Bearer re_test_key",
        "Idempotency-Key": "eloogo-test-123",
      }),
    }));
    const body = JSON.parse(fetchMock.mock.calls[0][1].body as string);
    expect(body).toMatchObject({
      from: "ElooGo <no-reply@eloogo.app>",
      to: ["client@example.com"],
      subject: "Confirmation",
      html: "<p>Bonjour</p>",
      reply_to: "support@example.com",
    });
  });

  it("fails closed when the Resend API key is missing", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    const result = await sendResendEmail({
      to: "client@example.com",
      subject: "Test",
      htmlContent: "<p>Test</p>",
      sender: { name: "ElooGo", email: "no-reply@eloogo.app" },
    });
    expect(result).toEqual({ ok: false, error: "Resend API key is not configured" });
  });

  it("rejects invalid recipient addresses", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test_key");
    const result = await sendResendEmail({
      to: "not-an-email",
      subject: "Test",
      htmlContent: "<p>Test</p>",
      sender: { name: "ElooGo", email: "no-reply@eloogo.app" },
    });
    expect(result).toEqual({ ok: false, error: "Invalid sender or recipient email address" });
  });
});

describe("getTenantSenderAddress", () => {
  it("uses a stable tenant-specific address on the ElooGo mail subdomain", () => {
    expect(getTenantSenderAddress("support-teamk")).toBe("support-teamk@mail.eloogo.app");
  });

  it("normalizes unsafe characters and falls back when no slug exists", () => {
    expect(getTenantSenderAddress(" My_Business! ")).toBe("mybusiness@mail.eloogo.app");
    expect(getTenantSenderAddress("")).toBe("no-reply@eloogo.app");
  });
});

describe("resolveCustomerDisplayName", () => {
  it("uses the supplied display name when present", () => {
    expect(resolveCustomerDisplayName("Elko", "elko56@gmail.com")).toBe("Elko");
  });
  it("uses the email local part when the name is empty", () => {
    expect(resolveCustomerDisplayName("", "elko56@gmail.com")).toBe("elko56");
  });
  it("trims names and safely falls back for malformed addresses", () => {
    expect(resolveCustomerDisplayName("   ", "client@example.com")).toBe("client");
    expect(resolveCustomerDisplayName("", "invalid")).toBe("Client");
  });
});
