import { useMemo } from "react";

export const SUPPORT_HTML_MARKER = "[[ELOOGO_HTML_V1]]:";

export function isSupportHtml(body: string) {
  return body.startsWith(SUPPORT_HTML_MARKER);
}

function extractSupportHtml(body: string) {
  return isSupportHtml(body) ? body.slice(SUPPORT_HTML_MARKER.length) : "";
}

/** Render support-authored HTML in a scriptless, sandboxed document with a restrictive CSP. */
function sanitizeDocument(body: string) {
  const raw = extractSupportHtml(body);
  if (typeof DOMParser === "undefined") return "";
  const doc = new DOMParser().parseFromString(raw, "text/html");
  const blocked = doc.querySelectorAll("script, iframe, frame, frameset, object, embed, applet, form, input, button, textarea, select, meta, base, link, portal, template");
  blocked.forEach((node) => node.remove());

  const allowed = new Set([
    "A", "ABBR", "B", "BLOCKQUOTE", "BR", "CAPTION", "CODE", "DD", "DIV", "DL", "DT", "EM",
    "H1", "H2", "H3", "H4", "HR", "I", "IMG", "LI", "OL", "P", "PRE", "S", "SMALL", "SPAN",
    "STRONG", "SUB", "SUP", "TABLE", "TBODY", "TD", "TH", "THEAD", "TR", "U", "UL", "STYLE",
  ]);
  doc.body.querySelectorAll("*").forEach((node) => {
    if (!allowed.has(node.tagName)) {
      node.replaceWith(...Array.from(node.childNodes));
      return;
    }
    Array.from(node.attributes).forEach((attribute) => {
      const name = attribute.name.toLowerCase();
      const value = attribute.value.trim();
      if (name.startsWith("on") || name === "srcdoc" || name === "srcset" || name === "formaction") {
        node.removeAttribute(attribute.name);
        return;
      }
      if (name === "href") {
        if (!/^https:\/\//i.test(value) && !/^mailto:/i.test(value) && !/^tel:/i.test(value) && !value.startsWith("#")) node.removeAttribute(attribute.name);
        return;
      }
      if (name === "src") {
        if (!/^https:\/\//i.test(value) && !/^data:image\/(png|gif|jpeg|webp);base64,/i.test(value)) node.removeAttribute(attribute.name);
        return;
      }
      if (name === "style") {
        const safe = value
          .replace(/url\s*\([^)]*\)/gi, "")
          .replace(/expression\s*\([^)]*\)/gi, "")
          .replace(/@import[^;]*;?/gi, "")
          .replace(/behavior\s*:[^;]+;?/gi, "")
          .replace(/-moz-binding\s*:[^;]+;?/gi, "");
        node.setAttribute("style", safe);
        return;
      }
      if (!["alt", "title", "width", "height", "colspan", "rowspan", "align", "target", "rel", "class"].includes(name)) node.removeAttribute(attribute.name);
    });
    if (node.tagName === "A") {
      node.setAttribute("target", "_blank");
      node.setAttribute("rel", "noopener noreferrer");
    }
  });
  const safeStyles = Array.from(doc.querySelectorAll("style")).map((style) =>
    (style.textContent || "")
      .replace(/@import[^;]*;?/gi, "")
      .replace(/url\s*\([^)]*\)/gi, "")
      .replace(/expression\s*\([^)]*\)/gi, "")
      .replace(/behavior\s*:[^;]+;?/gi, "")
      .replace(/-moz-binding\s*:[^;]+;?/gi, "")
  );
  const bodyHtml = doc.body.innerHTML;
  return safeStyles.length ? `<style>${safeStyles.join("\\n")}</style>${bodyHtml}` : bodyHtml;
}

export function SafeSupportHtml({ body }: { body: string }) {
  const content = useMemo(() => sanitizeDocument(body), [body]);
  const srcDoc = useMemo(() => `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src https: data:; style-src 'unsafe-inline'; font-src https: data:; form-action 'none'; base-uri 'none'; object-src 'none'; frame-src 'none'"><meta name="viewport" content="width=device-width, initial-scale=1"><style>html,body{margin:0;padding:0;max-width:100%;overflow-wrap:anywhere;font:14px/1.55 system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:#172033}body{padding:4px}img{max-width:100%;height:auto}table{border-collapse:collapse;max-width:100%}td,th{border:1px solid #d8dee8;padding:5px}a{color:#2563eb}</style></head><body>${content}</body></html>`, [content]);
  return <iframe title="Réponse formatée du support ElooGo" sandbox="" referrerPolicy="no-referrer" loading="lazy" srcDoc={srcDoc} className="h-36 w-full rounded-lg border-0 bg-white" />;
}
