import { afterEach, describe, expect, it, vi } from "vitest";
import { sendEmail, getTenantSenderAddress } from "@/lib/email-gateway.server";

const mail = {
  to: "client@example.com", subject: "Confirmation", htmlContent: "<p>Bonjour</p>",
  sender: { name: "ElooGo", email: "no-reply@eloogo.app" },
  replyTo: { email: "support@eloogo.app" }, idempotencyKey: "eloogo-test-123",
};

function configureSes() {
  vi.stubEnv("AWS_ACCESS_KEY_ID", "aws_test");
  vi.stubEnv("AWS_SECRET_ACCESS_KEY", "aws_secret");
  vi.stubEnv("AWS_REGION", "eu-west-1");
}

describe("ElooGo Email Gateway", () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

  it("sends through Brevo as the primary provider", async () => {
    vi.stubEnv("EMAIL_PRIMARY_PROVIDER", "brevo");
    vi.stubEnv("BREVO_API_KEY", "brevo_test_key");
    configureSes();
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ messageId: "brevo-message-123" }), { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);
    const result = await sendEmail(mail);
    expect(result).toMatchObject({ ok: true, id: "brevo-message-123", provider: "brevo" });
    expect(fetchMock).toHaveBeenCalledWith("https://api.brevo.com/v3/smtp/email", expect.objectContaining({
      method: "POST", headers: expect.objectContaining({ "api-key": "brevo_test_key", "idempotency-key": "eloogo-test-123" }),
    }));
  });

  it.each([429, 500, 503])("fails over from Brevo to SES on transient HTTP %i", async (status) => {
    vi.stubEnv("EMAIL_PRIMARY_PROVIDER", "brevo");
    vi.stubEnv("BREVO_API_KEY", "brevo_test");
    configureSes();
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ message: "temporary failure" }), { status }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ MessageId: "ses-backup" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const result = await sendEmail(mail);
    expect(result).toMatchObject({ ok: true, id: "ses-backup", provider: "ses" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][0]).toBe("https://email.eu-west-1.amazonaws.com/v2/email/outbound-emails");
  });

  it("fails over after a provider timeout", async () => {
    vi.stubEnv("EMAIL_PRIMARY_PROVIDER", "brevo");
    vi.stubEnv("BREVO_API_KEY", "brevo_test");
    configureSes();
    const fetchMock = vi.fn()
      .mockRejectedValueOnce(new Error("timeout"))
      .mockResolvedValueOnce(new Response(JSON.stringify({ MessageId: "ses-timeout" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const result = await sendEmail(mail);
    expect(result).toMatchObject({ ok: true, id: "ses-timeout", provider: "ses" });
  });

  it("does not bypass a provider account suspension (HTTP 403)", async () => {
    vi.stubEnv("EMAIL_PRIMARY_PROVIDER", "brevo");
    vi.stubEnv("BREVO_API_KEY", "brevo_test");
    configureSes();
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ message: "account suspended" }), { status: 403 }));
    vi.stubGlobal("fetch", fetchMock);
    const result = await sendEmail(mail);
    expect(result).toMatchObject({ ok: false, status: 403, provider: "brevo" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("uses SES after a rejected Brevo API key (HTTP 401)", async () => {
    vi.stubEnv("EMAIL_PRIMARY_PROVIDER", "brevo");
    vi.stubEnv("BREVO_API_KEY", "invalid");
    configureSes();
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ message: "unauthorized" }), { status: 401 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ MessageId: "ses-401" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const result = await sendEmail(mail);
    expect(result).toMatchObject({ ok: true, id: "ses-401", provider: "ses" });
  });

  it("fails closed when no provider is configured", async () => {
    vi.stubEnv("BREVO_API_KEY", "");
    vi.stubEnv("AWS_ACCESS_KEY_ID", "");
    vi.stubEnv("AWS_SECRET_ACCESS_KEY", "");
    vi.stubEnv("AWS_REGION", "");
    const result = await sendEmail(mail);
    expect(result).toEqual({ ok: false, error: "No email provider is configured" });
  });
});

describe("getTenantSenderAddress", () => {
  it("uses the authenticated ElooGo tenant mail subdomain", () => {
    expect(getTenantSenderAddress("support-teamk")).toBe("support-teamk@em.eloogo.app");
  });
  it("sanitizes tenant slugs and falls back safely", () => {
    expect(getTenantSenderAddress(" My_Business! ")).toBe("mybusiness@em.eloogo.app");
    expect(getTenantSenderAddress("")).toBe("no-reply@em.eloogo.app");
  });
});
