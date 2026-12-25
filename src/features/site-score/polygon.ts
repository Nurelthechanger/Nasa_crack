/** Plane geometry of the outline drawn for the Site check (pure, unit-tested). */

/** Polygon ring as [lon, lat] vertices (not closed: first ≠ last). */
export type Ring = [number, number][];

const KM_PER_DEG = 111.32;

export function bboxOf(ring: Ring) {
  const lons = ring.map((p) => p[0]);
  const lats = ring.map((p) => p[1]);
  return { lonMin: Math.min(...lons), lonMax: Math.max(...lons), latMin: Math.min(...lats), latMax: Math.max(...lats) };
}

/** Area in km² (local equirectangular projection — fine for regions up to a few hundred km). */
export function areaKm2(ring: Ring): number {
  if (ring.length < 3) return 0;
  const lat0 = (bboxOf(ring).latMin + bboxOf(ring).latMax) / 2;
  const kx = KM_PER_DEG * Math.cos((lat0 * Math.PI) / 180);
  let s = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x1, y1] = ring[i];
    const [x2, y2] = ring[(i + 1) % ring.length];
    s += x1 * kx * (y2 * KM_PER_DEG) - x2 * kx * (y1 * KM_PER_DEG);
  }
  return Math.abs(s) / 2;
}

/** Area-weighted centroid [lon, lat]; falls back to the vertex mean for degenerate rings. */
export function centroid(ring: Ring): [number, number] {
  let a = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x1, y1] = ring[i];
    const [x2, y2] = ring[(i + 1) % ring.length];
    const f = x1 * y2 - x2 * y1;
    a += f;
    cx += (x1 + x2) * f;
    cy += (y1 + y2) * f;
  }
  if (Math.abs(a) < 1e-12) {
    return [ring.reduce((s, p) => s + p[0], 0) / ring.length, ring.reduce((s, p) => s + p[1], 0) / ring.length];
  }
  return [cx / (3 * a), cy / (3 * a)];
}

/** Edges i → i+1 and j → j+1 that cross, or null for a simple outline. */
function crossing(ring: Ring): [number, number] | null {
  const n = ring.length;
  const side = (a: [number, number], b: [number, number], p: [number, number]) => Math.sign((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]));
  for (let i = 0; i < n - 1; i++) {
    for (let j = i + 1; j < n; j++) {
      const [a, b, c, d] = [ring[i], ring[i + 1], ring[j], ring[(j + 1) % n]];
      if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) return [i, j];
    }
  }
  return null;
}

/**
 * Corners clicked criss-cross make an outline with no inside of its own: its
 * "centre" can lie hundreds of kilometres away. Turn the stretch between two
 * crossing edges around until none cross. Every turn shortens the outline, so
 * this ends; the limit is for made-up links with thousands of corners.
 */
export function untangle(ring: Ring): Ring {
  let out = ring;
  for (let turn = 0; turn < 500; turn++) {
    const hit = crossing(out);
    if (!hit) break;
    const [i, j] = hit;
    out = [...out.slice(0, i + 1), ...out.slice(i + 1, j + 1).reverse(), ...out.slice(j + 1)];
  }
  return out;
}

export function pointInPolygon([x, y]: [number, number], ring: Ring): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** The centroid, or the nearest spot inside when the area bends around it (a bay, a valley). */
export function middle(ring: Ring): [number, number] {
  const c = centroid(ring);
  if (pointInPolygon(c, ring)) return c;
  const b = bboxOf(ring);
  const N = 24;
  let best = c;
  let bestDist = Infinity;
  for (let i = 0; i < N * N; i++) {
    const p: [number, number] = [b.lonMin + (((i % N) + 0.5) / N) * (b.lonMax - b.lonMin), b.latMin + ((Math.floor(i / N) + 0.5) / N) * (b.latMax - b.latMin)];
    const dist = Math.hypot(p[0] - c[0], p[1] - c[1]);
    if (dist < bestDist && pointInPolygon(p, ring)) [best, bestDist] = [p, dist];
  }
  return best;
}
