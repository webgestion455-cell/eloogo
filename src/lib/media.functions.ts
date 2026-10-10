import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const EXT = ["jpg", "jpeg", "png", "webp", "gif", "svg", "avif"];

/** Gives a member a one-time signed upload URL in media/<tenant>/..., creating the private bucket if missing. */
export const createMediaUpload = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ tenantId: z.string().uuid(), ext: z.string().toLowerCase().refine((e) => EXT.includes(e)) }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: member } = await context.supabase.rpc("is_tenant_member", { _tenant: data.tenantId });
    if (!member) throw new Error("forbidden");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: bucket } = await supabaseAdmin.storage.getBucket("media");
    if (!bucket) await supabaseAdmin.storage.createBucket("media", { public: false, fileSizeLimit: 5 * 1024 * 1024 });
    const path = `${data.tenantId}/${crypto.randomUUID()}.${data.ext === "jpeg" ? "jpg" : data.ext}`;
    const { data: signed, error } = await supabaseAdmin.storage.from("media").createSignedUploadUrl(path);
    if (error || !signed) { console.error("signed upload", error); throw new Error("upload_unavailable"); }
    return { path, token: signed.token };
  });
