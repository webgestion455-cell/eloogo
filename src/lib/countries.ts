export type Country = { code: string; name: string; dial: string; currency: string };

export const COUNTRIES: Country[] = [
  ["BJ", "Bénin", "229", "XOF"], ["BF", "Burkina Faso", "226", "XOF"], ["CI", "Côte d'Ivoire", "225", "XOF"], ["SN", "Sénégal", "221", "XOF"],
  ["TG", "Togo", "228", "XOF"], ["ML", "Mali", "223", "XOF"], ["NE", "Niger", "227", "XOF"], ["GN", "Guinée", "224", "GNF"],
  ["CM", "Cameroun", "237", "XAF"], ["GA", "Gabon", "241", "XAF"], ["CG", "Congo", "242", "XAF"], ["CD", "RD Congo", "243", "CDF"],
  ["TD", "Tchad", "235", "XAF"], ["CF", "Centrafrique", "236", "XAF"], ["NG", "Nigeria", "234", "NGN"], ["GH", "Ghana", "233", "GHS"],
  ["MA", "Maroc", "212", "MAD"], ["DZ", "Algérie", "213", "DZD"], ["TN", "Tunisie", "216", "TND"], ["EG", "Égypte", "20", "EGP"],
  ["KE", "Kenya", "254", "KES"], ["RW", "Rwanda", "250", "RWF"], ["ZA", "Afrique du Sud", "27", "ZAR"], ["MG", "Madagascar", "261", "MGA"],
  ["MU", "Maurice", "230", "MUR"], ["FR", "France", "33", "EUR"], ["BE", "Belgique", "32", "EUR"], ["CH", "Suisse", "41", "CHF"],
  ["LU", "Luxembourg", "352", "EUR"], ["DE", "Allemagne", "49", "EUR"], ["ES", "Espagne", "34", "EUR"], ["IT", "Italie", "39", "EUR"],
  ["PT", "Portugal", "351", "EUR"], ["NL", "Pays-Bas", "31", "EUR"], ["GB", "Royaume-Uni", "44", "GBP"], ["IE", "Irlande", "353", "EUR"],
  ["US", "États-Unis", "1", "USD"], ["CA", "Canada", "1", "CAD"], ["MX", "Mexique", "52", "MXN"], ["BR", "Brésil", "55", "BRL"],
  ["HT", "Haïti", "509", "HTG"], ["AE", "Émirats arabes unis", "971", "AED"], ["SA", "Arabie saoudite", "966", "SAR"], ["TR", "Turquie", "90", "TRY"],
  ["IN", "Inde", "91", "INR"], ["CN", "Chine", "86", "CNY"], ["JP", "Japon", "81", "JPY"], ["AU", "Australie", "61", "AUD"],
].map(([code, name, dial, currency]) => ({ code: code!, name: name!, dial: dial!, currency: currency! }));

export function flag(code: string) {
  return code.toUpperCase().replace(/./g, (c) => String.fromCodePoint(127397 + c.charCodeAt(0)));
}

export function findCountry(code: string) {
  return COUNTRIES.find((c) => c.code === code) ?? COUNTRIES[0]!;
}
