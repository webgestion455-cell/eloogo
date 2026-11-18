export type TenantEmailAbuseInput = {
  tenantName: string;
  subject: string;
  bodyText: string;
};

const protectedBrands = [
  { name: "BNP Paribas", pattern: /\\b(?:bnp\\s*paribas|bank\\s+bnp)\\b/i },
  { name: "PayPal", pattern: /\\bpay\\s*pal\\b/i },
  { name: "Société Générale", pattern: /\\b(?:soci[eé]t[eé]\\s+g[eé]n[eé]rale|socgen)\\b/i },
  { name: "Ecobank", pattern: /\\becobank\\b/i },
  { name: "UBA", pattern: /\\buba\\b/i },
  { name: "Western Union", pattern: /\\bwestern\\s+union\\b/i },
  { name: "MoneyGram", pattern: /\\bmoneygram\\b/i },
  { name: "MTN", pattern: /\\bmtn\\b/i },
  { name: "Moov", pattern: /\\bmoov\\b/i },
  { name: "Orange", pattern: /\\borange\\s+(?:money|bank|finance)\\b/i },
  { name: "DHL", pattern: /\\bdhl\\b/i },
  { name: "FedEx", pattern: /\\bfedex\\b/i },
  { name: "Amazon", pattern: /\\bamazon\\b/i },
  { name: "Google", pattern: /\\bgoogle\\b/i },
  { name: "Microsoft", pattern: /\\bmicrosoft\\b/i },
  { name: "Apple", pattern: /\\bapple\\b/i },
];

const impersonationContext = /\\b(?:support|service\\s+client|customer\\s+service|security\\s+team|service\\s+de\\s+s[eé]curit[eé]|banque|bank|officiel|official|assistance|v[eé]rification\\s+(?:de\\s+)?compte|verify\\s+(?:your\\s+)?account|account\\s+(?:suspended|blocked)|confirmer\\s+votre\\s+identit[eé]|nous\\s+sommes|we\\s+are|repr[eé]sent(?:e|ing))\\b/i;

export function detectTenantEmailAbuse(input: TenantEmailAbuseInput) {
  const content = [input.tenantName, input.subject, input.bodyText].join("\\n").slice(0, 24000);
  if (!impersonationContext.test(content)) return null;
  const brand = protectedBrands.find((item) => item.pattern.test(content));
  if (!brand) return null;

  const tenantIdentity = input.tenantName.slice(0, 120);
  const tenantClaimsBrand = brand.pattern.test(tenantIdentity);
  const bodyClaimsBrand = brand.pattern.test(input.bodyText) && impersonationContext.test(input.bodyText);
  if (!tenantClaimsBrand && !bodyClaimsBrand) return null;

  return {
    severity: "high" as const,
    rule: "protected_brand_impersonation",
    reasons: [
      "A protected third-party brand is combined with support, banking, security or account-verification language.",
      tenantClaimsBrand
        ? "The workspace display identity contains the protected brand."
        : "The message body appears to present itself as the protected brand's support or service."
    ],
    brand: brand.name,
  };
}
