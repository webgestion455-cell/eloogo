/** Format a message timestamp in the viewer's local time zone with an explicit GMT offset. */
function formatInTimeZone(value: string, timeZone?: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Date unavailable";
  const zone = timeZone ? { timeZone } : {};
  const datePart = new Intl.DateTimeFormat("en-US", {
    ...zone, month: "short", day: "numeric", year: "numeric",
  }).format(date);
  const timePart = new Intl.DateTimeFormat("en-GB", {
    ...zone, hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).format(date);
  const rawZonePart = new Intl.DateTimeFormat("en-US", {
    ...zone, timeZoneName: "shortOffset",
  }).formatToParts(date).find((part) => part.type === "timeZoneName")?.value || "GMT";
  const zonePart = rawZonePart === "GMT+0" || rawZonePart === "GMT-0" ? "GMT" : rawZonePart;
  return `${datePart}, ${timePart} ${zonePart}`;
}

/** Browser conversations: each viewer sees the same instant in their own device time zone. */
export function formatMessageDate(value: string): string {
  return formatInTimeZone(value);
}

/** Static email copies use UTC because an email cannot adapt to the recipient's time zone. */
export function formatMessageDateUtc(value: string): string {
  return formatInTimeZone(value, "UTC");
}
