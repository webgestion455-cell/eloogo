import { describe, expect, it } from "vitest";
import { SECTOR_PAGES } from "@/components/marketing/content";
import { SECTORS, SECTOR_ROLES, bottomNavFor, navFor } from "@/modules/registry";
import { templatesFor } from "@/modules/sites/templates";

const MOBILE_PRIMARY_DESTINATIONS: Record<string, string[]> = {
  restaurant: ["dashboard", "orders", "kitchen", "menu"],
  school: ["dashboard", "student", "attendance", "class"],
  clinic: ["dashboard", "appointment", "patient", "consultation"],
  hotel: ["dashboard", "booking", "room", "housekeeping"],
  construction: ["dashboard", "project", "material", "site_report"],
  commerce: ["dashboard", "commerce-orders", "product", "stock"],
  fashion: ["dashboard", "commerce-orders", "product", "custom_order"],
  live_chat: ["dashboard", "customer-chat", "customer-email", "live-messages"],
};

function enabledModulesForSector(sector: string): string[] {
  const modules = ["core", "sites", "crm", "cms", sector];
  if (sector === "restaurant") modules.push("delivery", "marketing");
  if (sector === "commerce") modules.push("delivery");
  // Fashion workspaces are provisioned with commerce catalog/order modules too.
  if (sector === "fashion") modules.push("commerce", "delivery", "marketing");
  return modules;
}

describe("ElooGo sector capability matrix", () => {
  it("keeps the public sector page in sync with sectors enabled for tenant creation", () => {
    const runtimeSectors = SECTORS.filter((sector) => sector.available).map((sector) => sector.name).sort();
    const marketingSectors = SECTOR_PAGES.filter((sector) => sector.status === "Disponible").map((sector) => sector.name).sort();
    expect(marketingSectors).toEqual(runtimeSectors);
    expect(runtimeSectors).toHaveLength(8);
  });

  it("provides sector-specific roles and dedicated site templates for every available sector", () => {
    for (const sector of SECTORS.filter((item) => item.available)) {
      const roles = SECTOR_ROLES[sector.id];
      expect(roles, `${sector.id} must define roles`).toBeDefined();
      expect(roles?.some((role) => role.id === "owner"), `${sector.id} must have an owner role`).toBe(true);
      expect(
        templatesFor(sector.id).filter((template) => template.sector === sector.id).length,
        `${sector.id} must have dedicated templates`,
      ).toBeGreaterThanOrEqual(2);
    }
  });

  it("puts each sector's actual daily workflows first in mobile bottom navigation", () => {
    for (const sector of SECTORS.filter((item) => item.available)) {
      const modules = enabledModulesForSector(sector.id);
      const navigation = navFor(sector.id, modules);
      const bottom = bottomNavFor(navigation, sector.id, 4).map((item) => item.key);
      expect(bottom, `${sector.id} mobile navigation`).toEqual(MOBILE_PRIMARY_DESTINATIONS[sector.id]);
      expect(new Set(navigation.map((item) => item.key)).size, `${sector.id} duplicate navigation keys`)
        .toBe(navigation.length);
    }
  });
});
