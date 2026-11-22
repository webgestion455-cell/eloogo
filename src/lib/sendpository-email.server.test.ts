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

  it("retries rate-limited requests with the same idempotency key", async () => {
    vi.stubEnv("SENDPOSITORY_API_KEY", "sp_test_key");
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({
        error: { type: "rate_limit_exceeded", message: "Try again later" },
      }), { status: 429, headers: { "retry-after": "0" } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: "sp-message-retried" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const result = await sendEmail({
      to: "client@example.com",
      subject: "Retry test",
      htmlContent: "<p>Retry</p>",
      sender: { name: "ElooGo", email: "no-reply@mail.eloogo.app" },
      idempotencyKey: "stable-retry-key",
    });
    expect(result).toEqual({ ok: true, id: "sp-message-retried" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls.map(call => call[1].headers["Idempotency-Key"]))
      .toEqual(["stable-retry-key", "stable-retry-key"]);
  });

  it("retries transient 5xx responses before succeeding", async () => {
    vi.stubEnv("SENDPOSITORY_API_KEY", "sp_test_key");
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({
        error: { type: "internal_error", message: "Temporary provider error" },
      }), { status: 503 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: "sp-message-after-503" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const result = await sendEmail({
      to: "client@example.com",
      subject: "Server retry test",
      htmlContent: "<p>Test</p>",
      sender: { name: "ElooGo", email: "no-reply@mail.eloogo.app" },
      idempotencyKey: "stable-503-key",
    });
    expect(result).toEqual({ ok: true, id: "sp-message-after-503" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0][1].headers["Idempotency-Key"])
      .toBe(fetchMock.mock.calls[1][1].headers["Idempotency-Key"]);
  });

  it("does not retry permanent 4xx errors", async () => {
    vi.stubEnv("SENDPOSITORY_API_KEY", "sp_test_key");
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      error: { type: "domain_not_verified", message: "Domain is not verified" },
    }), { status: 422 }));
    vi.stubGlobal("fetch", fetchMock);
    const result = await sendEmail({
      to: "client@example.com",
      subject: "Permanent error test",
      htmlContent: "<p>Test</p>",
      sender: { name: "ElooGo", email: "no-reply@mail.eloogo.app" },
    });
    expect(result).toEqual({ ok: false, status: 422, error: "domain_not_verified: Domain is not verified" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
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
