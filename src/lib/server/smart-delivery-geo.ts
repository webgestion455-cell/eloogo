export type GeoFeature = { type?: string; geometry?: { type?: string; coordinates?: unknown }; properties?: Record<string, unknown> };

type Point = [number, number];

function pointInRing(point: Point, ring: Point[]): boolean {
  const [x, y] = point;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i] ?? [0, 0];
    const [xj, yj] = ring[j] ?? [0, 0];
    const crosses = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / ((yj - yi) || Number.EPSILON) + xi;
    if (crosses) inside = !inside;
  }
  return inside;
}

export function pointInsideGeoJson(point: Point, geometry: { type?: string; coordinates?: unknown }): boolean {
  const coords = geometry.coordinates;
  if (geometry.type === "Polygon" && Array.isArray(coords)) {
    const rings = coords as Point[][];
    return Boolean(rings[0] && pointInRing(point, rings[0]) && !rings.slice(1).some((ring) => pointInRing(point, ring)));
  }
  if (geometry.type === "MultiPolygon" && Array.isArray(coords)) {
    return (coords as Point[][][]).some((polygon) =>
      Boolean(polygon[0] && pointInRing(point, polygon[0]) && !polygon.slice(1).some((ring) => pointInRing(point, ring))),
    );
  }
  return false;
}

