import { describe, expect, it } from "vitest";
import { formatMessageDate, formatMessageDateForRecipient, formatMessageDateInTimeZone, formatMessageDateUtc } from "@/lib/message-date";

describe("conversation date formatting", () => {
  const instant = "2026-11-04T07:01:00.000Z";

  it("formats the same UTC instant using Benin's UTC+1 zone", () => {
    expect(formatMessageDateInTimeZone(instant, "Africa/Porto-Novo")).toBe("Nov 4, 2026, 08:01 UTC+1");
  });

  it("formats Côte d'Ivoire as UTC+0, without GMT", () => {
    expect(formatMessageDateInTimeZone(instant, "Africa/Abidjan")).toBe("Nov 4, 2026, 07:01 UTC+0");
  });

  it("applies Germany's seasonal DST offset for the date being formatted", () => {
    expect(formatMessageDateInTimeZone("2026-01-04T07:01:00.000Z", "Europe/Berlin")).toBe("Jan 4, 2026, 08:01 UTC+1");
    expect(formatMessageDateInTimeZone("2026-07-04T07:01:00.000Z", "Europe/Berlin")).toBe("Jul 4, 2026, 09:01 UTC+2");
  });

  it("supports half-hour offsets such as India", () => {
    expect(formatMessageDateInTimeZone(instant, "Asia/Kolkata")).toBe("Nov 4, 2026, 12:31 UTC+5:30");
  });

  it("uses a known recipient zone when generating a message for email", () => {
    expect(formatMessageDateForRecipient(instant, "Africa/Porto-Novo")).toBe("Nov 4, 2026, 08:01 UTC+1");
  });

  it("uses UTC only as the legacy email fallback", () => {
    expect(formatMessageDateUtc(instant)).toBe("Nov 4, 2026, 07:01 UTC+0");
  });

  it("returns a stable fallback for invalid timestamps", () => {
    expect(formatMessageDate("not-a-date")).toBe("Date unavailable");
  });
});
