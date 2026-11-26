import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { sendResendEmail } from "@/lib/resend-email.server";

const attachmentSchema = z.object({
  name: z.string().trim().min(1).max(180),
  content: z.string().min(16).max(14_000_000).regex(/^[A-Za-z0-9+/]+={0,2}$/),
  type: z.string().trim().max(160).optional(),
});
const schema = z.object({
  to: z.string().email().max(320),
  subject: z.string().min(1).max(998),
  htmlContent: z.string().max(180_000),
  textContent: z.string().max(180_000).optional(),
  sender: z.object({ name: z.string().max(120), email: z.string().email().max(320) }),
  replyTo: z.object({ name: z.string().max(120).optional(), email: z.string().email().max(320) }).optional(),
  attachment: z.array(attachmentSchema).max(10).optional(),
  headers: z.record(z.string(), z.string().max(500)).optional(),
  idempotencyKey: z.string().min(8).max(240),
});

export const Route = createFileRoute("/api/internal/email-relay")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const expected = process.env["SUPABASE_SERVICE_ROLE_KEY"] || "";
        const authorization = request.headers.get("authorization") || "";
        if (!expected || authorization !== "Bearer " + expected) {
          return Response.json({ error: "unauthorized" }, { status: 401 });
        }
        const parsed = schema.safeParse(await request.json().catch(() => null));
        if (!parsed.success) return Response.json({ error: "invalid_payload" }, { status: 400 });
        const result = await sendResendEmail(parsed.data);
        if (!result.ok) return Response.json({ error: "email_delivery_failed", detail: result.error }, { status: 502 });
        return Response.json({ ok: true, id: result.id });
      },
    },
  },
});
