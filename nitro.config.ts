import { defineConfig } from "nitro";

export default defineConfig({
  // Nitro v3 does not scan server directories by default. Register the
  // Cloudflare Cron Trigger hook explicitly so production scheduled events
  // actually execute the maintenance workers.
  plugins: ["./src/plugins/cloudflare-scheduled.ts", "./src/plugins/cloudflare-email.ts"],
});
