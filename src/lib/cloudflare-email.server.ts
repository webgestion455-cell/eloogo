import { sendResendEmail, type ResendEmailInput } from "@/lib/resend-email.server";

/**
 * Compatibility adapter for existing ElooGo email routes.
 * All outbound application email is delivered through Resend.
 */
export async function sendCloudflareEmail(input: ResendEmailInput) {
  return sendResendEmail(input);
}
