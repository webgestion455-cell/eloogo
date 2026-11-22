import { afterEach, describe, expect, it, vi } from "vitest";
import { sendEmail, getTenantSenderAddress } from "@/lib/email-gateway.server";

const mail = {
  to: "client@example.com", subject: "Confirmation", htmlContent: "<p>Bonjour</p>",
  sender: { name: "ElooGo", email: "no-reply@eloogo.app" },
  replyTo: { email: "support@eloogo.app" }, idempotencyKey: "eloogo-test-123",
};

describe("ElooGo Brevo Email Gateway", () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

  it("sends transactional email through Brevo", async () => {
    vi.stubEnv("BREVO_API_KEY", "brevo_test_key");
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ messageId: "brevo-message-123" }), { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);
    const result = await sendEmail(mail);
    expect(result).toMatchObject({ ok: true, id: "brevo-message-123", provider: "brevo" });
    expect(fetchMock).toHaveBeenCalledWith("https://api.brevo.com/v3/smtp/email", expect.objectContaining({
      method: "POST", headers: expect.objectContaining({ "api-key": "brevo_test_key", "idempotency-key": "eloogo-test-123" }),
    }));
  });

  it("returns Brevo permanent errors without retrying", async () => {
    vi.stubEnv("BREVO_API_KEY", "brevo_test_key");
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ message: "sender not verified" }), { status: 400 }));
    vi.stubGlobal("fetch", fetchMock);
    const result = await sendEmail(mail);
    expect(result).toMatchObject({ ok: false, status: 400, provider: "brevo" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("fails closed when the Brevo key is missing", async () => {
    vi.stubEnv("BREVO_API_KEY", "");
    const result = await sendEmail(mail);
    expect(result).toEqual({ ok: false, error: "Brevo API key is not configured" });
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
