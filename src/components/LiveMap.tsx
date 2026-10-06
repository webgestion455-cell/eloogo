import { useEffect, useRef } from "react";
import type * as Leaflet from "leaflet";

type LatLng = [number, number];
export type RouteInfo = { km: number; minutes: number };

const MOTO = `<div class="eg-moto"><span class="eg-pulse"></span><svg viewBox="0 0 48 48" width="44" height="44"><circle cx="24" cy="24" r="22" fill="#0a0a0a" stroke="#ffffff" stroke-width="3"/><g fill="none" stroke="#ec4899" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="15" cy="30" r="4.5"/><circle cx="33" cy="30" r="4.5"/><path d="M15 30l6-9h7l5 9M21 21l-2-4h-4M28 21l3-5h4"/></g></svg></div>`;
const PIN = `<div class="eg-pin"><svg viewBox="0 0 32 42" width="30" height="40"><path d="M16 1C8 1 2 7 2 15c0 10 14 25 14 25s14-15 14-25C30 7 24 1 16 1z" fill="#ec4899" stroke="#fff" stroke-width="2.5"/><circle cx="16" cy="15" r="5" fill="#fff"/></svg></div>`;

/** Real-time delivery map (OpenStreetMap + OSRM road routing). Leaflet loads in the browser only. */
export function LiveMap({ driver, dest, path, className, onRoute }: { driver?: LatLng | null; dest?: LatLng | null; path?: LatLng[]; className?: string; onRoute?: (r: RouteInfo | null) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const st = useRef<{ L?: typeof Leaflet; map?: Leaflet.Map; driver?: Leaflet.Marker; dest?: Leaflet.Marker; trail?: Leaflet.Polyline; road?: Leaflet.Polyline; fitted?: boolean; pos?: LatLng; anim?: number; routeKey?: string }>({});

  useEffect(() => {
    let cancelled = false;
    import("leaflet").then((mod) => {
      if (cancelled || !ref.current || st.current.map) return;
      const L = (mod as unknown as { default?: typeof Leaflet }).default ?? (mod as unknown as typeof Leaflet);
      const map = L.map(ref.current, { zoomControl: false, attributionControl: true }).setView(driver ?? dest ?? [6.4969, 2.6289], 14);
      L.control.zoom({ position: "bottomright" }).addTo(map);
      L.tileLayer("https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png", { maxZoom: 20, attribution: "© OpenStreetMap © CARTO" }).addTo(map);
      st.current = { L, map };
      update();
    });
    return () => { cancelled = true; if (st.current.anim) cancelAnimationFrame(st.current.anim); st.current.map?.remove(); st.current = {}; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function glide(to: LatLng) {
    const s = st.current;
    if (!s.driver) return;
    const from = s.pos ?? to;
    const t0 = performance.now();
    if (s.anim) cancelAnimationFrame(s.anim);
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / 1800), e = k * (2 - k);
      const p: LatLng = [from[0] + (to[0] - from[0]) * e, from[1] + (to[1] - from[1]) * e];
      s.driver!.setLatLng(p); s.pos = p;
      if (k < 1) s.anim = requestAnimationFrame(step);
    };
    s.anim = requestAnimationFrame(step);
  }

  async function route(a: LatLng, b: LatLng) {
    const s = st.current;
    const key = `${a[0].toFixed(3)},${a[1].toFixed(3)}`;
    if (s.routeKey === key) return;
    s.routeKey = key;
    try {
      const r = await fetch(`https://router.project-osrm.org/route/v1/driving/${a[1]},${a[0]};${b[1]},${b[0]}?overview=full&geometries=geojson`);
      const j = (await r.json()) as { routes?: { distance: number; duration: number; geometry: { coordinates: [number, number][] } }[] };
      const best = j.routes?.[0];
      if (!best || !s.L || !s.map) throw new Error("no route");
      const pts = best.geometry.coordinates.map(([lng, lat]) => [lat, lng] as LatLng);
      if (!s.road) s.road = s.L.polyline(pts, { color: "#ec4899", weight: 5, opacity: 0.85, className: "eg-road" }).addTo(s.map);
      else s.road.setLatLngs(pts);
      // two-wheelers move ~20 % faster than cars in city traffic
      onRoute?.({ km: best.distance / 1000, minutes: Math.max(1, Math.round((best.duration / 60) * 0.8)) });
    } catch {
      const km = distanceKm(a, b);
      onRoute?.({ km, minutes: Math.max(1, Math.round((km / 25) * 60)) });
    }
  }

  function update() {
    const s = st.current;
    const { L, map } = s;
    if (!L || !map) return;
    if (dest) {
      if (!s.dest) s.dest = L.marker(dest, { icon: L.divIcon({ html: PIN, className: "", iconSize: [30, 40], iconAnchor: [15, 40] }) }).addTo(map).bindTooltip("Votre adresse");
      else s.dest.setLatLng(dest);
    }
    if (driver) {
      if (!s.driver) { s.driver = L.marker(driver, { icon: L.divIcon({ html: MOTO, className: "", iconSize: [44, 44], iconAnchor: [22, 22] }), zIndexOffset: 1000 }).addTo(map).bindTooltip("Livreur"); s.pos = driver; }
      else glide(driver);
    }
    if (path && path.length > 1) {
      if (!s.trail) s.trail = L.polyline(path, { color: "#737373", weight: 3, opacity: 0.6, dashArray: "2 8" }).addTo(map);
      else s.trail.setLatLngs(path);
    }
    if (driver && dest) route(driver, dest);
    const pts = [driver, dest].filter(Boolean) as LatLng[];
    if (!s.fitted && pts.length) {
      if (pts.length > 1) map.fitBounds(L.latLngBounds(pts), { padding: [60, 60] });
      else map.setView(pts[0], 15);
      s.fitted = true;
    } else if (driver) map.panTo(driver, { animate: true, duration: 1.5 });
  }

  useEffect(update);

  return <div ref={ref} className={className ?? "h-80 w-full overflow-hidden rounded-xl border"} />;
}

export function distanceKm(a: LatLng, b: LatLng) {
  const R = 6371, toR = (x: number) => (x * Math.PI) / 180;
  const dLat = toR(b[0] - a[0]), dLng = toR(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toR(a[0])) * Math.cos(toR(b[0])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
