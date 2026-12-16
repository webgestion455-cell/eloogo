import { createFileRoute } from "@tanstack/react-router";
import { uploadMarketplaceDigitalAsset } from "@/modules/marketplace/digital.service.server";

export const Route = createFileRoute("/api/marketplace/seller/digital-assets")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        try {
          const form = await request.formData();
          const productId = String(form.get("productId") ?? "");
          const file = form.get("file");

          if (!(file instanceof File)) {
            return Response.json(
              { error: "MARKETPLACE_DIGITAL_FILE_REQUIRED" },
              { status: 400 },
            );
          }

          const asset = await uploadMarketplaceDigitalAsset(
            request,
            productId,
            file,
          );
          return Response.json({ asset }, { status: 201 });
        } catch (error) {
          const code =
            error instanceof Error
              ? error.message
              : "MARKETPLACE_DIGITAL_UPLOAD_FAILED";
          return Response.json(
            { error: code },
            { status: code.includes("FORBIDDEN") ? 403 : 400 },
          );
        }
      },
    },
  },
});
