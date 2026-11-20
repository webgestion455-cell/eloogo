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

type PhotonFeature = {
  geometry?: { coordinates?: [number, number] };
  properties?: {
    name?: string; street?: string; housenumber?: string; postcode?: string;
    city?: string; town?: string; village?: string; municipality?: string;
    county?: string; state?: string; country?: string; countrycode?: string;
  };
};

/** Address autocomplete with Photon/OSM, abortable requests and a country-aware query. */
export function AddressAutocomplete({ value, country, onChange, onPick }: {
  value: string; country: string; onChange: (v: string) => void;
  onPick: (p: { address: string; city: string; lat: number; lon: number }) => void;
}) {
  const [items, setItems] = useState<Array<{ id: string; label: string; address: string; city: string; lat: number; lon: number }>>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [searchError, setSearchError] = useState(false);
  const skip = useRef(false);
  const query = value.trim();

  useEffect(() => {
    if (skip.current) { skip.current = false; return; }
    if (query.length < 3) { setItems([]); setOpen(false); setSearchError(false); setLoading(false); return; }
    const ctl = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setSearchError(false);
      try {
        const selectedCountry = findCountry(country);
        const params = new URLSearchParams({ q: query, lang: "fr", limit: "8", countrycode: selectedCountry.code.toLowerCase() });
        const response = await fetch(`https://photon.komoot.io/api/?${params.toString()}`, {
          signal: ctl.signal,
          headers: { Accept: "application/geo+json" },
        });
        if (!response.ok) throw new Error("address_lookup_failed");
        const result = await response.json() as { features?: PhotonFeature[] };
        const normalized = (result.features ?? []).flatMap((feature, index) => {
          const p = feature.properties ?? {};
          const coords = feature.geometry?.coordinates;
          if (!coords || coords.length < 2 || !Number.isFinite(coords[0]) || !Number.isFinite(coords[1])) return [];
          const countryCode = (p.countrycode ?? "").toLowerCase();
          if (countryCode && country && countryCode !== country.toLowerCase()) return [];
          const city = p.city || p.town || p.village || p.municipality || p.county || "";
          const street = [p.housenumber, p.street].filter(Boolean).join(" ");
          const address = [p.name, street, p.postcode, city, p.state, p.country]
            .filter((part, i, all) => Boolean(part) && all.indexOf(part) === i).join(", ");
          const label = [p.name, street, p.postcode, city, p.state, p.country]
            .filter((part, i, all) => Boolean(part) && all.indexOf(part) === i).join(", ");
          return [{ id: `${coords[0]}:${coords[1]}:${index}`, label: label || address, address: address || label, city, lon: coords[0], lat: coords[1] }];
        });
        setItems(normalized);
        setOpen(normalized.length > 0);
      } catch (error) {
        if (!ctl.signal.aborted) { setItems([]); setOpen(false); setSearchError(true); }
      } finally {
        if (!ctl.signal.aborted) setLoading(false);
      }
    }, 350);
    return () => { window.clearTimeout(timer); ctl.abort(); };
  }, [query, country]);

  return (
    <div className="relative">
      <MapPin className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      <Input className="pl-9" placeholder="Commencez à taper votre adresse…" autoComplete="street-address" value={value}
        aria-autocomplete="list" aria-expanded={open && items.length > 0}
        onChange={(e) => onChange(e.target.value)}
        onFocus={() => { if (items.length) setOpen(true); }}
        onBlur={() => window.setTimeout(() => setOpen(false), 180)} />
      {loading && <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-muted-foreground" />}
      {open && items.length > 0 && (
        <ul role="listbox" aria-label="Suggestions d’adresses" className="absolute z-50 mt-1 max-h-64 w-full overflow-auto rounded-lg border bg-popover p-1 shadow-lg">
          {items.map((place) => (
            <li key={place.id} role="option" aria-selected={false}>
              <button type="button" className="w-full rounded-md px-3 py-2 text-left text-sm hover:bg-muted focus-visible:bg-muted focus-visible:outline-none"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  skip.current = true;
                  onPick({ address: place.address, city: place.city, lat: place.lat, lon: place.lon });
                  setOpen(false);
                }}>{place.label}</button>
            </li>
          ))}
        </ul>
      )}
      {searchError && <p role="status" className="mt-1 text-xs text-muted-foreground">Les suggestions ne sont pas disponibles pour le moment. Vous pouvez saisir votre adresse manuellement.</p>}
      <p className="mt-1 text-[11px] text-muted-foreground">Résultats cartographiques OpenStreetMap</p>
    </div>
  );
}
