import { useEffect, useRef } from "react";
import type * as Leaflet from "leaflet";

type LatLng = [number, number];
export type RouteInfo = { km: number; minutes: number };

const MOTO = `<div class="eg-moto"><span class="eg-pulse"></span><svg viewBox="0 0 48 48" width="44" height="44"><circle cx="24" cy="24" r="22" fill="#0a0a0a" stroke="#ffffff" stroke-width="3"/><g fill="none" stroke="#ec4899" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="15" cy="30" r="4.5"/><circle cx="33" cy="30" r="4.5"/><path d="M15 30l6-9h7l5 9M21 21l-2-4h-4M28 21l3-5h4"/></g></svg></div>`;
const PIN = `<div class="eg-pin"><svg viewBox="0 0 32 42" width="30" height="40"><path d="M16 1C8 1 2 7 2 15c0 10 14 25 14 25s14-15 14-25C30 7 24 1 16 1z" fill="#ec4899" stroke="#fff" stroke-width="2.5"/><circle cx="16" cy="15" r="5" fill="#fff"/></svg></div>`;

export function distanceKm(a: LatLng, b: LatLng): number {
  const R = 6371;
  const dLat = ((b[0] - a[0]) * Math.PI) / 180;
  const dLon = ((b[1] - a[1]) * Math.PI) / 180;
  const lat1 = (a[0] * Math.PI) / 180;
  const lat2 = (b[0] * Math.PI) / 180;
  const x = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.sin(dLon / 2) * Math.sin(dLon / 2) * Math.cos(lat1) * Math.cos(lat2);
  return Math.round(R * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x)) * 10) / 10;
}

/**
 * Carte de livraison en temps réel haute performance.
 * Utilise le serveur cartographique mondial Esri World Street Map (sans filigrane ni clé requise).
 */
export function LiveMap({ driver, dest, path, className, onRoute }: { driver?: LatLng | null; dest?: LatLng | null; path?: LatLng[]; className?: string; onRoute?: (r: RouteInfo | null) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const st = useRef<{ L?: typeof Leaflet; map?: Leaflet.Map; driver?: Leaflet.Marker; dest?: Leaflet.Marker; trail?: Leaflet.Polyline; road?: Leaflet.Polyline; fitted?: boolean; pos?: LatLng; anim?: number; routeKey?: string }>({});

  useEffect(() => {
    let cancelled = false;
    import("leaflet").then((mod) => {
      if (cancelled || !ref.current || st.current.map) return;
      const L = (mod as unknown as { default?: typeof Leaflet }).default ?? (mod as unknown as typeof Leaflet);
      const map = L.map(ref.current, { zoomControl: false, attributionControl: false }).setView(driver ?? dest ?? [6.4969, 2.6289], 14);
      L.control.zoom({ position: "bottomright" }).addTo(map);

      // Tuiles Esri World Street Map : libres, stables, mondiales, sans watermark API KEY REQUIRED
      L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}", {
        maxZoom: 19,
        attribution: "Tiles © Esri",
      }).addTo(map);

      st.current = { L, map };
      update();
    });
    return () => {
      cancelled = true;
      if (st.current.anim) cancelAnimationFrame(st.current.anim);
      st.current.map?.remove();
      st.current = {};
    };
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
      s.driver!.setLatLng(p);
      s.pos = p;
      if (k < 1) s.anim = requestAnimationFrame(step);
    };
    s.anim = requestAnimationFrame(step);
  }

  async function route(a: LatLng, b: LatLng) {
    const s = st.current;
    const key = `${a[0].toFixed(3)},${a[1].toFixed(3)}>${b[0].toFixed(5)},${b[1].toFixed(5)}`;
    if (s.routeKey === key) return;
    s.routeKey = key;
    try {
      const r = await fetch(`https://router.project-osrm.org/route/v1/driving/${a[1]},${a[0]};${b[1]},${b[0]}?overview=full&geometries=geojson`);
      const j = (await r.json()) as { routes?: { distance: number; duration: number; geometry: { coordinates: [number, number][] } }[] };
      const best = j.routes?.[0];
      if (!best || !s.L || !s.map) throw new Error("no route");
      const pts = best.geometry.coordinates.map(([lng, lat]) => [lat, lng] as LatLng);
      if (!s.road) s.road = s.L.polyline(pts, { color: "#ec4899", weight: 5, opacity: 0.85, className: "eg-road" }).addTo(s.map);
      else s.road.setLatLngs(pts).setStyle({ dashArray: undefined, opacity: 0.85 });
      onRoute?.({ km: best.distance / 1000, minutes: Math.max(1, Math.round((best.duration / 60) * 0.8)) });
    } catch {
      // Même si le service routier est momentanément indisponible, ne laisse pas
      // la carte avec uniquement la moto : affiche une liaison visible et une ETA indicative.
      if (s.L && s.map) {
        const fallback: LatLng[] = [a, b];
        if (!s.road) s.road = s.L.polyline(fallback, { color: "#ec4899", weight: 5, opacity: 0.85, dashArray: "8, 8" }).addTo(s.map);
        else s.road.setLatLngs(fallback).setStyle({ dashArray: "8, 8", opacity: 0.85 });
      }
      const km = distanceKm(a, b);
      onRoute?.({ km, minutes: Math.max(1, Math.round((km / 20) * 60)) });
    }
  }

  function update() {
    const s = st.current;
    const { L, map } = s;
    if (!L || !map) return;
    if (dest) {
      if (!s.dest) s.dest = L.marker(dest, { icon: L.divIcon({ html: PIN, className: "", iconSize: [30, 40], iconAnchor: [15, 40] }) }).addTo(map).bindTooltip("Adresse de livraison");
      else s.dest.setLatLng(dest);
    }
    if (driver) {
      if (!s.driver) {
        s.driver = L.marker(driver, { icon: L.divIcon({ html: MOTO, className: "", iconSize: [44, 44], iconAnchor: [22, 22] }), zIndexOffset: 1000 }).addTo(map).bindTooltip("Livreur en approche");
        s.pos = driver;
      } else {
        glide(driver);
        // Keep the courier visible during long trips without constantly recentering the map.
        if (map && s.fitted && !map.getBounds().pad(-0.12).contains(driver)) {
          map.panTo(driver, { animate: true, duration: 0.6 });
        }
      }
    }
    if (path && path.length > 1) {
      if (!s.trail) s.trail = L.polyline(path, { color: "#ec4899", weight: 4, opacity: 0.7, dashArray: "6, 8" }).addTo(map);
      else s.trail.setLatLngs(path);
    }
    if (driver && dest) route(driver, dest);
    if (!s.fitted && (driver || dest)) {
      const pts: LatLng[] = [];
      if (driver) pts.push(driver);
      if (dest) pts.push(dest);
      if (pts.length > 0) {
        map.fitBounds(L.latLngBounds(pts), { padding: [50, 50], maxZoom: 16 });
        s.fitted = true;
      }
    }
  }

  useEffect(() => { update(); });

  return <div ref={ref} className={`relative z-0 isolate ${className ?? "h-64 w-full rounded-2xl"}`} />;
}
