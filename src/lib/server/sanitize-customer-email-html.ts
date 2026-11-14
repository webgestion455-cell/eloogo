const SAFE_HR_STYLE = "border:0;border-top:1px solid #d1d5db;height:1px;margin:20px 0;";
function normalizeLegacySeparators(input: string) {
  return input.replace(/<div\\b(?=[^>]*\\brole\\s*=\\s*(["'])separator\\1)[^>]*>/gi, '<div><hr style="' + SAFE_HR_STYLE + '">');
}
export function sanitizeCustomerEmailHtml(input: string) {
  return normalizeLegacySeparators(input)
    .replace(/<(script|style|iframe|object|embed|form|svg|math)[^>]*>[\\s\\S]*?<\\/\\1\\s*>/gi, "")
    .replace(/<!--([\\s\\S]*?)-->/g, "")
    .replace(/\\s+on[a-z]+\\s*=\\s*("[^"]*"|'[^']*'|[^\\s>]+)/gi, "")
    .replace(/\\s+(href|src)\\s*=\\s*(['"])\\s*javascript:[\\s\\S]*?\\2/gi, "")
    .replace(/<(?!\\/?(?:p|br|strong|b|em|i|u|ul|ol|li|blockquote|h[1-6]|a|img|span|div|hr)\\b)[^>]*>/gi, "")
    .slice(0, 18000);
}
