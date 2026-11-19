export type PlatformEmailMailbox = {
  address: string;
  label: string;
  department: "support" | "security";
};

export const PLATFORM_EMAIL_MAILBOXES: PlatformEmailMailbox[] = [
  { address: "support@eloogo.app", label: "Support", department: "support" },
  { address: "security@eloogo.app", label: "Sécurité", department: "security" },
  { address: "contact@eloogo.app", label: "Contact", department: "support" },
  { address: "billing@eloogo.app", label: "Facturation", department: "support" },
  { address: "partnerships@eloogo.app", label: "Partenariats", department: "support" },
  { address: "sales@eloogo.app", label: "Commercial", department: "support" },
  { address: "privacy@eloogo.app", label: "Confidentialité", department: "security" },
  { address: "abuse@eloogo.app", label: "Signalements", department: "security" },
  { address: "info@eloogo.app", label: "Informations", department: "support" },
];

export function getPlatformEmailMailbox(address: string | null | undefined) {
  const normalized = String(address || "").trim().toLowerCase();
  return PLATFORM_EMAIL_MAILBOXES.find((mailbox) => mailbox.address === normalized) || PLATFORM_EMAIL_MAILBOXES[0];
}

export function resolvePlatformEmailMailbox(recipients: string[]) {
  for (const recipient of recipients) {
    const raw = String(recipient).trim().toLowerCase();
    const normalized = raw.match(/<([^>]+)>/)?.[1]?.trim() || raw;
    const mailbox = PLATFORM_EMAIL_MAILBOXES.find((item) => item.address === normalized);
    if (mailbox) return mailbox;
  }
  return null;
}
\n\n/** Stable outbound identity on the verified transactional sending subdomain. */\nexport function getPlatformEmailSenderAddress(address: string | null | undefined) {\n  const mailbox = getPlatformEmailMailbox(address);\n  return mailbox.address.replace(/@eloogo\\.app$/i, "@mail.eloogo.app");\n}\n