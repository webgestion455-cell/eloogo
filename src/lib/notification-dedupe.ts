export type NotificationDedupeRow = {
  id: string;
  event_key?: string | null;
  entity_id?: string | null;
  title: string;
  body: string;
  action_url: string;
  created_at: string;
};

/** Collapses only identical notifications created within a short retry/duplicate window. */
export function dedupeRecentNotifications<T extends NotificationDedupeRow>(rows: T[], windowMs = 2000): T[] {
  const seen = new Map<string, number>();
  return [...rows]
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
    .filter((row) => {
      const key = [row.event_key || "", row.entity_id || "", row.title, row.body, row.action_url].join("|");
      const timestamp = Date.parse(row.created_at);
      const previous = seen.get(key);
      if (previous !== undefined && Number.isFinite(timestamp) && Math.abs(previous - timestamp) <= windowMs) {
        seen.set(key, timestamp);
        return false;
      }
      seen.set(key, timestamp);
      return true;
    });
}
