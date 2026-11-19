export type TenantEmailAbuseInput = {
  tenantName: string;
  subject: string;
  bodyText: string;
  bodyHtml?: string;
  attachmentNames?: string[];
  authorizedBrands?: string[];
};

const protectedBrands = [
  { name: "BNP Paribas", pattern: /\b(?:bnp\s*paribas|bank\s+bnp)\b/i, domains: ["bnpparibas.com", "bnpparibas.net"] },
  { name: "Belastingdienst", pattern: /\bbelastingdienst\b/i, domains: ["belastingdienst.nl"] },
  { name: "ING", pattern: /\bing\b/i, domains: ["ing.com", "ing.nl"] },
  { name: "PayPal", pattern: /\bpay\s*pal\b/i, domains: ["paypal.com"] },
  { name: "Société Générale", pattern: /\b(?:soci[eé]t[eé]\s+g[eé]n[eé]rale|socgen)\b/i, domains: ["societegenerale.com", "sg.fr"] },
  { name: "Ecobank", pattern: /\becobank\b/i, domains: ["ecobank.com"] },
  { name: "UBA", pattern: /\buba\b/i, domains: ["ubagroup.com"] },
  { name: "Western Union", pattern: /\bwestern\s+union\b/i, domains: ["westernunion.com"] },
  { name: "MoneyGram", pattern: /\bmoneygram\b/i, domains: ["moneygram.com"] },
  { name: "MTN", pattern: /\bmtn\b/i, domains: ["mtn.com", "mtn.bj"] },
  { name: "Moov", pattern: /\bmoov(?:\s+africa)?\b/i, domains: ["moov-africa.bj", "moov-africa.com"] },
  { name: "Celtiis", pattern: /\bceltiis\b/i, domains: ["celtiis.bj"] },
  { name: "Orange", pattern: /\borange\s+(?:money|bank|finance)\b/i, domains: ["orange.com", "orangemoney.com"] },
  { name: "Coris Bank", pattern: /\bcoris\s+bank\b/i, domains: ["coris.bank", "corisbank.com"] },
  { name: "Bank of Africa", pattern: /\b(?:bank\s+of\s+africa|boa)\b/i, domains: ["boafrica.com"] },
  { name: "Orabank", pattern: /\borabank\b/i, domains: ["orabank.net"] },
  { name: "NSIA", pattern: /\bnsia\b/i, domains: ["nsia-banque.com"] },
  { name: "BCEAO", pattern: /\bbceao\b/i, domains: ["bceao.int"] },
  { name: "DHL", pattern: /\bdhl\b/i, domains: ["dhl.com"] },
  { name: "FedEx", pattern: /\bfedex\b/i, domains: ["fedex.com"] },
  { name: "Amazon", pattern: /\bamazon\b/i, domains: ["amazon.com", "amazon.fr"] },
  { name: "Google", pattern: /\bgoogle\b/i, domains: ["google.com"] },
  { name: "Microsoft", pattern: /\bmicrosoft\b/i, domains: ["microsoft.com"] },
  { name: "Apple", pattern: /\bapple\b/i, domains: ["apple.com"] },
  { name: "Meta", pattern: /\b(?:meta|facebook|instagram)\b/i, domains: ["meta.com", "facebook.com", "instagram.com"] },
  { name: "Netflix", pattern: /\bnetflix\b/i, domains: ["netflix.com"] },
  { name: "WhatsApp", pattern: /\bwhats\s*app\b/i, domains: ["whatsapp.com"] },
  { name: "TikTok", pattern: /\btiktok\b/i, domains: ["tiktok.com"] },
  { name: "LinkedIn", pattern: /\blinked\s*in\b/i, domains: ["linkedin.com"] },
  { name: "La Poste", pattern: /\bla\s+poste\b/i, domains: ["laposte.fr"] },
  { name: "Payoneer", pattern: /\bpayoneer\b/i, domains: ["payoneer.com"] },
];

const impersonationContext = /\b(?:support|service\s+client|customer\s+service|security\s+team|service\s+de\s+s[eé]curit[eé]|banque|bank|officiel|official|assistance|v[eé]rification\s+(?:de\s+)?compte|verify\s+(?:your\s+)?account|account\s+(?:suspended|blocked)|confirmer\s+votre\s+identit[eé]|nous\s+sommes|we\s+are|repr[eé]sent(?:e|ing)|compte\s+bloqu[eé]|acc[eè]s\s+suspendu|tax\s+authority|tax\s+administration|fiscal\s+authority|belastingdienst|φορολογικ.{0,20}(?:αρχ|διοικ))\b/i;
const financialDemand = /(?:\b(?:pay|payment|transfer|wire|remit|deposit|fee|amount|invoice|settle|payable)\b.{0,120}\b(?:€|eur|euro|euros|money|funds|bank|transfer)\b|(?:πληρωμ|καταβαλ|μεταφορ.{0,20}χρηματ).{0,120}(?:ευρ|€|τραπεζ|ποσ))/i;
const credentialRequest = /\b(?:communiqu(?:ez|er)|envoy(?:ez|er)|transmet(?:tez|tre)|saisissez|indiquez|confirmez|verify|provide|send|enter|share)\b.{0,100}\b(?:mot\s+de\s+passe|password|code\s+(?:otp|de\s+v[eé]rification)|otp|pin|code\s+secret|cvv|cryptogramme|num[eé]ro\s+de\s+carte|seed\s+phrase|phrase\s+de\s+r[eé]cup[eé]ration|cl[eé]\s+priv[eé]e)\b/i;
const credentialTerms = /\b(?:mot\s+de\s+passe|password|otp|pin|cvv|cryptogramme|seed\s+phrase|phrase\s+de\s+r[eé]cup[eé]ration|cl[eé]\s+priv[eé]e|identifiants)\b/i;
const urgencyThreat = /\b(?:urgent|imm[eé]diatement|dans\s+les\s+\d+\s+minutes|sous\s+24\s*h|derni[eè]re\s+chance|sera\s+(?:bloqu[eé]|suspendu)|compte\s+(?:bloqu[eé]|suspendu)|action\s+requise|verify\s+now|act\s+now|final\s+warning|limited\s+time|unusual\s+activity)\b/i;
const shortenerHosts = new Set(["bit.ly","tinyurl.com","t.co","goo.gl","is.gd","cutt.ly","rb.gy","ow.ly","shorturl.at","rebrand.ly","lnkd.in"]);
const dangerousAttachment = /\.(?:exe|scr|com|bat|cmd|ps1|vbs|vbe|js|jse|hta|msi|msp|jar|apk|dmg|iso|lnk|reg|docm|xlsm|pptm|one|chm)$/i;

function normalizeText(value: string) {
  return value.normalize("NFKC").replace(/[\u200B-\u200F\uFEFF\u2060]/g, "").replace(/[аА]/g, "a").replace(/[еЕ]/g, "e").replace(/[оО]/g, "o").replace(/[рР]/g, "p").replace(/[сС]/g, "c").replace(/[хХ]/g, "x").replace(/[іІ]/g, "i").replace(/[јЈ]/g, "j");
}

function extractUrls(text: string, html: string) {
  const urls = new Set<string>();
  for (const match of text.matchAll(/(?:https?:\/\/|www\.)[^\s<>"'()]+/gi)) urls.add(match[0].replace(/[.,;!?]+$/, ""));
  for (const match of html.matchAll(/\bhref\s*=\s*["']([^"']+)["']/gi)) urls.add(match[1].trim());
  return [...urls].slice(0, 50);
}

function isIpHost(host: string) {
  return /^(?:\d{1,3}\.){3}\d{1,3}$/.test(host) || /^\[[0-9a-f:]+\]$/i.test(host);
}

export function detectTenantEmailAbuse(input: TenantEmailAbuseInput) {
  const rawContent = [input.tenantName, input.subject, input.bodyText, input.bodyHtml || "", ...(input.attachmentNames || [])].join("\n").slice(0, 48000);
  const content = normalizeText(rawContent);
  const tenantIdentity = normalizeText(input.tenantName.slice(0, 160));
  const reasons: string[] = [];
  const urls = extractUrls(content, input.bodyHtml || "");
  const mentionedBrands = protectedBrands.filter((item) => item.pattern.test(content));
  const authorizedBrandSet = new Set((input.authorizedBrands || []).map((value) => normalizeText(value).trim()));
  const unauthorizedBrands = mentionedBrands.filter((item) => !authorizedBrandSet.has(normalizeText(item.name).trim()));
  const brand = mentionedBrands[0];
  const tenantClaimsBrand = unauthorizedBrands.some((item) => item.pattern.test(tenantIdentity));
  const bodyClaimsBrand = unauthorizedBrands.some((item) => item.pattern.test(normalizeText(input.bodyText)) && impersonationContext.test(content));
  const suspiciousBrandUrl = urls.some((rawUrl) => {
    try {
      const parsed = new URL(rawUrl.startsWith("www.") ? "https://" + rawUrl : rawUrl);
      const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
      return Boolean(parsed.username || parsed.password || host.startsWith("xn--") || isIpHost(host) || shortenerHosts.has(host));
    } catch { return true; }
  });
  const brandImpersonationSignal = Boolean(unauthorizedBrands.length && (tenantClaimsBrand || (bodyClaimsBrand && impersonationContext.test(content) &&
    (credentialRequest.test(content) || financialDemand.test(content) || suspiciousBrandUrl || (urgencyThreat.test(content) && urls.length > 0)))));

  if (brandImpersonationSignal) {
    reasons.push(tenantClaimsBrand
      ? "Le nom de l’espace revendique une marque protégée sans autorisation validée."
      : "Usurpation possible d’une marque protégée associée à une demande sensible, une demande financière, un lien à risque ou une pression urgente.");
  }

  let suspiciousLink = false;
  for (const rawUrl of urls) {
    try {
      const candidate = rawUrl.startsWith("www.") ? "https://" + rawUrl : rawUrl;
      const parsed = new URL(candidate);
      const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
      if (parsed.username || parsed.password || host.startsWith("xn--") || isIpHost(host) || shortenerHosts.has(host)) {
        suspiciousLink = true;
        reasons.push("Lien externe masqué, raccourci ou utilisant un domaine techniquement suspect.");
      }
      for (const candidateBrand of unauthorizedBrands) {
        const official = candidateBrand.domains.some((domain) => host === domain || host.endsWith("." + domain));
        const brandToken = candidateBrand.name.toLowerCase().replace(/[^a-z0-9]/g, "");
        const hostToken = host.replace(/[^a-z0-9]/g, "");
        if (!official && brandToken.length >= 4 && hostToken.includes(brandToken)) {
          suspiciousLink = true;
          reasons.push("Un lien utilise le nom d’une marque protégée sans pointer vers son domaine officiel.");
        }
      }
      if (credentialTerms.test(content) && /(?:login|signin|verify|secure|account|password|otp|wallet|payment|billing)/i.test(parsed.pathname + parsed.search)) {
        suspiciousLink = true;
        reasons.push("Lien associé à une page de connexion, de vérification ou de paiement dans un message évoquant des identifiants.");
      }
    } catch {
      suspiciousLink = true;
      reasons.push("URL externe mal formée ou ambiguë.");
    }
  }

  const htmlLinks = [...(input.bodyHtml || "").matchAll(/<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)];
  for (const match of htmlLinks) {
    const href = match[1].trim();
    const visible = match[2].replace(/<[^>]+>/g, "").trim();
    if (/^(?:https?:\/\/|www\.)/i.test(visible) && href.replace(/^https?:\/\/www\./i, "").toLowerCase() !== visible.replace(/^https?:\/\/www\./i, "").toLowerCase()) {
      suspiciousLink = true;
      reasons.push("Le texte visible d’un lien ne correspond pas à sa destination réelle.");
      break;
    }
  }

  if (credentialRequest.test(content)) {
    reasons.push("Le message demande directement des mots de passe, codes OTP, PIN, données bancaires ou secrets d’accès.");
  }
  if (credentialRequest.test(content) && urls.length) {
    reasons.push("Une demande d’identifiants est accompagnée d’un lien externe.");
  }
  if (urgencyThreat.test(content) && (urls.length || credentialTerms.test(content))) {
    reasons.push("Pression ou menace urgente associée à un lien ou à des données sensibles.");
  }
  const dangerousFiles = (input.attachmentNames || []).filter((name) => dangerousAttachment.test(name));
  if (dangerousFiles.length) {
    reasons.push("Pièce jointe exécutable ou active potentiellement dangereuse : " + dangerousFiles.slice(0, 3).join(", "));
  }

  const genericCredentialPhish = credentialRequest.test(content);
  const highRiskLinkPhish = suspiciousLink && (credentialTerms.test(content) || urgencyThreat.test(content) || Boolean(unauthorizedBrands.length && impersonationContext.test(content) && suspiciousBrandUrl));
  const protectedBrandPhish = brandImpersonationSignal;
  const dangerousFilePhish = dangerousFiles.length > 0;
  if (!protectedBrandPhish && !genericCredentialPhish && !highRiskLinkPhish && !dangerousFilePhish) return null;

  return {
    severity: "high" as const,
    rule: protectedBrandPhish ? "protected_brand_impersonation" : "multi_signal_phishing",
    reasons: [...new Set(reasons)],
    brand: unauthorizedBrands[0]?.name || null,
  };
}
