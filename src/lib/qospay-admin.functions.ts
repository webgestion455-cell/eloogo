import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * Explicit Super Admin action: rotate the QOSPAY merchant secret.
 * The replacement is delivered by QOSPAY to the registered merchant mailbox;
 * it is never returned to the browser or written to logs.
 */
export const resetQosPaySecret = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((value: unknown) => z.object({ confirm: z.literal(true) }).parse(value))
  .handler(async ({ context }) => {
    const { data: isPlatformAdmin, error: adminError } = await context.supabase.rpc("claim_platform_admin");
    if (adminError || !isPlatformAdmin) throw new Error("forbidden");

    // Cloudflare secrets may have been pasted with surrounding whitespace.
    // Normalize only the outer whitespace; never modify the actual credential.
    const clientKey = process.env["QOSPAY_CLIENT_KEY"]?.trim();
    const clientSecret = process.env["QOSPAY_CLIENT_SECRET"]?.trim();
    if (!clientKey || !clientSecret) return { status: "not_configured" as const };

    const base = "https://api.qosgateway.qosic.net/qospay";
    const loginResponse = await fetch(`${base}/api/v1/auth/login`, {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({ clientKey, clientSecret }),
      signal: AbortSignal.timeout(15000),
    });
    const login = await loginResponse.json().catch(() => null) as {
      responseCode?: string;
      token?: { token?: string };
      message?: string;
    } | null;

    if (!loginResponse.ok || login?.responseCode !== "00" || !login.token?.token) {
      // Keep the provider's diagnostic for the authenticated admin only.
      // Never log or return credentials, tokens, or full provider payloads.
      const providerMessage = typeof login?.message === "string"
        ? login.message.replace(/[\r\n\t]+/g, " ").slice(0, 240)
        : "Réponse QOSPAY non lisible";
      console.error("QOSPAY secret rotation login failed", {
        httpStatus: loginResponse.status,
        responseCode: login?.responseCode ?? "unknown",
        message: providerMessage,
      });
      return {
        status: "login_failed" as const,
        httpStatus: loginResponse.status,
        responseCode: login?.responseCode ?? "unknown",
        message: providerMessage,
      };
    }

    const resetResponse = await fetch(`${base}/api/v1/auth/reset`, {
      method: "POST",
      headers: { Accept: "application/json", Authorization: `Bearer ${login.token.token}` },
      signal: AbortSignal.timeout(15000),
    });
    const reset = await resetResponse.json().catch(() => null) as {
      success?: boolean;
      responseCode?: string;
      message?: string;
    } | null;

    if (!resetResponse.ok || reset?.success !== true || reset.responseCode !== "00") {
      const providerMessage = typeof reset?.message === "string"
        ? reset.message.replace(/[\r\n\t]+/g, " ").slice(0, 240)
        : "Réponse QOSPAY non lisible";
      console.error("QOSPAY secret rotation was not confirmed", {
        httpStatus: resetResponse.status,
        responseCode: reset?.responseCode ?? "unknown",
        message: providerMessage,
      });
      return {
        status: "reset_not_confirmed" as const,
        httpStatus: resetResponse.status,
        responseCode: reset?.responseCode ?? "unknown",
        message: providerMessage,
      };
    }

    return { status: "email_sent" as const };
  });
