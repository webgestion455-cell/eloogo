import { useEffect, useRef } from "react";
import type * as Leaflet from "leaflet";

type LatLng = [number, number];

/** Real-time map (OpenStreetMap tiles). Leaflet is loaded only in the browser. */
export function LiveMap({ driver, dest, path, className }: { driver?: LatLng | null; dest?: LatLng | null; path?: LatLng[]; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const state = useRef<{ L?: typeof Leaflet; map?: Leaflet.Map; driver?: Leaflet.CircleMarker; dest?: Leaflet.CircleMarker; line?: Leaflet.Polyline; route?: Leaflet.Polyline; fitted?: boolean }>({});

  useEffect(() => {
    let cancelled = false;
    import("leaflet").then((mod) => {
      if (cancelled || !ref.current || state.current.map) return;
      const L = (mod as unknown as { default?: typeof Leaflet }).default ?? (mod as unknown as typeof Leaflet);
      const map = L.map(ref.current, { zoomControl: true, attributionControl: true }).setView(driver ?? dest ?? [6.4969, 2.6289], 13);
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" }).addTo(map);
      state.current = { L, map };
      update();
    });
    return () => {
      cancelled = true;
      state.current.map?.remove();
      state.current = {};
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function update() {
    const { L, map } = state.current;
    if (!L || !map) return;
    if (driver) {
      if (!state.current.driver) state.current.driver = L.circleMarker(driver, { radius: 10, color: "#ffffff", weight: 3, fillColor: "#1f4d3a", fillOpacity: 1 }).addTo(map).bindTooltip("Livreur");
      else state.current.driver.setLatLng(driver);
    }
    if (dest) {
      if (!state.current.dest) state.current.dest = L.circleMarker(dest, { radius: 9, color: "#ffffff", weight: 3, fillColor: "#c9a14a", fillOpacity: 1 }).addTo(map).bindTooltip("Destination");
      else state.current.dest.setLatLng(dest);
    }
    if (path && path.length > 1) {
      if (!state.current.route) state.current.route = L.polyline(path, { color: "#1f4d3a", weight: 4, opacity: 0.8 }).addTo(map);
      else state.current.route.setLatLngs(path);
    }
    if (driver && dest) {
      if (!state.current.line) state.current.line = L.polyline([driver, dest], { color: "#c9a14a", weight: 3, dashArray: "6 8" }).addTo(map);
      else state.current.line.setLatLngs([driver, dest]);
    }
    const pts = [driver, dest].filter(Boolean) as LatLng[];
    if (!state.current.fitted && pts.length) {
      if (pts.length > 1) map.fitBounds(L.latLngBounds(pts), { padding: [40, 40] });
      else map.setView(pts[0], 15);
      state.current.fitted = true;
    } else if (driver && pts.length === 1) map.panTo(driver);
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
