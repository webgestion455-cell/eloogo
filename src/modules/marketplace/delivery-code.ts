/**
 * Single-use delivery code. The 6-digit code is derived with HMAC-SHA256 from a server secret and the
 * seller order id, so it is never stored: the buyer reads it on their order page and gives it to the
 * carrier at hand-over. Usage is limited and consumed in the database (mp_register_code_attempt).
 */
export async function deriveDeliveryCode(secret: string, sellerOrderId: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = new Uint8Array(
    await crypto.subtle.sign(
      "HMAC",
      key,
      encoder.encode(`eloogo-delivery-code:v1:${sellerOrderId}`),
    ),
  );
  const value =
    (((signature[0] ?? 0) << 24) |
      ((signature[1] ?? 0) << 16) |
      ((signature[2] ?? 0) << 8) |
      (signature[3] ?? 0)) >>>
    0;
  return String(value % 1_000_000).padStart(6, "0");
}

/** Constant-time string comparison. */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
