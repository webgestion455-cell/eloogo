import { describe, expect, it } from "vitest";
import { PLATFORM_EMAIL_MAILBOXES, getPlatformEmailMailbox, getPlatformEmailSenderAddress, resolvePlatformEmailMailbox } from "@/lib/platform-email-mailboxes";

describe("ElooGo shared email mailboxes", () => {
  it("defines the public and operational addresses", () => {
    expect(PLATFORM_EMAIL_MAILBOXES.map((mailbox) => mailbox.address)).toEqual([
      "support@eloogo.app",
      "security@eloogo.app",
      "contact@eloogo.app",
      "billing@eloogo.app",
      "partnerships@eloogo.app",
      "sales@eloogo.app",
      "privacy@eloogo.app",
      "abuse@eloogo.app",
      "info@eloogo.app",
    ]);
  });

  it("routes recipients case-insensitively to the right department", () => {
    expect(resolvePlatformEmailMailbox(["Security@ElooGo.app"])?.department).toBe("security");
    expect(resolvePlatformEmailMailbox(['ElooGo Support <support@eloogo.app>'])?.label).toBe("Support");
    expect(resolvePlatformEmailMailbox(["CONTACT@ELOOGO.APP"])?.department).toBe("support");
    expect(resolvePlatformEmailMailbox(["billing@eloogo.app"])?.label).toBe("Facturation");
  });

  it("uses the verified mail subdomain for outbound support and security messages", () => {\n    expect(getPlatformEmailSenderAddress("support@eloogo.app")).toBe("support@mail.eloogo.app");\n    expect(getPlatformEmailSenderAddress("security@eloogo.app")).toBe("security@mail.eloogo.app");\n    expect(getPlatformEmailSenderAddress(null)).toBe("support@mail.eloogo.app");\n  });\n\n  it("does not route unrelated recipients", () => {
    expect(resolvePlatformEmailMailbox(["random@example.com"])).toBeNull();
  });

  it("uses support as a safe fallback for old conversations without a mailbox", () => {
    expect(getPlatformEmailMailbox(null).address).toBe("support@eloogo.app");
  });
});
