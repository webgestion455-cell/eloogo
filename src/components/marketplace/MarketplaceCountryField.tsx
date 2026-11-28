import { Input } from "@/components/ui/input";

const COUNTRY_CODES = "AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW".split(" ");
const COUNTRY_NAMES = new Intl.DisplayNames(["fr"], { type: "region" });
const countryFlag = (code: string) => String.fromCodePoint(...code.split("").map((letter) => 127397 + letter.charCodeAt(0)));
const COUNTRIES = COUNTRY_CODES.map((code) => ({ code, name: COUNTRY_NAMES.of(code) ?? code, flag: countryFlag(code) })).sort((a, b) => a.name.localeCompare(b.name, "fr"));

export function MarketplaceCountryField({ id, value, onChange }: { id: string; value: string; onChange: (value: string) => void }) {
  const listId = id + "-country-options";
  return <div className="space-y-1.5">
    <Input id={id} list={listId} autoComplete="country-name" maxLength={100} value={value} onChange={(event) => onChange(event.target.value)} placeholder="Rechercher un pays…" />
    <datalist id={listId}>
      {COUNTRIES.map((country) => <option key={country.code} value={country.name} label={country.flag + " " + country.name} />)}
    </datalist>
  </div>;
}

const CALLING_CODES: Record<string, string> = {
  BJ:"+229",TG:"+228",CI:"+225",NG:"+234",GH:"+233",SN:"+221",BF:"+226",NE:"+227",ML:"+223",GN:"+224",LR:"+231",SL:"+232",GM:"+220",MR:"+222",CM:"+237",GA:"+241",CG:"+242",CD:"+243",FR:"+33",US:"+1",CA:"+1",GB:"+44",DE:"+49",ES:"+34",IT:"+39",BE:"+32",CH:"+41",NL:"+31",PT:"+351",MA:"+212",DZ:"+213",TN:"+216",EG:"+20",ZA:"+27",KE:"+254",UG:"+256",TZ:"+255",RW:"+250",ET:"+251",IN:"+91",CN:"+86",JP:"+81",AE:"+971",SA:"+966",TR:"+90",BR:"+55",MX:"+52",AR:"+54"
};
export function getMarketplaceCallingCode(countryName: string): string | null {
  const match = COUNTRIES.find((country) => country.name.toLocaleLowerCase("fr") === countryName.trim().toLocaleLowerCase("fr"));
  return match ? CALLING_CODES[match.code] ?? null : null;
}
