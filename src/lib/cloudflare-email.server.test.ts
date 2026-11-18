import { afterEach, describe, expect, it, vi } from "vitest";
import { sendCloudflareEmail } from "@/lib/cloudflare-email.server";

describe("sendCloudflareEmail", () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });
  it("sends transactional mail through the Cloudflare Email Sending API", async () => {
    vi.stubEnv("CF_EMAIL_API_TOKEN", "cloudflare-test-token");
    vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "account-test");
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      success: true, result: { message_id: "cf-message-123", delivered: ["client@example.com"] },
    }), { status: 200, headers: { "content-type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);
    const result = await sendCloudflareEmail({
      to: "client@example.com", subject: "Confirmation", htmlContent: "<p>Bonjour</p>",
      sender: { name: "ElooGo", email: "no-reply@eloogo.app" },
    });
    expect(result).toEqual({ ok: true, id: "cf-message-123" });
    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.cloudflare.com/client/v4/accounts/account-test/email/sending/send",
      expect.objectContaining({ method: "POST", headers: expect.objectContaining({ Authorization: "Bearer cloudflare-test-token" }) }),
    );
    const body = JSON.parse(fetchMock.mock.calls[0][1].body as string);
    expect(body).toMatchObject({ from: { address: "no-reply@eloogo.app", name: "ElooGo" }, to: ["client@example.com"], subject: "Confirmation", html: "<p>Bonjour</p>" });
  });
  it("fails closed when Cloudflare credentials are missing", async () => {
    vi.stubEnv("CF_EMAIL_API_TOKEN", "");
    vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "");
    const result = await sendCloudflareEmail({
      to: "client@example.com", subject: "Test", htmlContent: "<p>Test</p>",
      sender: { name: "ElooGo", email: "no-reply@eloogo.app" },
    });
    expect(result).toEqual({ ok: false, error: "Cloudflare Email Sending is not configured" });
  });
});
