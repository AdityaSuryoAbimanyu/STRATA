/* Mencari wilayah administrasi (desa, kecamatan, kabupaten) yang memuat sebuah titik,
   memakai layer administrasi yang SUDAH dimuat. Tidak memuat data baru. */
import { pointInGeometry } from "./geo.js";
import { bboxOfFeature } from "./featureRef.js";
import { adminLevel, featureTitle } from "./layerCatalog.js";

export function adminLayersOf(spatial) {
  return (spatial?.layers ?? [])
    .map((layer) => ({ layer, level: adminLevel(layer) }))
    .filter((x) => x.level)
    .sort((a, b) => b.level.level - a.level.level);
}

// -> [{ level: "Desa/kelurahan", name, layerId, index }] dari paling rinci ke paling umum
export function locatePoint(spatial, pt) {
  if (!pt) return [];
  const out = [];
  adminLayersOf(spatial).forEach(({ layer, level }) => {
    const st = spatial.states[layer.id];
    if (st?.status !== "ready") return;
    const feats = st.data.geojson.features;
    for (let i = 0; i < feats.length; i++) {
      const b = bboxOfFeature(feats[i]);
      if (!b || pt[0] < b[0] || pt[0] > b[2] || pt[1] < b[1] || pt[1] > b[3])
        continue;
      if (pointInGeometry(pt, feats[i].geometry)) {
        out.push({
          level: level.label,
          name: featureTitle(feats[i].properties, "admin"),
          layerId: layer.id,
          index: i,
        });
        break;
      }
    }
  });
  return out;
}

export const ADMIN_PRELOAD = (spatial) =>
  adminLayersOf(spatial)
    .filter(({ level }) => level.level <= 2) // kecamatan & kabupaten (kecil); desa 10 MB tidak dimuat otomatis
    .map(({ layer }) => layer.id);
