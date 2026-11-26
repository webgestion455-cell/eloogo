import { afterEach, describe, expect, it, vi } from "vitest";
import { sendResendEmail, getTenantSenderAddress } from "@/lib/resend-email.server";
import { resolveCustomerDisplayName } from "@/lib/customer-email-identity";

const input = () => ({
  to: "client@example.com",
  subject: "Confirmation",
  htmlContent: "<p>Bonjour</p>",
  textContent: "Bonjour",
  sender: { name: "ElooGo", email: "no-reply@eloogo.app" },
  replyTo: { email: "support@example.com" },
  idempotencyKey: "eloogo-test-123",
});

describe("central outbound email gateway", () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it("uses Brevo first and preserves the message payload", async () => {
    vi.stubEnv("BREVO_API_KEY", "brevo_test_key");
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ messageId: "<brevo-123>" }), { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);
    const result = await sendResendEmail(input());
    expect(result).toEqual({ ok: true, id: "<brevo-123>" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe("https://api.brevo.com/v3/smtp/email");
    const body = JSON.parse(fetchMock.mock.calls[0][1].body as string);
    expect(body).toMatchObject({
      sender: { name: "ElooGo", email: "no-reply@eloogo.app" },
      to: [{ email: "client@example.com" }],
      subject: "Confirmation",
      htmlContent: "<p>Bonjour</p>",
      textContent: "Bonjour",
      replyTo: { email: "support@example.com" },
    });
  });

  it("falls back from an explicit Brevo rejection to Gmail OAuth", async () => {
    vi.stubEnv("BREVO_API_KEY", "brevo_test_key");
    vi.stubEnv("GMAIL_CLIENT_ID", "gmail-client");
    vi.stubEnv("GMAIL_CLIENT_SECRET", "gmail-secret");
    vi.stubEnv("GMAIL_REFRESH_TOKEN", "gmail-refresh");
    vi.stubEnv("GMAIL_SENDER_EMAIL", "mailer@eloogo.app");
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ message: "temporary outage" }), { status: 503 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ access_token: "gmail-access" }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: "gmail-message-1" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const result = await sendResendEmail(input());
    expect(result).toEqual({ ok: true, id: "gmail-message-1" });
    expect(fetchMock.mock.calls.map((call) => call[0])).toEqual([
      "https://api.brevo.com/v3/smtp/email",
      "https://oauth2.googleapis.com/token",
      "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
    ]);
    const gmailBody = JSON.parse(fetchMock.mock.calls[2][1].body as string);
    expect(gmailBody.raw).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it("falls back to Sendpository when Brevo and Gmail explicitly reject", async () => {
    vi.stubEnv("BREVO_API_KEY", "brevo_test_key");
    vi.stubEnv("GMAIL_CLIENT_ID", "gmail-client");
    vi.stubEnv("GMAIL_CLIENT_SECRET", "gmail-secret");
    vi.stubEnv("GMAIL_REFRESH_TOKEN", "gmail-refresh");
    vi.stubEnv("GMAIL_SENDER_EMAIL", "mailer@eloogo.app");
    vi.stubEnv("SENDPOSITORY_API_KEY", "sp_test_key");
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ message: "brevo down" }), { status: 503 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: "invalid_grant" }), { status: 400 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: "sendpository-message-1" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const result = await sendResendEmail(input());
    expect(result).toEqual({ ok: true, id: "sendpository-message-1" });
    expect(fetchMock.mock.calls[2][0]).toBe("https://api.sendpository.com/v1/emails");
    expect(fetchMock.mock.calls[2][1].headers).toMatchObject({
      Authorization: "Bearer sp_test_key",
      "Idempotency-Key": "eloogo-test-123",
    });
  });

  it("stops failover after an ambiguous network failure to prevent duplicate OTPs", async () => {
    vi.stubEnv("BREVO_API_KEY", "brevo_test_key");
    vi.stubEnv("GMAIL_CLIENT_ID", "gmail-client");
    vi.stubEnv("GMAIL_CLIENT_SECRET", "gmail-secret");
    vi.stubEnv("GMAIL_REFRESH_TOKEN", "gmail-refresh");
    vi.stubEnv("GMAIL_SENDER_EMAIL", "mailer@eloogo.app");
    vi.stubEnv("SENDPOSITORY_API_KEY", "sp_test_key");
    const fetchMock = vi.fn().mockRejectedValue(new Error("socket timeout"));
    vi.stubGlobal("fetch", fetchMock);
    const result = await sendResendEmail(input());
    expect(result.ok).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("rejects invalid recipient addresses without contacting a provider", async () => {
    vi.stubEnv("BREVO_API_KEY", "brevo_test_key");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const result = await sendResendEmail({ ...input(), to: "invalid" });
    expect(result).toEqual({ ok: false, error: "Invalid sender or recipient email address" });
    expect(fetchMock).not.toHaveBeenCalled();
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
