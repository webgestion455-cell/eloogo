import { definePlugin } from "nitro";
import { runSchoolDailyMaintenance } from "../lib/school-cron";
import { runSmartDeliveryMaintenance } from "../lib/server/smart-delivery-engine";

/**
 * Nitro's Cloudflare module runtime dispatches Cron Triggers through this hook.
 * The scheduled export in the TanStack server entry is not the Worker event
 * handler, so register the maintenance work with Nitro explicitly.
 */
export default definePlugin((nitroApp) => {
  nitroApp.hooks.hook("cloudflare:scheduled", async () => {
    // Run delivery first: it must not be delayed by unrelated school/email work.
    try {
      const result = await runSmartDeliveryMaintenance();
      console.info("[smart-delivery] scheduled maintenance completed", result);
    } catch (error) {
      console.error("[smart-delivery] scheduled maintenance failed", error);
    }

    try {
      const result = await runSchoolDailyMaintenance();
      console.info("[school-cron] scheduled school maintenance completed", result);
    } catch (error) {
      console.error("[school-cron] scheduled task failed", error);
    }
  });
});
