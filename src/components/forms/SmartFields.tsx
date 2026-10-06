import { useEffect, useRef, useState } from "react";
import { Loader2, MapPin } from "lucide-react";
import { Input } from "@/components/ui/input";
import { COUNTRIES, flag, findCountry } from "@/lib/countries";

const selectCls = "h-10 w-full rounded-md border border-input bg-background px-3 text-sm";

export function CountrySelect({ value, onChange }: { value: string; onChange: (code: string) => void }) {
  return (
    <select className={selectCls} value={value} onChange={(e) => onChange(e.target.value)} aria-label="Pays">
      {COUNTRIES.map((c) => <option key={c.code} value={c.code}>{flag(c.code)}  {c.name}</option>)}
    </select>
  );
}

/** Phone input with flag + international dial code prefix. Value stored as "+229 97000000". */
export function PhoneInput({ country, onCountry, value, onChange }: { country: string; onCountry: (c: string) => void; value: string; onChange: (v: string) => void }) {
  const c = findCountry(country);
  return (
    <div className="flex rounded-md border border-input focus-within:ring-2 focus-within:ring-ring">
      <label className="relative flex shrink-0 items-center gap-1 border-r bg-muted/50 px-2.5 text-sm">
        <span aria-hidden>{flag(c.code)}</span><span className="text-muted-foreground">+{c.dial}</span>
        <select aria-label="Indicatif" className="absolute inset-0 cursor-pointer opacity-0" value={country} onChange={(e) => onCountry(e.target.value)}>
          {COUNTRIES.map((x) => <option key={x.code} value={x.code}>{flag(x.code)} {x.name} (+{x.dial})</option>)}
        </select>
      </label>
      <Input type="tel" inputMode="tel" autoComplete="tel-national" placeholder="97 00 00 00" className="border-0 shadow-none focus-visible:ring-0"
        value={value} onChange={(e) => onChange(e.target.value.replace(/[^\d\s]/g, ""))} />
    </div>
  );
}

type Place = { display_name: string; address?: Record<string, string>; lat: string; lon: string };

/** Address autocomplete via OpenStreetMap Nominatim (free, no key). */
export function AddressAutocomplete({ value, country, onChange, onPick }: {
  value: string; country: string; onChange: (v: string) => void;
  onPick: (p: { address: string; city: string; lat: number; lon: number }) => void;
}) {
  const [items, setItems] = useState<Place[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const skip = useRef(false);
  useEffect(() => {
    if (skip.current) { skip.current = false; return; }
    if (value.trim().length < 4) { setItems([]); return; }
    const ctl = new AbortController();
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const r = await fetch(`https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=6&accept-language=fr&countrycodes=${country.toLowerCase()}&q=${encodeURIComponent(value)}`, { signal: ctl.signal });
        setItems(await r.json()); setOpen(true);
      } catch { /* aborted or offline */ } finally { setLoading(false); }
    }, 450);
    return () => { clearTimeout(t); ctl.abort(); };
  }, [value, country]);

  return (
    <div className="relative">
      <MapPin className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      <Input className="pl-9" placeholder="Commencez à taper votre adresse…" autoComplete="off" value={value}
        onChange={(e) => onChange(e.target.value)} onFocus={() => items.length && setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)} />
      {loading && <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-muted-foreground" />}
      {open && items.length > 0 && (
        <ul className="absolute z-30 mt-1 max-h-64 w-full overflow-auto rounded-lg border bg-popover p-1 shadow-soft">
          {items.map((p) => (
            <li key={p.lat + p.lon}>
              <button type="button" className="w-full rounded-md px-3 py-2 text-left text-sm hover:bg-muted" onMouseDown={(e) => e.preventDefault()} onClick={() => {
                const a = p.address ?? {};
                const city = a.city || a.town || a.village || a.municipality || a.county || "";
                skip.current = true;
                onPick({ address: p.display_name.split(",").slice(0, 3).join(",").trim(), city, lat: Number(p.lat), lon: Number(p.lon) });
                setOpen(false);
              }}>{p.display_name}</button>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-1 text-[11px] text-muted-foreground">Suggestions © OpenStreetMap</p>
    </div>
  );
}
