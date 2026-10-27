import { getRequest } from "@tanstack/react-start/server";

export type TurnstileAction = "login" | "signup" | "forgot_password" | "contact" | "review" | "checkout" | "reservation" | "public_request";

export async function verifyTurnstileToken(token: string, action: TurnstileAction): Promise<void> {
  const secret = process.env["TURNSTILE_SECRET"];
  const configuredHosts = process.env["TURNSTILE_HOSTNAMES"];
  // Keep production authentication and public forms working if Pages is missing this optional allowlist.
  // Turnstile still validates the token signature and action; only known production hostnames are accepted.
  const allowedHosts = new Set((configuredHosts ?? "eloogo.app,www.eloogo.app")
    .split(",").map((host) => host.trim().toLowerCase()).filter(Boolean));
  if (!secret || allowedHosts.size === 0 || typeof token !== "string" || token.length < 1 || token.length > 2048) {
    throw new Error("captcha_unavailable");
  }
  const form = new URLSearchParams({ secret, response: token });
  try {
    const request = getRequest();
    const ip = request.headers.get("cf-connecting-ip") || request.headers.get("x-real-ip");
    if (ip && /^[0-9a-fA-F:.]{1,64}$/.test(ip.trim())) form.set("remoteip", ip.trim());
  } catch {
    // Caller IP is optional; token, hostname and action validation are mandatory.
  }
  let result: { success?: boolean; action?: string; hostname?: string };
  try {
    const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form,
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error("siteverify_failed");
    result = await response.json() as typeof result;
  } catch {
    throw new Error("captcha_unavailable");
  }
  if (result.success !== true || result.action !== action ||
      !result.hostname || !allowedHosts.has(result.hostname.toLowerCase())) {
    throw new Error("captcha_invalid");
  }
}
