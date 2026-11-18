import { describe, expect, it } from "vitest";
import { dedupeRecentNotifications } from "@/lib/notification-dedupe";

const row = (id: string, created_at: string, body = "Même événement") => ({
  id, event_key: "order.created", entity_id: "order-1", title: "Nouvelle commande",
  body, action_url: "/app/store/orders", created_at,
});

describe("dedupeRecentNotifications", () => {
  it("collapses identical notifications created inside the duplicate window", () => {
    const result = dedupeRecentNotifications([
      row("first", "2026-11-18T20:00:00.000Z"),
      row("second", "2026-11-18T20:00:00.700Z"),
    ]);
    expect(result.map(item => item.id)).toEqual(["second"]);
  });

  it("preserves different entities and different event content", () => {
    const result = dedupeRecentNotifications([
      row("first", "2026-11-18T20:00:00.000Z"),
      { ...row("second", "2026-11-18T20:00:00.500Z"), entity_id: "order-2" },
      row("third", "2026-11-18T20:00:00.600Z", "Autre événement"),
    ]);
    expect(result).toHaveLength(3);
  });

  it("preserves repeated legitimate events outside the short duplicate window", () => {
    const result = dedupeRecentNotifications([
      row("first", "2026-11-18T20:00:00.000Z"),
      row("second", "2026-11-18T20:00:03.000Z"),
    ]);
    expect(result).toHaveLength(2);
  });
});
