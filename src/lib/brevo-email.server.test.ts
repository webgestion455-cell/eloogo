import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sendBrevoEmail } from "@/lib/brevo-email.server";

const fetchMock = vi.fn<typeof fetch>();

describe("sendBrevoEmail", () => {
  beforeEach(() => {
    vi.stubEnv("BREVO_API_KEY", "test-brevo-key");
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("sends transactional HTML through Brevo and returns its message ID", async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 201,
      json: async () => ({ messageId: "brevo-message-123" }),
    } as Response);

    const result = await sendBrevoEmail({
      to: "customer@example.com",
      subject: "Order confirmed",
      htmlContent: "<p>Thank you</p>",
      textContent: "Thank you",
      sender: { name: "ElooGo", email: "no-reply@eloogo.app" },
      idempotencyKey: "order-123",
    });

    expect(result).toEqual({ ok: true, id: "brevo-message-123" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.brevo.com/v3/smtp/email");
    expect((init?.headers as Record<string, string>)["api-key"]).toBe("test-brevo-key");
    const payload = JSON.parse(String(init?.body));
    expect(payload.sender).toEqual({ name: "ElooGo", email: "no-reply@eloogo.app" });
    expect(payload.to).toEqual([{ email: "customer@example.com" }]);
    expect(payload.textContent).toBe("Thank you");
    expect(payload.headers.IdempotencyKey).toBe("order-123");
  });

  it("fails closed when the Brevo API key is missing", async () => {
    vi.stubEnv("BREVO_API_KEY", "");

    const result = await sendBrevoEmail({
      to: "customer@example.com",
      subject: "Test",
      htmlContent: "<p>Test</p>",
      sender: { name: "ElooGo", email: "no-reply@eloogo.app" },
    });

    expect(result).toEqual({ ok: false, error: "BREVO_API_KEY is not configured" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns Brevo API errors without falling back to another provider", async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      status: 401,
      json: async () => ({ code: "unauthorized", message: "Invalid API key" }),
    } as Response);

    const result = await sendBrevoEmail({
      to: "customer@example.com",
      subject: "Test",
      htmlContent: "<p>Test</p>",
      sender: { name: "ElooGo", email: "no-reply@eloogo.app" },
    });

    expect(result).toEqual({ ok: false, status: 401, error: "Invalid API key" });
  });
});
