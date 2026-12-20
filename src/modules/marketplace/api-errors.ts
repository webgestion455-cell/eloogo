import { ZodError } from "zod";

/** Stable JSON error responses for the delivery / dispute endpoints. Internal messages are never leaked. */
export function marketplaceErrorResponse(error: unknown): Response {
  const headers = { "Cache-Control": "no-store" };
  if (error instanceof ZodError)
    return Response.json({ error: "MARKETPLACE_INVALID_INPUT" }, { status: 400, headers });
  const code =
    error instanceof Error && error.message.startsWith("MARKETPLACE_")
      ? error.message
      : "MARKETPLACE_UNAVAILABLE";
  let status = 503;
  if (/AUTH_|ACCESS_REQUIRED/.test(code)) status = 401;
  else if (/FORBIDDEN|NOT_VERIFIED/.test(code)) status = 403;
  else if (/NOT_FOUND/.test(code)) status = 404;
  else if (/CODE_LOCKED/.test(code)) status = 429;
  else if (/CODE_INVALID|DECISION_NOTE|REASON_INVALID|OUTCOME_INVALID/.test(code)) status = 422;
  else if (
    /ALREADY|CLOSED|NOT_ELIGIBLE|OPEN_DISPUTE|NOT_SHIPPED|WINDOW_OPEN|PROOF_MISSING/.test(code)
  )
    status = 409;
  return Response.json({ error: code }, { status, headers });
}

export async function readJson(request: Request): Promise<unknown | Response> {
  try {
    return await request.json();
  } catch {
    return Response.json({ error: "INVALID_JSON" }, { status: 400 });
  }
}
