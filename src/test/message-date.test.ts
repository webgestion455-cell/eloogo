import { describe, expect, it } from "vitest";
import { formatMessageDate, formatMessageDateUtc } from "@/lib/message-date";

describe("conversation date formatting", () => {
  it("uses one English universal format and the viewer's local GMT offset", () => {
    const value = "2026-10-02T13:45:00.000Z";
    const date = new Date(value);
    const datePart = new Intl.DateTimeFormat("en-US", {
      month: "short", day: "numeric", year: "numeric",
    }).format(date);
    const timePart = new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    }).format(date);
    const rawZonePart = new Intl.DateTimeFormat("en-US", {
      timeZoneName: "shortOffset",
    }).formatToParts(date).find((part) => part.type === "timeZoneName")?.value || "GMT";
    const zonePart = rawZonePart === "GMT+0" || rawZonePart === "GMT-0" ? "GMT" : rawZonePart;

    expect(formatMessageDate(value)).toBe(`${datePart}, ${timePart} ${zonePart}`);
  });

  it("uses an explicit UTC/GMT timestamp for static email copies", () => {
    expect(formatMessageDateUtc("2026-10-02T13:45:00.000Z"))
      .toBe("Oct 2, 2026, 13:45 GMT");
  });

  it("returns a stable fallback for invalid timestamps", () => {
    expect(formatMessageDate("not-a-date")).toBe("Date unavailable");
  });
});
