import { describe, expect, it } from "vitest";
import { buildNotificationEmail, localizeNotificationStatusText, safeNotificationPath } from "@/lib/notification-email-template";

describe("notification email template", () => {
  it("creates a branded customer order email with a durable tracking CTA", () => {
    const email = buildNotificationEmail({
      companyName: "Le Gourmet",
      recipientName: "Awa",
      title: "Votre commande a bien été reçue",
      body: "Commande #1001 confirmée.",
      actionUrl: "/track/0123456789abcdef0123456789abcdef",
      eventKey: "customer.order.created",
      primaryColor: "#ec4899",
    });
    expect(email.html).toContain("Le Gourmet");
    expect(email.html).toContain("background:#0a0a0a");
    expect(email.html).toContain("#ec4899");
    expect(email.html).toContain("Suivre ma commande");
    expect(email.url).toBe("https://eloogo.app/track/0123456789abcdef0123456789abcdef");
    expect(email.subject).toContain("Votre commande");
  });

  it("escapes user-controlled HTML in email content", () => {
    const email = buildNotificationEmail({
      companyName: "<script>texte</script>",
      title: "<img src=x>",
      body: "<b>hello</b>",
      actionUrl: "/s/boutique",
    });
    expect(email.html).not.toContain("<script>");
    expect(email.html).not.toContain("<img src=x");
    expect(email.html).toContain("&lt;b&gt;hello&lt;/b&gt;");
  });

  it("renders responsive, mobile-first email markup with safe fallbacks", () => {
    const email = buildNotificationEmail({
      companyName: "École Les Palmiers",
      title: "Votre demande a été reçue",
      body: "Merci pour votre demande.",
      actionUrl: "/s/ecole",
    });
    expect(email.html).toContain('name="viewport"');
    expect(email.html).toContain('role="presentation"');
    expect(email.html).toContain("max-width:520px");
    expect(email.html).toContain("@media screen and (max-width:480px)");
    expect(email.html).toContain("eg-email-cta");
    expect(email.html).toContain("width:100%");
  });

  it("localizes order statuses for French and English recipients", () => {
    expect(localizeNotificationStatusText("Commande #42 : ready", "fr")).toBe("Commande #42 : Prête");
    expect(localizeNotificationStatusText("Commande #42 : En préparation", "en")).toBe("Order #42 : Preparing");
    expect(localizeNotificationStatusText("out_for_delivery", "fr")).toBe("En cours de livraison");
  });

  it("renders notification emails in the recipient language", () => {
    const email = buildNotificationEmail({
      companyName: "ElooGo",
      title: "Commande #42 : ready",
      body: "Le statut de votre commande #42 est désormais : ready",
      actionUrl: "/track/0123456789abcdef0123456789abcdef",
      locale: "en",
    });
    expect(email.html).toContain('<html lang="en"');
    expect(email.html).toContain("Order #42 : Ready");
    expect(email.html).toContain("is now: Ready");
    expect(email.html).toContain("Track my order");
  });

  it("accepts valid admin and support destinations while keeping paths internal", () => {
    expect(safeNotificationPath("/admin")).toBe("/admin");
    expect(safeNotificationPath("/admin/tenants")).toBe("/admin/tenants");
    expect(safeNotificationPath("/support/conversations")).toBe("/support/conversations");
    expect(safeNotificationPath("/admin/../../auth")).toBeNull();
  });

  it("accepts exact internal conversation links but rejects tampered query parameters", () => {
    const id = "123e4567-e89b-42d3-a456-426614174000";
    expect(safeNotificationPath(`/app/demo/messages?conversation=${id}`)).toBe(`/app/demo/messages?conversation=${id}`);
    expect(safeNotificationPath(`/app/demo/chat-clients?conversation=${id}`)).toBe(`/app/demo/chat-clients?conversation=${id}`);
    expect(safeNotificationPath(`/app/demo/messages?conversation=${id}&next=https://evil.example`)).toBeNull();
    expect(safeNotificationPath(`/app/demo/orders?conversation=${id}`)).toBeNull();
  });

  it("rejects external URLs and unknown tracking tokens", () => {
    expect(safeNotificationPath("https://evil.example/")).toBeNull();
    expect(safeNotificationPath("//evil.example")).toBeNull();
    expect(safeNotificationPath("/track/not-a-token")).toBeNull();
  });
});
