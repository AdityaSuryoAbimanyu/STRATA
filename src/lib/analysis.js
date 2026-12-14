/* ==========================================================================
   Analisis spasial di sisi klien. Fungsi murni: menerima fitur GeoJSON WGS84,
   mengembalikan angka + grafis + teks metode. Tidak ada efek samping.
   Semua jarak dalam meter (geodesik), luas dalam m².
   ========================================================================== */
import {
  bboxExpand,
  bboxOf,
  bboxIntersects,
  circleRing,
  distanceToBbox,
  distanceToGeometry,
  geometriesIntersect,
  haversine,
  lengthInside,
  linesOf,
  overlapArea,
  pointInGeometry,
  pointsOf,
  polygonsOf,
  ringArea,
} from "./geo.js";
import {
  areaOfFeature,
  bboxOfFeature,
  infoOf,
  perimeterOfFeature,
  repPoint,
} from "./featureRef.js";
import { categoryOf, featureTitle } from "./layerCatalog.js";
import { bestCategoryField, categoryBreakdown } from "./insights.js";

const titleOf = (layer, f) => featureTitle(f.properties, categoryOf(layer));

// Semua simpul geometri (untuk jarak antar geometri)
function vertices(g) {
  return [
    ...polygonsOf(g).flatMap((rings) => rings.flat()),
    ...linesOf(g).flat(),
    ...pointsOf(g),
  ];
}
// Ambil maksimal `max` simpul secara merata (penipisan untuk geometri sangat besar)
function thin(list, max) {
  if (list.length <= max) return { list, thinned: false };
  const step = list.length / max;
  return {
    list: Array.from({ length: max }, (_, i) => list[Math.floor(i * step)]),
    thinned: true,
  };
}

/* ---------- Jarak antar dua geometri ---------- */
// Tepat untuk titik/garis/poligon yang tidak beririsan: jarak minimum selalu
// terjadi dari sebuah simpul satu geometri ke ruas geometri lain.
export function distanceBetween(a, b) {
  if (a.type === "Point") {
    const r = distanceToGeometry(a.coordinates, b);
    return {
      meters: r.meters,
      from: a.coordinates,
      to: r.nearest ?? a.coordinates,
      approx: false,
    };
  }
  if (b.type === "Point") {
    const r = distanceToGeometry(b.coordinates, a);
    return {
      meters: r.meters,
      from: r.nearest ?? b.coordinates,
      to: b.coordinates,
      approx: false,
    };
  }
  if (geometriesIntersect(a, b)) {
    const p =
      vertices(a).find((v) => pointInGeometry(v, b)) ??
      vertices(b).find((v) => pointInGeometry(v, a)) ??
      vertices(a)[0];
    return { meters: 0, from: p, to: p, approx: false };
  }
  const va = thin(vertices(a), 400);
  const vb = thin(vertices(b), 400);
  let best = { meters: Infinity, from: null, to: null };
  va.list.forEach((v) => {
    const r = distanceToGeometry(v, b);
    if (r.meters < best.meters)
      best = { meters: r.meters, from: v, to: r.nearest };
  });
  vb.list.forEach((v) => {
    const r = distanceToGeometry(v, a);
    if (r.meters < best.meters)
      best = { meters: r.meters, from: r.nearest, to: v };
  });
  return { ...best, approx: va.thinned || vb.thinned };
}

/* ---------- Buffer ---------- */
// origin: { geometry, label }. Objek terhitung bila jaraknya ke origin <= radius
// (artinya: objek bersinggungan dengan zona buffer).
export function bufferQuery({ origin, radius, targets }) {
  const og = origin.geometry;
  const isPoint = og.type === "Point";
  const ob = bboxOfOrigin(og);
  const box = bboxExpand(ob, radius);
  let approx = false;
  const groups = targets
    .map(({ layer, features, total }) => {
      const items = [];
      features.forEach((f) => {
        if (f === origin.feature) return;
        if (!bboxIntersects(bboxOfFeature(f), box)) return;
        const d = isPoint
          ? distanceToGeometry(og.coordinates, f.geometry)
          : distanceBetween(og, f.geometry);
        if (d.approx) approx = true;
        if (d.meters <= radius)
          items.push({
            feature: f,
            distance: d.meters,
            title: titleOf(layer, f),
          });
      });
      items.sort((x, y) => x.distance - y.distance);
      const catField = bestCategoryField(
        items.map((i) => i.feature),
        categoryOf(layer),
      );
      return {
        layer,
        items,
        searched: features.length,
        total,
        breakdown:
          catField && items.length
            ? {
                field: catField,
                ...categoryBreakdown(
                  items.map((i) => i.feature),
                  catField,
                  5,
                ),
              }
            : null,
      };
    })
    .filter((g) => g.searched > 0);
  const ring = isPoint ? circleRing(og.coordinates, radius) : null;
  return {
    type: "buffer",
    radius,
    origin,
    groups,
    total: groups.reduce((s, g) => s + g.items.length, 0),
    zoneArea: ring ? ringArea(ring) : null,
    approx,
    graphics: {
      type: "FeatureCollection",
      features: [
        ...(ring
          ? [
              {
                type: "Feature",
                properties: { role: "zone" },
                geometry: { type: "Polygon", coordinates: [ring] },
              },
            ]
          : []),
        { type: "Feature", properties: { role: "origin" }, geometry: og },
        ...groups.flatMap((g) =>
          g.items.map((i) => ({
            type: "Feature",
            properties: { role: "hit", color: g.layer.color },
            geometry: i.feature.geometry,
          })),
        ),
      ],
    },
  };
}
// Tanpa Math.min(...array): spread ratusan ribu simpul memicu RangeError di V8
const bboxOfOrigin = (g) => bboxOf(g);

/* ---------- Terdekat ---------- */
export function nearestQuery({ origin, layer, features, k = 5 }) {
  const og = origin.geometry;
  const isPoint = og.type === "Point";
  const from = isPoint ? og.coordinates : null;
  // Urutkan kandidat menurut batas bawah jarak bbox, lalu hitung tepat sampai tidak mungkin lebih dekat
  const ob = bboxOfOrigin(og);
  const center = [(ob[0] + ob[2]) / 2, (ob[1] + ob[3]) / 2];
  const halfDiag = haversine([ob[0], ob[1]], [ob[2], ob[3]]) / 2;
  const cands = features
    .filter((f) => f !== origin.feature)
    .map((f) => ({
      f,
      lb: Math.max(
        0,
        distanceToBbox(from ?? center, bboxOfFeature(f)) -
          (from ? 0 : halfDiag),
      ),
    }))
    .sort((a, b) => a.lb - b.lb);
  const best = [];
  let approx = false;
  for (const c of cands) {
    if (best.length >= k && c.lb > best[best.length - 1].distance) break;
    const d = distanceBetween(og, c.f.geometry);
    if (d.approx) approx = true;
    best.push({
      feature: c.f,
      distance: d.meters,
      from: d.from,
      to: d.to,
      title: titleOf(layer, c.f),
    });
    best.sort((a, b) => a.distance - b.distance);
    if (best.length > k) best.length = k;
  }
  return {
    type: "nearest",
    origin,
    layer,
    items: best,
    searched: features.length,
    approx,
    graphics: {
      type: "FeatureCollection",
      features: [
        { type: "Feature", properties: { role: "origin" }, geometry: og },
        ...best.flatMap((b, i) => [
          {
            type: "Feature",
            properties: { role: "hit", rank: i + 1, color: layer.color },
            geometry: b.feature.geometry,
          },
          {
            type: "Feature",
            properties: { role: "link", rank: i + 1, label: b.distance },
            geometry: { type: "LineString", coordinates: [b.from, b.to] },
          },
        ]),
      ],
    },
  };
}

/* ---------- Profil wilayah ---------- */
// region: fitur poligon. others: [{ layer, features }]. joins: layer agregat dengan kolom nama wilayah yang sama.
export function regionProfile({ region, regionLayer, others }) {
  const g = region.geometry;
  const rb = bboxOfFeature(region);
  const title = titleOf(regionLayer, region);
  const groups = others
    .filter((o) => o.layer.id !== regionLayer.id)
    .map(({ layer, features }) => {
      const kind = layer.geometry;
      const inside = [];
      let length = 0;
      features.forEach((f) => {
        if (!bboxIntersects(bboxOfFeature(f), rb)) return;
        const k = infoOf(f).kind;
        if (k === "line") {
          if (!geometriesIntersect(f.geometry, g)) return;
          const len = lengthInside(f.geometry, g);
          if (len <= 0) return;
          length += len;
          inside.push(f);
        } else {
          const rp = repPoint(f);
          if (rp && pointInGeometry(rp, g)) inside.push(f);
        }
      });
      const catField = bestCategoryField(inside, categoryOf(layer));
      return {
        layer,
        kind,
        count: inside.length,
        length,
        features: inside,
        breakdown:
          catField && inside.length
            ? { field: catField, ...categoryBreakdown(inside, catField, 5) }
            : null,
      };
    })
    .filter((x) => x.count > 0);
  return {
    type: "region",
    title,
    area: areaOfFeature(region),
    perimeter: perimeterOfFeature(region),
    rep: repPoint(region),
    groups,
  };
}

/* ---------- Hitung per wilayah ---------- */
export function countByRegion({ regionLayer, regions, targetLayer, targets }) {
  const rows = regions.map((r, index) => ({
    index,
    feature: r,
    title: titleOf(regionLayer, r),
    count: 0,
    length: 0,
    area: areaOfFeature(r),
  }));
  const isLine = targetLayer.geometry === "line";
  targets.forEach((t) => {
    const tb = bboxOfFeature(t);
    if (isLine) {
      rows.forEach((row) => {
        if (!bboxIntersects(tb, bboxOfFeature(row.feature))) return;
        if (!geometriesIntersect(t.geometry, row.feature.geometry)) return;
        const len = lengthInside(t.geometry, row.feature.geometry);
        if (len > 0) {
          row.count += 1;
          row.length += len;
        }
      });
      return;
    }
    const rp = repPoint(t);
    if (!rp) return;
    const hit = rows.find((row) => {
      const b = bboxOfFeature(row.feature);
      return (
        rp[0] >= b[0] &&
        rp[0] <= b[2] &&
        rp[1] >= b[1] &&
        rp[1] <= b[3] &&
        pointInGeometry(rp, row.feature.geometry)
      );
    });
    if (hit) hit.count += 1;
  });
  rows.forEach((r) => {
    r.density = r.area > 0 ? r.count / (r.area / 1e6) : 0;
  });
  const assigned = isLine ? null : rows.reduce((s, r) => s + r.count, 0);
  return {
    type: "count",
    regionLayer,
    targetLayer,
    rows: rows.sort(
      (a, b) => b.count - a.count || a.title.localeCompare(b.title),
    ),
    totalTargets: targets.length,
    assigned,
    outside: isLine ? null : targets.length - assigned,
  };
}

/* ---------- Tumpang-tindih dua layer ---------- */
export function overlapQuery({
  layerA,
  featuresA,
  layerB,
  featuresB,
  maxPairs = 400,
}) {
  const pairs = [];
  let checked = 0;
  for (const a of featuresA) {
    const ba = bboxOfFeature(a);
    for (const b of featuresB) {
      if (a === b || !bboxIntersects(ba, bboxOfFeature(b))) continue;
      checked++;
      if (!geometriesIntersect(a.geometry, b.geometry)) continue;
      const ka = infoOf(a).kind,
        kb = infoOf(b).kind;
      let measure = null,
        unit = null,
        approx = false,
        cellM = 0,
        pairGrid = 0;
      if (ka === "polygon" && kb === "polygon") {
        const o = overlapArea(a.geometry, b.geometry);
        measure = o.m2;
        unit = "m2";
        approx = true;
        cellM = o.cellM;
        pairGrid = o.grid;
      } else if (ka === "line" && kb === "polygon") {
        measure = lengthInside(a.geometry, b.geometry);
        unit = "m";
      } else if (kb === "line" && ka === "polygon") {
        measure = lengthInside(b.geometry, a.geometry);
        unit = "m";
      }
      pairs.push({
        a,
        b,
        titleA: titleOf(layerA, a),
        titleB: titleOf(layerB, b),
        measure,
        unit,
        approx,
        cellM,
        grid: pairGrid,
      });
      if (pairs.length >= maxPairs) break;
    }
    if (pairs.length >= maxPairs) break;
  }
  pairs.sort((x, y) => (y.measure ?? 0) - (x.measure ?? 0));
  return {
    type: "overlap",
    layerA,
    layerB,
    pairs,
    checked,
    truncated: pairs.length >= maxPairs,
    graphics: {
      type: "FeatureCollection",
      features: pairs.flatMap((p) => [
        {
          type: "Feature",
          properties: { role: "hit", color: layerA.color },
          geometry: p.a.geometry,
        },
        {
          type: "Feature",
          properties: { role: "hit2", color: layerB.color },
          geometry: p.b.geometry,
        },
      ]),
    },
  };
}

/* ---------- Ekspor ---------- */
export function toCsv(rows, columns) {
  const esc = (v) => {
    const s = v == null ? "" : String(v);
    return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [
    columns.map((c) => esc(c.label)).join(","),
    ...rows.map((r) => columns.map((c) => esc(c.get(r))).join(",")),
  ].join("\n");
}
export function download(name, text, type = "text/csv;charset=utf-8") {
  const blob = new Blob([type.startsWith("text/csv") ? "﻿" + text : text], {
    type,
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
export const slug = (s) =>
  String(s)
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\w]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60) || "data";
