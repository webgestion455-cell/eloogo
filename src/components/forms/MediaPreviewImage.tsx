import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { createMediaPreviewUrls } from "@/lib/media.functions";

function mediaPath(src: string) {
  const prefix = "/api/public/media/";
  return src.startsWith(prefix) ? src.slice(prefix.length) : undefined;
}

/** Shows private uploaded media in the authenticated editor without making draft assets public. */
export function MediaPreviewImage({
  src,
  tenantId,
  alt = "",
  className,
}: {
  src: string;
  tenantId: string;
  alt?: string;
  className?: string;
}) {
  const resolvePreview = useServerFn(createMediaPreviewUrls);
  const [displaySrc, setDisplaySrc] = useState(src);

  useEffect(() => {
    let active = true;
    const path = mediaPath(src);
    if (!path) {
      setDisplaySrc(src);
      return () => { active = false; };
    }
    setDisplaySrc("");
    void resolvePreview({ data: { tenantId, paths: [path] } })
      .then((result) => { if (active) setDisplaySrc(result.urls[path] ?? ""); })
      .catch(() => { if (active) setDisplaySrc(""); });
    return () => { active = false; };
  }, [src, tenantId, resolvePreview]);

  if (!displaySrc) return <div className={className} role="img" aria-label="Chargement de l’image" />;
  return <img src={displaySrc} alt={alt} className={className} />;
}
