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
      primaryColor: "#123456",
    });
    expect(email.html).toContain("Le Gourmet");
    expect(email.html).toContain("background:#172554");
    expect(email.html).toContain("border-top:4px solid #c6a15b");
    expect(email.html).not.toContain("#163c32");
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
    expect(email.html).toContain('max-width:600px');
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

  it("rejects external URLs and unknown tracking tokens", () => {
    expect(safeNotificationPath("https://evil.example/")).toBeNull();
    expect(safeNotificationPath("//evil.example")).toBeNull();
    expect(safeNotificationPath("/track/not-a-token")).toBeNull();
  });
});
