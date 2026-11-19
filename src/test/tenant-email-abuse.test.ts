import { describe, expect, it } from "vitest";
import { detectTenantEmailAbuse } from "@/lib/server/tenant-email-abuse";

describe("tenant email anti-phishing controls", () => {
  it("flags a workspace impersonating a protected financial brand", () => {
    const result = detectTenantEmailAbuse({
      tenantName: "BNP Paribas Assistance",
      subject: "Vérification de votre compte",
      bodyText: "Nous sommes le service support officiel. Envoyez votre mot de passe et votre code OTP sur https://bit.ly/verification pour vérifier votre compte immédiatement.",
    });
    expect(result?.rule).toBe("protected_brand_impersonation");
    expect(result?.severity).toBe("high");
  });

  it("blocks an unapproved workspace impersonating the Dutch tax authority and demanding a bank transfer", () => {\n    const result = detectTenantEmailAbuse({\n      tenantName: "Belastingdienst",\n      subject: "Belastingdienst-Φορολογική διοίκηση",\n      bodyText: "Nous sommes une autorité fiscale. Veuillez effectuer un transfert d’argent de 695 euros, sinon vos fonds seront bloqués.",\n    });\n    expect(result?.rule).toBe("protected_brand_impersonation");\n    expect(result?.brand).toBe("Belastingdienst");\n  });\n\n  it("blocks a workspace that claims a protected brand even before a phishing body is sent", () => {\n    const result = detectTenantEmailAbuse({ tenantName: "ING", subject: "Bonjour", bodyText: "Bonjour, voici votre reçu." });\n    expect(result?.rule).toBe("protected_brand_impersonation");\n    expect(result?.brand).toBe("ING");\n  });\n\n  it("allows an agency to mention a brand in ordinary authorized communication", () => {
    const result = detectTenantEmailAbuse({
      tenantName: "Agence Communication",
      subject: "Campagne de communication BNP Paribas",
      bodyText: "Notre agence accompagne BNP Paribas dans la préparation de ses contenus de communication et de sa campagne institutionnelle.",
    });
    expect(result).toBeNull();
  });

  it("does not flag a protected brand when the tenant has an approved authorization", () => {
    const result = detectTenantEmailAbuse({
      tenantName: "Agence Communication",
      subject: "Communication BNP Paribas",
      bodyText: "Nous sommes le service client officiel de BNP Paribas. Consultez notre page de campagne : https://bit.ly/campagne.",
      authorizedBrands: ["BNP Paribas"],
    });
    expect(result).toBeNull();
  });

  it("does not let one approved brand hide an unapproved brand in the same message", () => {
    const result = detectTenantEmailAbuse({
      tenantName: "Agence Communication",
      subject: "BNP Paribas et PayPal - communication",
      bodyText: "Nous sommes le service client officiel de PayPal. Consultez votre compte via https://bit.ly/verification.",
      authorizedBrands: ["BNP Paribas"],
    });
    expect(result).not.toBeNull();
    expect(result?.brand).toBe("PayPal");
  });

  it("blocks credential harvesting combined with an external login link", () => {
    const result = detectTenantEmailAbuse({
      tenantName: "Atelier Démo",
      subject: "Action requise",
      bodyText: "Envoyez votre mot de passe et votre code OTP sur https://example.com/login pour réactiver votre compte.",
    });
    expect(result?.rule).toBe("multi_signal_phishing");
    expect(result?.reasons.join(" ")).toContain("mots de passe");
  });

  it("flags a direct request for a password or OTP even without a link", () => {
    const result = detectTenantEmailAbuse({
      tenantName: "Atelier Démo",
      subject: "Vérification",
      bodyText: "Merci de nous communiquer votre mot de passe et votre code OTP.",
    });
    expect(result?.rule).toBe("multi_signal_phishing");
  });

  it("detects shortened links combined with urgency and sensitive data", () => {
    const result = detectTenantEmailAbuse({
      tenantName: "Atelier Démo",
      subject: "Dernière chance",
      bodyText: "Votre compte est suspendu. Confirmez votre mot de passe maintenant sur https://bit.ly/secure-login.",
    });
    expect(result).not.toBeNull();
  });

  it("blocks dangerous executable and macro-enabled attachments", () => {
    const result = detectTenantEmailAbuse({
      tenantName: "Atelier Démo",
      subject: "Facture",
      bodyText: "Veuillez trouver la facture en pièce jointe.",
      attachmentNames: ["facture.pdf.exe", "document.docm"],
    });
    expect(result?.severity).toBe("high");
  });

  it("does not flag a routine customer update with a normal business link", () => {
    const result = detectTenantEmailAbuse({
      tenantName: "Atelier Démo",
      subject: "Votre commande est prête",
      bodyText: "Votre commande est prête. Consultez notre catalogue : https://atelier-demo.example/catalogue",
    });
    expect(result).toBeNull();
  });
});
