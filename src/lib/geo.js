/* ==========================================================================
   Utilitas GIS terpusat. Semua koordinat masuk dalam urutan GeoJSON [lng, lat]
   (WGS84, derajat). Worker sudah mereproyeksi semua layer ke WGS84 sebelum
   data sampai ke sini, jadi satuan hasil di bawah selalu meter / meter persegi.

   Metode (dicantumkan juga di panel "Metode" setiap hasil analisis):
   - Jarak antar titik: haversine pada bola R = 6.371.008,8 m (galat < 0,5 %
     terhadap elipsoid WGS84 pada lintang Rote).
   - Luas: rumus luas cincin pada bola (Chamberlain & Duquette, 2007), sama
     dengan yang dipakai turf.js / geojson-area.
   - Jarak titik ke garis/poligon: proyeksi equirectangular lokal yang berpusat
     di titik asal. Akurat < 0,5 % untuk jarak hingga ~200 km.
   ========================================================================== */

export const EARTH_RADIUS = 6371008.8;
const RAD = Math.PI / 180;

/* ---------- Validasi ---------- */
export const validCoord = (c) =>
  Array.isArray(c) &&
  Number.isFinite(c[0]) &&
  Number.isFinite(c[1]) &&
  c[0] >= -180 &&
  c[0] <= 180 &&
  c[1] >= -90 &&
  c[1] <= 90;

// Membuang koordinat rusak dan cincin/garis yang jadi terlalu pendek.
// Mengembalikan geometri baru, atau null bila tidak ada yang tersisa.
export function cleanGeometry(g) {
  if (!g || !g.type) return null;
  const pts = (arr) => (Array.isArray(arr) ? arr.filter(validCoord) : []);
  const ring = (r) => {
    const p = pts(r);
    return p.length >= 4 ? p : null;
  };
  const poly = (rings) => {
    if (!Array.isArray(rings)) return null;
    const outer = ring(rings[0]);
    if (!outer) return null;
    return [outer, ...rings.slice(1).map(ring).filter(Boolean)];
  };
  switch (g.type) {
    case "Point":
      return validCoord(g.coordinates) ? g : null;
    case "MultiPoint": {
      const c = pts(g.coordinates);
      return c.length ? { ...g, coordinates: c } : null;
    }
    case "LineString": {
      const c = pts(g.coordinates);
      return c.length >= 2 ? { ...g, coordinates: c } : null;
    }
    case "MultiLineString": {
      const c = (g.coordinates ?? []).map(pts).filter((l) => l.length >= 2);
      return c.length ? { ...g, coordinates: c } : null;
    }
    case "Polygon": {
      const c = poly(g.coordinates);
      return c ? { ...g, coordinates: c } : null;
    }
    case "MultiPolygon": {
      const c = (g.coordinates ?? []).map(poly).filter(Boolean);
      return c.length ? { ...g, coordinates: c } : null;
    }
    case "GeometryCollection": {
      const c = (g.geometries ?? []).map(cleanGeometry).filter(Boolean);
      return c.length ? { ...g, geometries: c } : null;
    }
    default:
      return null;
  }
}

/* ---------- Iterasi bentuk ---------- */
// Daftar poligon (array cincin) dari Polygon/MultiPolygon/GeometryCollection
export function polygonsOf(g) {
  if (!g) return [];
  if (g.type === "Polygon") return [g.coordinates];
  if (g.type === "MultiPolygon") return g.coordinates;
  if (g.type === "GeometryCollection") return g.geometries.flatMap(polygonsOf);
  return [];
}
export function linesOf(g) {
  if (!g) return [];
  if (g.type === "LineString") return [g.coordinates];
  if (g.type === "MultiLineString") return g.coordinates;
  if (g.type === "GeometryCollection") return g.geometries.flatMap(linesOf);
  return [];
}
export function pointsOf(g) {
  if (!g) return [];
  if (g.type === "Point") return [g.coordinates];
  if (g.type === "MultiPoint") return g.coordinates;
  if (g.type === "GeometryCollection") return g.geometries.flatMap(pointsOf);
  return [];
}
export function kindOf(g) {
  if (!g) return "unknown";
  if (/Polygon/.test(g.type)) return "polygon";
  if (/LineString/.test(g.type)) return "line";
  if (/Point/.test(g.type)) return "point";
  if (g.type === "GeometryCollection")
    return kindOf(g.geometries?.[0]) ?? "unknown";
  return "unknown";
}
function eachCoord(g, fn) {
  if (!g) return;
  if (g.type === "GeometryCollection")
    return g.geometries.forEach((x) => eachCoord(x, fn));
  const walk = (c) => (typeof c[0] === "number" ? fn(c) : c.forEach(walk));
  walk(g.coordinates);
}

/* ---------- Bbox ---------- */
export function bboxOf(g) {
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  eachCoord(g, ([x, y]) => {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  });
  return Number.isFinite(minX) ? [minX, minY, maxX, maxY] : null;
}
export const bboxUnion = (a, b) =>
  !a
    ? b
    : !b
      ? a
      : [
          Math.min(a[0], b[0]),
          Math.min(a[1], b[1]),
          Math.max(a[2], b[2]),
          Math.max(a[3], b[3]),
        ];
export const bboxIntersects = (a, b) =>
  Boolean(a && b) &&
  a[0] <= b[2] &&
  a[2] >= b[0] &&
  a[1] <= b[3] &&
  a[3] >= b[1];
export const bboxToLeaflet = (b) =>
  b
    ? [
        [b[1], b[0]],
        [b[3], b[2]],
      ]
    : null;
// Bbox yang diperlebar dengan jarak (meter), dipakai untuk prapenyaringan buffer
export function bboxExpand(b, meters) {
  const dLat = meters / (EARTH_RADIUS * RAD);
  const lat = Math.max(Math.abs(b[1]), Math.abs(b[3]));
  const dLng =
    meters / (EARTH_RADIUS * RAD * Math.max(0.01, Math.cos(lat * RAD)));
  return [b[0] - dLng, b[1] - dLat, b[2] + dLng, b[3] + dLat];
}

/* ---------- Jarak ---------- */
export function haversine(a, b) {
  const dLat = (b[1] - a[1]) * RAD;
  const dLng = (b[0] - a[0]) * RAD;
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a[1] * RAD) * Math.cos(b[1] * RAD) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS * Math.asin(Math.min(1, Math.sqrt(s)));
}
export function lineLength(coords) {
  let s = 0;
  for (let i = 1; i < coords.length; i++)
    s += haversine(coords[i - 1], coords[i]);
  return s;
}
export function lengthOf(g) {
  return linesOf(g).reduce((s, l) => s + lineLength(l), 0);
}
// Titik tujuan dari titik awal, arah (derajat dari utara) dan jarak (meter) pada bola
export function destination([lng, lat], bearing, meters) {
  const d = meters / EARTH_RADIUS;
  const b = bearing * RAD;
  const p1 = lat * RAD;
  const l1 = lng * RAD;
  const p2 = Math.asin(
    Math.sin(p1) * Math.cos(d) + Math.cos(p1) * Math.sin(d) * Math.cos(b),
  );
  const l2 =
    l1 +
    Math.atan2(
      Math.sin(b) * Math.sin(d) * Math.cos(p1),
      Math.cos(d) - Math.sin(p1) * Math.sin(p2),
    );
  return [((l2 / RAD + 540) % 360) - 180, p2 / RAD];
}
// Lingkaran geodesik (cincin tertutup) untuk menggambar buffer
export function circleRing(center, meters, steps = 72) {
  const ring = [];
  for (let i = 0; i < steps; i++)
    ring.push(destination(center, (i * 360) / steps, meters));
  ring.push(ring[0]);
  return ring;
}

/* ---------- Luas ---------- */
function ringAreaSigned(ring) {
  let s = 0;
  const n = ring.length;
  if (n < 3) return 0;
  for (let i = 0; i < n - 1; i++) {
    const p1 = ring[i];
    const p2 = ring[i + 1];
    s +=
      (p2[0] - p1[0]) *
      RAD *
      (2 + Math.sin(p1[1] * RAD) + Math.sin(p2[1] * RAD));
  }
  return (s * EARTH_RADIUS * EARTH_RADIUS) / 2;
}
export const ringArea = (ring) => Math.abs(ringAreaSigned(ring));
export function areaOf(g) {
  return polygonsOf(g).reduce(
    (s, rings) =>
      s +
      Math.max(
        0,
        ringArea(rings[0]) -
          rings.slice(1).reduce((h, r) => h + ringArea(r), 0),
      ),
    0,
  );
}
export function perimeterOf(g) {
  return polygonsOf(g).reduce(
    (s, rings) => s + rings.reduce((t, r) => t + lineLength(r), 0),
    0,
  );
}

/* ---------- Point in polygon ---------- */
function inRing([x, y], ring) {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0],
      yi = ring[i][1],
      xj = ring[j][0],
      yj = ring[j][1];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi)
      c = !c;
  }
  return c;
}
// Bbox per cincin di-cache: uji cepat sebelum ray casting (penting untuk MultiPolygon besar)
const ringBoxes = new WeakMap();
function ringBox(ring) {
  let b = ringBoxes.get(ring);
  if (!b) {
    b = [Infinity, Infinity, -Infinity, -Infinity];
    for (const [x, y] of ring) {
      if (x < b[0]) b[0] = x;
      if (y < b[1]) b[1] = y;
      if (x > b[2]) b[2] = x;
      if (y > b[3]) b[3] = y;
    }
    ringBoxes.set(ring, b);
  }
  return b;
}
export function pointInPolygonRings(pt, rings) {
  const b = ringBox(rings[0]);
  if (pt[0] < b[0] || pt[0] > b[2] || pt[1] < b[1] || pt[1] > b[3])
    return false;
  if (!inRing(pt, rings[0])) return false;
  for (let k = 1; k < rings.length; k++) if (inRing(pt, rings[k])) return false;
  return true;
}
export function pointInGeometry(pt, g) {
  return polygonsOf(g).some((rings) => pointInPolygonRings(pt, rings));
}

/* ---------- Titik representatif ---------- */
// Centroid luas planar (lng/lat) untuk satu cincin; cukup untuk wilayah kecil
function ringCentroid(ring) {
  let a = 0,
    cx = 0,
    cy = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    const [x0, y0] = ring[i];
    const [x1, y1] = ring[i + 1];
    const f = x0 * y1 - x1 * y0;
    a += f;
    cx += (x0 + x1) * f;
    cy += (y0 + y1) * f;
  }
  if (Math.abs(a) < 1e-15) {
    const n = Math.max(1, ring.length - 1);
    return [
      ring.slice(0, n).reduce((s, p) => s + p[0], 0) / n,
      ring.slice(0, n).reduce((s, p) => s + p[1], 0) / n,
    ];
  }
  return [cx / (3 * a), cy / (3 * a)];
}
// Titik yang dijamin berada DI DALAM poligon (untuk label & penugasan wilayah).
// Centroid bila di dalam; bila tidak, titik tengah ruas terlebar pada garis horizontal melalui centroid.
function polygonInteriorPoint(rings) {
  const c = ringCentroid(rings[0]);
  if (pointInPolygonRings(c, rings)) return c;
  const bb = bboxOf({ type: "Polygon", coordinates: rings });
  const tries = [
    c[1],
    (bb[1] + bb[3]) / 2,
    bb[1] + (bb[3] - bb[1]) * 0.33,
    bb[1] + (bb[3] - bb[1]) * 0.66,
  ];
  for (const y of tries) {
    const xs = [];
    rings.forEach((ring) => {
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [xi, yi] = ring[i];
        const [xj, yj] = ring[j];
        if (yi > y !== yj > y) xs.push(((xj - xi) * (y - yi)) / (yj - yi) + xi);
      }
    });
    xs.sort((a, b) => a - b);
    let best = null;
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const w = xs[k + 1] - xs[k];
      if (!best || w > best.w) best = { w, x: (xs[k] + xs[k + 1]) / 2 };
    }
    if (best && best.w > 0) return [best.x, y];
  }
  return rings[0][0];
}
// Titik representatif sebuah geometri: poligon -> titik interior bagian terluas,
// garis -> titik tengah menurut panjang, titik -> rata-rata.
export function representativePoint(g) {
  const polys = polygonsOf(g);
  if (polys.length) {
    let best = polys[0],
      bestA = -1;
    polys.forEach((rings) => {
      const a = ringArea(rings[0]);
      if (a > bestA) {
        bestA = a;
        best = rings;
      }
    });
    return polygonInteriorPoint(best);
  }
  const lines = linesOf(g);
  if (lines.length) {
    const longest = lines.reduce((a, b) =>
      lineLength(b) > lineLength(a) ? b : a,
    );
    const half = lineLength(longest) / 2;
    let acc = 0;
    for (let i = 1; i < longest.length; i++) {
      const seg = haversine(longest[i - 1], longest[i]);
      if (acc + seg >= half) {
        const t = seg ? (half - acc) / seg : 0;
        return [
          longest[i - 1][0] + t * (longest[i][0] - longest[i - 1][0]),
          longest[i - 1][1] + t * (longest[i][1] - longest[i - 1][1]),
        ];
      }
      acc += seg;
    }
    return longest[0];
  }
  const pts = pointsOf(g);
  if (!pts.length) return null;
  return [
    pts.reduce((s, p) => s + p[0], 0) / pts.length,
    pts.reduce((s, p) => s + p[1], 0) / pts.length,
  ];
}

/* ---------- Jarak titik ke geometri ---------- */
// Proyeksi lokal (meter) berpusat di `origin`
function projector(origin) {
  const k = EARTH_RADIUS * RAD;
  const kx = k * Math.cos(origin[1] * RAD);
  return (p) => [(p[0] - origin[0]) * kx, (p[1] - origin[1]) * k];
}
const segDist2 = (p, a, b) => {
  const dx = b[0] - a[0],
    dy = b[1] - a[1];
  const L2 = dx * dx + dy * dy;
  let t = L2 ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2 : 0;
  t = Math.max(0, Math.min(1, t));
  const x = a[0] + t * dx - p[0],
    y = a[1] + t * dy - p[1];
  return { d2: x * x + y * y, t };
};
// Jarak terpendek (meter) dari titik ke geometri + titik terdekat pada geometri.
// Titik di dalam poligon berjarak 0.
export function distanceToGeometry(pt, g) {
  if (pointInGeometry(pt, g)) return { meters: 0, nearest: pt, inside: true };
  const proj = projector(pt);
  const P = [0, 0];
  let best = { d2: Infinity, nearest: null };
  const visitPath = (coords) => {
    const q = coords.map(proj);
    for (let i = 1; i < q.length; i++) {
      const r = segDist2(P, q[i - 1], q[i]);
      if (r.d2 < best.d2) {
        const a = coords[i - 1],
          b = coords[i];
        best = {
          d2: r.d2,
          nearest: [a[0] + r.t * (b[0] - a[0]), a[1] + r.t * (b[1] - a[1])],
        };
      }
    }
    if (q.length === 1) {
      const d2 = q[0][0] ** 2 + q[0][1] ** 2;
      if (d2 < best.d2) best = { d2, nearest: coords[0] };
    }
  };
  polygonsOf(g).forEach((rings) => rings.forEach(visitPath));
  linesOf(g).forEach(visitPath);
  pointsOf(g).forEach((p) => visitPath([p]));
  if (!best.nearest) return { meters: Infinity, nearest: null, inside: false };
  // Jarak akhir dihitung ulang dengan haversine agar konsisten dengan alat ukur
  return {
    meters: haversine(pt, best.nearest),
    nearest: best.nearest,
    inside: false,
  };
}
// Batas bawah jarak (meter) dari titik ke bbox: dipakai untuk memangkas kandidat
export function distanceToBbox(pt, b) {
  const x = Math.max(b[0], Math.min(pt[0], b[2]));
  const y = Math.max(b[1], Math.min(pt[1], b[3]));
  return x === pt[0] && y === pt[1] ? 0 : haversine(pt, [x, y]) * 0.995;
}

/* ---------- Irisan ---------- */
function segmentsCross(a, b, c, d) {
  const o = (p, q, r) =>
    Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  const o1 = o(a, b, c),
    o2 = o(a, b, d),
    o3 = o(c, d, a),
    o4 = o(c, d, b);
  if (o1 !== o2 && o3 !== o4) return true;
  const on = (p, q, r) =>
    Math.min(p[0], r[0]) <= q[0] &&
    q[0] <= Math.max(p[0], r[0]) &&
    Math.min(p[1], r[1]) <= q[1] &&
    q[1] <= Math.max(p[1], r[1]);
  return (
    (o1 === 0 && on(a, c, b)) ||
    (o2 === 0 && on(a, d, b)) ||
    (o3 === 0 && on(c, a, d)) ||
    (o4 === 0 && on(c, b, d))
  );
}
function pathsCross(p, q) {
  for (let i = 1; i < p.length; i++)
    for (let j = 1; j < q.length; j++)
      if (segmentsCross(p[i - 1], p[i], q[j - 1], q[j])) return true;
  return false;
}
// Apakah dua geometri bersinggungan/beririsan (planar pada lng/lat; cukup untuk uji ya/tidak)
export function geometriesIntersect(a, b) {
  const ba = bboxOf(a),
    bb = bboxOf(b);
  if (!bboxIntersects(ba, bb)) return false;
  const pa = polygonsOf(a),
    pb = polygonsOf(b);
  // Hanya simpul di dalam bbox lawan yang perlu diuji (memangkas kerja untuk poligon besar)
  const inBox = (v, box) =>
    v[0] >= box[0] && v[0] <= box[2] && v[1] >= box[1] && v[1] <= box[3];
  const vertsA = [
    ...pa.flatMap((r) => r[0]),
    ...linesOf(a).flat(),
    ...pointsOf(a),
  ].filter((v) => inBox(v, bb));
  const vertsB = [
    ...pb.flatMap((r) => r[0]),
    ...linesOf(b).flat(),
    ...pointsOf(b),
  ].filter((v) => inBox(v, ba));
  if (pb.length && vertsA.some((v) => pointInGeometry(v, b))) return true;
  if (pa.length && vertsB.some((v) => pointInGeometry(v, a))) return true;
  const pathsA = [...pa.flatMap((r) => r), ...linesOf(a)];
  const pathsB = [...pb.flatMap((r) => r), ...linesOf(b)];
  if (pathsA.some((p) => pathsB.some((q) => pathsCross(p, q)))) return true;
  // titik vs titik / titik di atas garis
  const ptsA = pointsOf(a),
    ptsB = pointsOf(b);
  if (ptsA.length && ptsB.length)
    return ptsA.some((p) => ptsB.some((q) => p[0] === q[0] && p[1] === q[1]));
  return false;
}
// Panjang (meter) bagian garis yang berada di dalam poligon. Sampling tiap <= step meter
export function lengthInside(lineGeom, polyGeom, step = 100) {
  let inside = 0;
  linesOf(lineGeom).forEach((coords) => {
    for (let i = 1; i < coords.length; i++) {
      const a = coords[i - 1],
        b = coords[i];
      const seg = haversine(a, b);
      const n = Math.max(1, Math.ceil(seg / step));
      for (let k = 0; k < n; k++) {
        const t = (k + 0.5) / n;
        if (
          pointInGeometry(
            [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])],
            polyGeom,
          )
        )
          inside += seg / n;
      }
    }
  });
  return inside;
}
// Perkiraan luas tumpang-tindih dua poligon (m²) dengan sampling grid di bbox irisan.
// Mengembalikan juga resolusi grid agar galat bisa dinyatakan ke pengguna.
export function overlapArea(a, b, gridMax = 140) {
  const ba = bboxOf(a),
    bb = bboxOf(b);
  if (!bboxIntersects(ba, bb)) return { m2: 0, cellM: 0 };
  // Resolusi grid menyesuaikan kerumitan geometri agar tidak membekukan peramban
  let verts = 0;
  [a, b].forEach((g) =>
    polygonsOf(g).forEach((rings) => rings.forEach((r) => (verts += r.length))),
  );
  const grid =
    verts > 40000
      ? Math.min(gridMax, 40)
      : verts > 8000
        ? Math.min(gridMax, 70)
        : gridMax;
  const box = [
    Math.max(ba[0], bb[0]),
    Math.max(ba[1], bb[1]),
    Math.min(ba[2], bb[2]),
    Math.min(ba[3], bb[3]),
  ];
  const dx = (box[2] - box[0]) / grid,
    dy = (box[3] - box[1]) / grid;
  let hits = 0;
  for (let i = 0; i < grid; i++)
    for (let j = 0; j < grid; j++) {
      const p = [box[0] + (i + 0.5) * dx, box[1] + (j + 0.5) * dy];
      if (pointInGeometry(p, a) && pointInGeometry(p, b)) hits++;
    }
  const boxArea = ringArea([
    [box[0], box[1]],
    [box[2], box[1]],
    [box[2], box[3]],
    [box[0], box[3]],
    [box[0], box[1]],
  ]);
  const cellM = Math.sqrt(boxArea / (grid * grid));
  return { m2: (hits / (grid * grid)) * boxArea, cellM, grid };
}

/* ---------- Format ---------- */
const nf = (n, d = 0) =>
  n.toLocaleString("id-ID", {
    maximumFractionDigits: d,
    minimumFractionDigits: d,
  });
export function formatDistance(m) {
  if (!Number.isFinite(m)) return "-";
  if (m < 1000) return `${nf(m)} m`;
  return `${nf(m / 1000, m < 10000 ? 2 : 1)} km`;
}
export function formatArea(m2) {
  if (!Number.isFinite(m2)) return "-";
  if (m2 < 10000) return `${nf(m2)} m²`;
  if (m2 < 1e6) return `${nf(m2 / 10000, 1)} ha`;
  return `${nf(m2 / 1e6, m2 < 1e8 ? 2 : 0)} km²`;
}
export const formatHa = (m2) => `${nf(m2 / 10000, m2 < 1e6 ? 1 : 0)} ha`;
export function toDMS(value, pos, neg) {
  const hemi = value >= 0 ? pos : neg;
  const v = Math.abs(value);
  const d = Math.floor(v);
  const mFloat = (v - d) * 60;
  const m = Math.floor(mFloat);
  const s = (mFloat - m) * 60;
  return `${d}°${String(m).padStart(2, "0")}′${s.toFixed(1).padStart(4, "0")}″ ${hemi}`;
}
export const formatLatLng = ([lng, lat], mode = "dd") =>
  mode === "dms"
    ? `${toDMS(lat, "LU", "LS")}, ${toDMS(lng, "BT", "BB")}`
    : `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
