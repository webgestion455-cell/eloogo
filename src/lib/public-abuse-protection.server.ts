import { getRequest } from "@tanstack/react-start/server";

type PublicGuardInput = {
  tenantId: string;
  action: "checkout" | "public_request" | "review" | "reservation" | "delivery_quote";
  ipLimit: number;
  tenantLimit: number;
  windowSeconds?: number;
  honeypot?: string | null;
};

function getClientIp(): string | null {
  try {
    const request = getRequest();
    const raw = request.headers.get("cf-connecting-ip")
      || request.headers.get("x-real-ip")
      || request.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
      || "";
    const ip = raw.trim();
    if (!ip || ip.length > 64 || /[^0-9a-fA-F:.]/.test(ip)) return null;
    return ip;
  } catch {
    return null;
  }
}

async function opaqueKey(value: string): Promise<string> {
  const secret = process.env["SUPABASE_SERVICE_ROLE_KEY"];
  if (!secret) throw new Error("Protection anti-robot indisponible.");
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value));
  return Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * Server-side abuse guard for public forms. Raw client IPs are never stored;
 * the per-IP bucket key is an HMAC using the server-only Supabase secret.
 */
export async function guardPublicSubmission(input: PublicGuardInput): Promise<void> {
  if (input.honeypot?.trim()) throw new Error("Impossible de valider cette demande.");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const dbAny = supabaseAdmin as any;
  const windowSeconds = input.windowSeconds ?? 600;
  const ip = getClientIp();
  const buckets: Array<{ key: string; limit: number }> = [
    { key: await opaqueKey(`tenant:${input.action}:${input.tenantId}`), limit: input.tenantLimit },
  ];
  if (ip) buckets.push({
    key: await opaqueKey(`ip:${input.action}:${input.tenantId}:${ip}`),
    limit: input.ipLimit,
  });

  for (const bucket of buckets) {
    const { data, error } = await dbAny.rpc("consume_public_submission_limit", {
      p_bucket_key: bucket.key,
      p_limit: bucket.limit,
      p_window_seconds: windowSeconds,
    });
    if (error) {
      console.error("Public submission rate guard failed:", error.code);
      throw new Error("La protection temporaire est indisponible. Réessayez dans quelques instants.");
    }
    if (data !== true) throw new Error("Trop de demandes en peu de temps. Réessayez dans quelques minutes.");
  }
}
