import { describe, expect, it } from "vitest";
import { sanitizeCustomerEmailHtml } from "@/lib/server/sanitize-customer-email-html";

describe("sanitizeCustomerEmailHtml", () => {
  it("preserves real horizontal rules as standalone email-safe elements", () => {
    const html = sanitizeCustomerEmailHtml('<p>Avant</p><hr style="border-top:1px solid #d1d5db"><p>Après</p>');
    expect(html).toContain("<hr");
    expect(html.indexOf("<hr")).toBeLessThan(html.indexOf("Après"));
    expect(html).toContain("<p>Après</p>");
  });
  it("repairs legacy separator DIVs that accidentally contain buttons and following paragraphs", () => {
    const legacy = '<div><div style="margin:20px 0;border-top:1px solid #d1d5db" role="separator"><p><a href="https://eloogo.app">Voir plus</a></p><div role="separator"></div><p>Après le bouton</p></div></div>';
    const html = sanitizeCustomerEmailHtml(legacy);
    expect(html).not.toMatch(/<div[^>]*role="separator"/i);
    expect((html.match(/<hr/g) || []).length).toBe(2);
    expect(html).toContain('<a href="https://eloogo.app">Voir plus</a>');
    expect(html).toContain("<p>Après le bouton</p>");
    expect(html).toContain("</div></div>");
  });
  it("removes scripts, event handlers, and javascript links", () => {
    const html = sanitizeCustomerEmailHtml('<p onclick="alert(1)">Texte</p><script>alert(1)</script><a href="javascript:alert(1)">Lien</a>');
    expect(html).not.toContain("onclick");
    expect(html).not.toContain("<script");
    expect(html).not.toContain("javascript:");
    expect(html).toContain("<p>Texte</p>");
  });
});
