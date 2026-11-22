import { afterEach, describe, expect, it, vi } from "vitest";
import { sendEmail, getTenantSenderAddress } from "@/lib/sendpository-email.server";

describe("sendEmail", () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

  it("sends transactional mail through the Sendpository API", async () => {
    vi.stubEnv("SENDPOSITORY_API_KEY", "sp_test_key");
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: "sp-message-123" }), {
      status: 200, headers: { "content-type": "application/json" },
    }));
    vi.stubGlobal("fetch", fetchMock);
    const result = await sendEmail({
      to: "client@example.com",
      subject: "Confirmation",
      htmlContent: "<p>Bonjour</p>",
      sender: { name: "ElooGo", email: "no-reply@mail.eloogo.app" },
      replyTo: { email: "support@mail.eloogo.app" },
      idempotencyKey: "eloogo-test-123",
    });
    expect(result).toEqual({ ok: true, id: "sp-message-123" });
    expect(fetchMock).toHaveBeenCalledWith("https://api.sendpository.com/v1/emails", expect.objectContaining({
      method: "POST",
      headers: expect.objectContaining({
        Authorization: "Bearer sp_test_key",
        "Idempotency-Key": "eloogo-test-123",
      }),
    }));
    const body = JSON.parse(fetchMock.mock.calls[0][1].body as string);
    expect(body).toMatchObject({
      from: "ElooGo <no-reply@mail.eloogo.app>",
      to: ["client@example.com"],
      subject: "Confirmation",
      html: "<p>Bonjour</p>",
      reply_to: ["support@mail.eloogo.app"],
    });
  });

  it("fails closed when the Sendpository API key is missing", async () => {
    vi.stubEnv("SENDPOSITORY_API_KEY", "");
    const result = await sendEmail({
      to: "client@example.com",
      subject: "Test",
      htmlContent: "<p>Test</p>",
      sender: { name: "ElooGo", email: "no-reply@mail.eloogo.app" },
    });
    expect(result).toEqual({ ok: false, error: "Sendpository API key is not configured" });
  });

  it("rejects invalid recipient addresses", async () => {
    vi.stubEnv("SENDPOSITORY_API_KEY", "sp_test_key");
    const result = await sendEmail({
      to: "not-an-email",
      subject: "Test",
      htmlContent: "<p>Test</p>",
      sender: { name: "ElooGo", email: "no-reply@mail.eloogo.app" },
    });
    expect(result).toEqual({ ok: false, error: "Invalid sender or recipient email address" });
  });

  it("reads Sendpository's nested API error shape", async () => {
    vi.stubEnv("SENDPOSITORY_API_KEY", "sp_test_key");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({
      error: { type: "domain_not_verified", message: "Domain is not verified" },
    }), { status: 422 })));
    const result = await sendEmail({
      to: "client@example.com",
      subject: "Test",
      htmlContent: "<p>Test</p>",
      sender: { name: "ElooGo", email: "no-reply@mail.eloogo.app" },
    });
    expect(result).toEqual({ ok: false, status: 422, error: "domain_not_verified: Domain is not verified" });
  });
});

describe("getTenantSenderAddress", () => {
  it("uses a tenant-specific sender on the dedicated mail subdomain", () => {
    expect(getTenantSenderAddress("support-teamk")).toBe("support-teamk@mail.eloogo.app");
  });
  it("sanitizes tenant slugs and falls back safely when empty", () => {
    expect(getTenantSenderAddress(" My_Business! ")).toBe("mybusiness@mail.eloogo.app");
    expect(getTenantSenderAddress("")).toBe("no-reply@mail.eloogo.app");
  });
});
