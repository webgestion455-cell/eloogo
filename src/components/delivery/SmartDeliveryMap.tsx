import { useEffect, useRef, useState } from "react";
import type * as Leaflet from "leaflet";

type DeliveryZone = { id: string; name: string; geometry_geojson?: { type?: string; coordinates?: unknown } | null; active?: boolean };
type Origin = { lat: number; lng: number };
type DeliveryRoute = { id: string; geometry?: { type?: string; coordinates?: unknown } | null };

export function SmartDeliveryMap({ origin, zones, routes = [], className }: { origin: Origin | null; zones: DeliveryZone[]; routes?: DeliveryRoute[]; className?: string }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<Leaflet.Map | null>(null);
  const leafletRef = useRef<typeof Leaflet | null>(null);
  const layerRef = useRef<Leaflet.FeatureGroup | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    import("leaflet").then((module) => {
      if (cancelled || !containerRef.current || mapRef.current) return;
      const L = (module as unknown as { default?: typeof Leaflet }).default ?? (module as unknown as typeof Leaflet);
      const map = L.map(containerRef.current, { zoomControl: false, attributionControl: false });
      L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}", {
        maxZoom: 19,
        attribution: "Tiles © Esri",
      }).addTo(map);
      L.control.zoom({ position: "bottomright" }).addTo(map);
      leafletRef.current = L;
      mapRef.current = map;
      layerRef.current = L.featureGroup().addTo(map);
      setReady(true);
    }).catch((error) => console.error("[smart-delivery-map] map initialization failed", error));
    return () => {
      cancelled = true;
      mapRef.current?.remove();
      mapRef.current = null;
      leafletRef.current = null;
      layerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const L = leafletRef.current;
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!ready || !L || !map || !layer) return;
    layer.clearLayers();

    if (origin && Number.isFinite(origin.lat) && Number.isFinite(origin.lng)) {
      L.marker([origin.lat, origin.lng]).addTo(layer).bindTooltip("Établissement", { direction: "top" });
    }
    for (const zone of zones) {
      if (!zone.geometry_geojson) continue;
      const feature = {
        type: "Feature" as const,
        properties: { name: zone.name },
        geometry: zone.geometry_geojson as GeoJSON.Geometry,
      };
      L.geoJSON(feature, {
        style: {
          color: zone.active === false ? "#9ca3af" : "#7c3aed",
          weight: 2,
          opacity: 0.9,
          fillColor: zone.active === false ? "#9ca3af" : "#8b5cf6",
          fillOpacity: zone.active === false ? 0.08 : 0.18,
        },
      }).bindTooltip(zone.name).addTo(layer);
    }
    for (const route of routes) {
      if (!route.geometry || !["LineString", "MultiLineString"].includes(route.geometry.type ?? "")) continue;
      const feature = { type: "Feature" as const, properties: { id: route.id }, geometry: route.geometry as GeoJSON.Geometry };
      const routeLayer = L.geoJSON(feature, { style: { color: "#0ea5e9", weight: 3, opacity: 0.85 } }).addTo(layer);
      const coordinates = route.geometry.type === "LineString"
        ? route.geometry.coordinates as [number, number][]
        : (route.geometry.coordinates as [number, number][][]).flat();
      const destination = coordinates[coordinates.length - 1];
      if (destination) L.circleMarker([destination[1], destination[0]], { radius: 4, color: "#0284c7", fillOpacity: 1 }).addTo(layer);
      routeLayer.bindTooltip("Itinéraire récent");
    }
    if (layer.getLayers().length) {
      const bounds = layer.getBounds();
      if (bounds.isValid()) map.fitBounds(bounds, { padding: [28, 28], maxZoom: 15 });
    } else if (origin) {
      map.setView([origin.lat, origin.lng], 13);
    } else {
      map.setView([0, 0], 2);
    }
  }, [ready, origin?.lat, origin?.lng, zones, routes]);

  return <div ref={containerRef} className={`relative z-0 isolate min-h-64 w-full overflow-hidden rounded-xl ${className ?? "h-[360px]"}`} />;
}
