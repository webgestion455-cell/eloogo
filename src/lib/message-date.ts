/**
 * All persisted timestamps are UTC instants. Presentation is localized with an IANA
 * time zone so historical/future DST rules are applied by the Intl time-zone database.
 */
export function getUserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

function normalizeOffset(value: string): string {
  const match = value.match(/^(?:GMT|UTC)(?:([+-])(\d{1,2})(?::?(\d{2}))?)?$/i);
  if (!match || !match[1]) return "UTC+0";
  const [, sign, hours, minutes = "00"] = match;
  const minuteValue = Number(minutes);
  if (minuteValue === 0) return `UTC${sign}${Number(hours)}`;
  return `UTC${sign}${Number(hours)}:${minutes}`;
}

/** Format an instant in a supplied IANA zone, or the current viewer's detected zone. */
export function formatMessageDateInTimeZone(value: string, timeZone?: string | null): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Date unavailable";

  let zone = timeZone || getUserTimeZone();
  try {
    // Validate IANA zone names. Invalid/stale profile values fall back to the viewer.
    new Intl.DateTimeFormat("en-US", { timeZone: zone }).format(date);
  } catch {
    zone = getUserTimeZone();
  }

  const datePart = new Intl.DateTimeFormat("en-US", {
    timeZone: zone, month: "short", day: "numeric", year: "numeric",
  }).format(date);
  const timePart = new Intl.DateTimeFormat("en-GB", {
    timeZone: zone, hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).format(date);
  const offset = new Intl.DateTimeFormat("en-US", {
    timeZone: zone, timeZoneName: "shortOffset",
  }).formatToParts(date).find((part) => part.type === "timeZoneName")?.value || "GMT";
  return `${datePart}, ${timePart} ${normalizeOffset(offset)}`;
}

/** Conversation timestamps follow the timezone detected for the person viewing them. */
export function formatMessageDate(value: string): string {
  return formatMessageDateInTimeZone(value);
}

/** Email snapshots can be rendered for a known recipient zone at send time. */
export function formatMessageDateForRecipient(value: string, recipientTimeZone?: string | null): string {
  return formatMessageDateInTimeZone(value, recipientTimeZone || "UTC");
}

/** Explicit UTC fallback for legacy email flows where no recipient zone is available. */
export function formatMessageDateUtc(value: string): string {
  return formatMessageDateInTimeZone(value, "UTC");
}
