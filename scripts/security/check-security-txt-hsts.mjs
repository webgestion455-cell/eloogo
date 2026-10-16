import { readFileSync } from "node:fs";

const securityTxt = readFileSync("public/.well-known/security.txt", "utf8");
const server = readFileSync("src/server.ts", "utf8");
const failures = [];
if (!/^Contact: https:\/\/eloogo\.app\/contact$/m.test(securityTxt)) failures.push("security.txt must provide the verified contact page");
if (!/^Contact: mailto:contact@eloogo\.app$/m.test(securityTxt)) failures.push("security.txt must provide the published contact email");
if (!/^Canonical: https:\/\/eloogo\.app\/.well-known\/security\.txt$/m.test(securityTxt)) failures.push("security.txt canonical URL missing");
if (!/^Expires: 2027-10-17T00:00:00\.000Z$/m.test(securityTxt)) failures.push("security.txt expiration must be maintained");
if (!/headers\.set\("Strict-Transport-Security", "max-age=31536000; includeSubDomains"\)/.test(server)) failures.push("HTTPS responses must set one-year HSTS with includeSubDomains");
if (failures.length) {
  console.error("Security contact / HSTS regression checks failed:");
  for (const failure of failures) console.error(" - " + failure);
  process.exit(1);
}
console.log("RFC 9116 security.txt and HSTS regression checks passed.");
