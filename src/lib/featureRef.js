/* ==========================================================================
   Referensi fitur yang stabil + cache geometri.
   - Fitur dirujuk sebagai { layerId, index } dengan index = posisi pada array
     features hasil worker (stabil selama layer tidak dimuat ulang).
   - Bbox, titik representatif, luas, dan panjang dihitung sekali per fitur.
   ========================================================================== */
import {
  areaOf,
  bboxOf,
  kindOf,
  lengthOf,
  perimeterOf,
  representativePoint,
} from "./geo.js";

const indexCache = new WeakMap(); // features array -> Map(feature -> index)
export function indexOfFeature(features, feature) {
  let map = indexCache.get(features);
  if (!map) {
    map = new Map(features.map((f, i) => [f, i]));
    indexCache.set(features, map);
  }
  return map.get(feature) ?? -1;
}

const infoCache = new WeakMap();
export function infoOf(feature) {
  let info = infoCache.get(feature);
  if (!info) {
    const g = feature.geometry;
    info = {
      kind: kindOf(g),
      bbox: bboxOf(g),
      _rep: undefined,
      _area: undefined,
      _len: undefined,
      _per: undefined,
    };
    infoCache.set(feature, info);
  }
  return info;
}
export const bboxOfFeature = (f) => infoOf(f).bbox;
export function repPoint(f) {
  const i = infoOf(f);
  if (i._rep === undefined) i._rep = representativePoint(f.geometry);
  return i._rep;
}
export function areaOfFeature(f) {
  const i = infoOf(f);
  if (i._area === undefined)
    i._area = i.kind === "polygon" ? areaOf(f.geometry) : 0;
  return i._area;
}
export function perimeterOfFeature(f) {
  const i = infoOf(f);
  if (i._per === undefined)
    i._per = i.kind === "polygon" ? perimeterOf(f.geometry) : 0;
  return i._per;
}
export function lengthOfFeature(f) {
  const i = infoOf(f);
  if (i._len === undefined)
    i._len = i.kind === "line" ? lengthOf(f.geometry) : 0;
  return i._len;
}

// Ambil fitur dari state spatial; null bila layer belum siap
export function getFeature(spatial, ref) {
  if (!ref) return null;
  const st = spatial?.states?.[ref.layerId];
  if (st?.status !== "ready") return null;
  return st.data.geojson.features[ref.index] ?? null;
}
export const sameRef = (a, b) =>
  Boolean(a && b) && a.layerId === b.layerId && a.index === b.index;
