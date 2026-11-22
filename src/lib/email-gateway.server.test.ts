import { afterEach, describe, expect, it, vi } from "vitest";
import { sendEmail, getTenantSenderAddress } from "@/lib/email-gateway.server";

const mail = {
  to: "client@example.com", subject: "Confirmation", htmlContent: "<p>Bonjour</p>",
  sender: { name: "ElooGo", email: "no-reply@eloogo.app" },
  replyTo: { email: "support@eloogo.app" }, idempotencyKey: "eloogo-test-123",
};

describe("ElooGo Email Gateway", () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

  it("sends through Brevo when selected as primary", async () => {
    vi.stubEnv("EMAIL_PRIMARY_PROVIDER", "brevo");
    vi.stubEnv("BREVO_API_KEY", "brevo_test_key");
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ messageId: "brevo-message-123" }), { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);
    const result = await sendEmail(mail);
    expect(result).toMatchObject({ ok: true, id: "brevo-message-123", provider: "brevo" });
    expect(fetchMock).toHaveBeenCalledWith("https://api.brevo.com/v3/smtp/email", expect.objectContaining({
      method: "POST", headers: expect.objectContaining({ "api-key": "brevo_test_key", "idempotency-key": "eloogo-test-123" }),
    }));
    expect(JSON.parse(fetchMock.mock.calls[0][1].body as string)).toMatchObject({
      sender: { name: "ElooGo", email: "no-reply@eloogo.app" },
      to: [{ email: "client@example.com" }], subject: "Confirmation", htmlContent: "<p>Bonjour</p>",
      replyTo: { email: "support@eloogo.app" },
    });
  });

  it("uses Brevo as primary when configured", async () => {
    vi.stubEnv("EMAIL_PRIMARY_PROVIDER", "postmark");
    vi.stubEnv("AWS_ACCESS_KEY_ID", "aws_test");\n    vi.stubEnv("AWS_SECRET_ACCESS_KEY", "aws_secret");\n    vi.stubEnv("AWS_REGION", "eu-west-1");
    vi.stubEnv("BREVO_API_KEY", "brevo_test");
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ MessageID: "postmark-123" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const result = await sendEmail(mail);
    expect(result).toMatchObject({ ok: true, id: "postmark-123", provider: "postmark" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith("https://api.postmarkapp.com/email", expect.any(Object));
  });

  it.each([429, 500, 503])("fails over from Brevo on transient HTTP %i", async (status) => {
    vi.stubEnv("EMAIL_PRIMARY_PROVIDER", "brevo");
    vi.stubEnv("BREVO_API_KEY", "brevo_test");
    vi.stubEnv("AWS_ACCESS_KEY_ID", "aws_test");\n    vi.stubEnv("AWS_SECRET_ACCESS_KEY", "aws_secret");\n    vi.stubEnv("AWS_REGION", "eu-west-1");
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ message: "temporary failure" }), { status }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ messageId: "ses-backup" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const result = await sendEmail(mail);
    expect(result).toMatchObject({ ok: true, id: "ses-backup", provider: "ses" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });


  it("fails over after a provider timeout", async () => {
    vi.stubEnv("EMAIL_PRIMARY_PROVIDER", "brevo");
    vi.stubEnv("BREVO_API_KEY", "brevo_test");
    vi.stubEnv("AWS_ACCESS_KEY_ID", "aws_test");\n    vi.stubEnv("AWS_SECRET_ACCESS_KEY", "aws_secret");\n    vi.stubEnv("AWS_REGION", "eu-west-1");
    const fetchMock = vi.fn()
      .mockRejectedValueOnce(new Error("timeout"))
      .mockResolvedValueOnce(new Response(JSON.stringify({ messageId: "ses-timeout" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const result = await sendEmail(mail);
    expect(result).toMatchObject({ ok: true, id: "ses-timeout", provider: "ses" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("does not bypass a provider account suspension (HTTP 403)", async () => {
    vi.stubEnv("EMAIL_PRIMARY_PROVIDER", "brevo");
    vi.stubEnv("BREVO_API_KEY", "brevo_test");
    vi.stubEnv("AWS_ACCESS_KEY_ID", "aws_test");\n    vi.stubEnv("AWS_SECRET_ACCESS_KEY", "aws_secret");\n    vi.stubEnv("AWS_REGION", "eu-west-1");
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ message: "account suspended" }), { status: 403 }));
    vi.stubGlobal("fetch", fetchMock);
    const result = await sendEmail(mail);
    expect(result).toMatchObject({ ok: false, status: 403, provider: "brevo" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("uses backup provider after a rejected API key (HTTP 401)", async () => {
    vi.stubEnv("EMAIL_PRIMARY_PROVIDER", "brevo");
    vi.stubEnv("BREVO_API_KEY", "invalid");
    vi.stubEnv("AWS_ACCESS_KEY_ID", "aws_test");\n    vi.stubEnv("AWS_SECRET_ACCESS_KEY", "aws_secret");\n    vi.stubEnv("AWS_REGION", "eu-west-1");
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ message: "unauthorized" }), { status: 401 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ messageId: "ses-401" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const result = await sendEmail(mail);
    expect(result).toMatchObject({ ok: true, id: "ses-401", provider: "ses" });
  });

  it("fails closed when no provider is configured", async () => {
    vi.stubEnv("BREVO_API_KEY", "");
    vi.stubEnv("AWS_ACCESS_KEY_ID", "");\n    vi.stubEnv("AWS_SECRET_ACCESS_KEY", "");\n    vi.stubEnv("AWS_REGION", "");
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
