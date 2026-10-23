import { useCallback, useEffect, useMemo, useRef, useState } from "react";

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
  doc.querySelectorAll("script, iframe, frame, frameset, object, embed, applet, form, input, button, textarea, select, meta, base, link, portal, template, svg, math").forEach((node) => node.remove());
  const allowed = new Set([
    "A", "ABBR", "B", "BLOCKQUOTE", "BR", "CAPTION", "CODE", "DD", "DIV", "DL", "DT", "EM",
    "H1", "H2", "H3", "H4", "H5", "H6", "HR", "I", "IMG", "LI", "OL", "P", "PRE", "S", "SMALL", "SPAN",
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
        node.setAttribute("style", value.replace(/url\s*\([^)]*\)/gi, "").replace(/expression\s*\([^)]*\)/gi, "").replace(/@import[^;]*;?/gi, "").replace(/behavior\s*:[^;]+;?/gi, "").replace(/-moz-binding\s*:[^;]+;?/gi, ""));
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
    (style.textContent || "").replace(/@import[^;]*;?/gi, "").replace(/url\s*\([^)]*\)/gi, "").replace(/expression\s*\([^)]*\)/gi, "").replace(/behavior\s*:[^;]+;?/gi, "").replace(/-moz-binding\s*:[^;]+;?/gi, "")
  );
  const bodyHtml = doc.body.innerHTML;
  return safeStyles.length ? "<style>" + safeStyles.join("\n") + "</style>" + bodyHtml : bodyHtml;
}

const BASE_CSS = [
  'html,body{margin:0;padding:0;width:auto!important;max-width:100%!important;min-width:0!important;overflow-wrap:anywhere;word-break:normal;font:14px/1.6 system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:#172033}',
  'body{padding:12px!important}',
  '*,*:before,*:after{box-sizing:border-box;max-width:100%!important}',
  'img,video{display:block;max-width:100%!important;height:auto!important}',
  'table{display:block;max-width:100%!important;width:max-content;border-collapse:collapse;overflow-x:auto}',
  'td,th{border:1px solid #d8dee8;padding:6px;overflow-wrap:anywhere}',
  'pre,code{white-space:pre-wrap;overflow-wrap:anywhere}',
  'p,ul,ol,blockquote{margin-top:.6em;margin-bottom:.6em}',
  'a{color:#2563eb;overflow-wrap:anywhere}',
  '@media(max-width:480px){body{padding:8px!important;font-size:13px}td,th{padding:4px}}'
].join("\n");

export function SafeSupportHtml({ body }: { body: string }) {
  const content = useMemo(() => sanitizeDocument(body), [body]);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [frameHeight, setFrameHeight] = useState(96);
  const resizeFrame = useCallback(() => {
    const frame = frameRef.current;
    const doc = frame?.contentDocument;
    if (!frame || !doc) return;
    const height = Math.max(doc.documentElement?.scrollHeight ?? 0, doc.body?.scrollHeight ?? 0);
    setFrameHeight(Math.min(640, Math.max(72, height + 4)));
  }, []);
  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    let observer: ResizeObserver | null = null;
    const attach = () => {
      resizeFrame();
      const doc = frame.contentDocument;
      if (doc?.documentElement && typeof ResizeObserver !== "undefined") {
        observer?.disconnect();
        observer = new ResizeObserver(resizeFrame);
        observer.observe(doc.documentElement);
        if (doc.body) observer.observe(doc.body);
      }
    };
    frame.addEventListener("load", attach);
    attach();
    window.addEventListener("resize", resizeFrame);
    return () => {
      frame.removeEventListener("load", attach);
      window.removeEventListener("resize", resizeFrame);
      observer?.disconnect();
    };
  }, [content, resizeFrame]);
  const srcDoc = useMemo(() => '<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src https: data:; style-src \'unsafe-inline\'; font-src https: data:; form-action \'none\'; base-uri \'none\'; object-src \'none\'; frame-src \'none\'"><meta name="viewport" content="width=device-width, initial-scale=1"><style>' + BASE_CSS + '</style></head><body>' + content + '<style>' + BASE_CSS + '</style></body></html>', [content]);
  return <iframe ref={frameRef} title="Réponse formatée du support ElooGo" sandbox="allow-same-origin" referrerPolicy="no-referrer" loading="lazy" srcDoc={srcDoc} style={{ height: frameHeight, maxHeight: 640 }} className="block w-full max-w-full rounded-lg border-0 bg-white" />;
}
