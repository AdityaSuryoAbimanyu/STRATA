// Mengunduh, mem-parsing, dan mereproyeksi shapefile/GeoJSON ke WGS84 di thread terpisah,
// sehingga peta tetap lancar walau berkas besar.
import * as shapefile from "shapefile";
import proj4 from "proj4";
import { cleanGeometry } from "./geo.js";

// CRS cadangan bila .prj tidak ada/tidak terbaca dan koordinat jelas bukan derajat.
// Sama dengan CRS raster penggunaan lahan (UTM 51 selatan, mencakup Pulau Rote).
const FALLBACK_UTM = "+proj=utm +zone=51 +south +datum=WGS84 +units=m +no_defs";

const looksGeographic = (bbox) =>
  Array.isArray(bbox) &&
  bbox.every(Number.isFinite) &&
  bbox[0] >= -180 &&
  bbox[2] <= 180 &&
  bbox[1] >= -90 &&
  bbox[3] <= 90;

async function fetchBuffer(url) {
  const response = await fetch(url);
  if (!response.ok)
    throw new Error(
      `${decodeURIComponent(url.split("/").pop())}: HTTP ${response.status}`,
    );
  return response.arrayBuffer();
}

function makeTransform({ wkt, bbox }) {
  if (wkt && /^\s*GEOGCS/i.test(wkt)) return { fn: null, assumed: false };
  if (wkt) {
    try {
      const converter = proj4(wkt, "EPSG:4326");
      return { fn: (p) => converter.forward(p), assumed: false };
    } catch {
      // WKT tidak dikenali, lanjut ke tebakan
    }
  }
  if (looksGeographic(bbox)) return { fn: null, assumed: !wkt };
  const converter = proj4(FALLBACK_UTM, "EPSG:4326");
  return { fn: (p) => converter.forward(p), assumed: true };
}

function projectCoords(coords, fn) {
  if (typeof coords[0] === "number") {
    const [x, y] = fn([coords[0], coords[1]]);
    return [x, y];
  }
  return coords.map((c) => projectCoords(c, fn));
}

function projectGeometry(geometry, fn) {
  if (!geometry) return geometry;
  if (geometry.type === "GeometryCollection") {
    return {
      ...geometry,
      geometries: geometry.geometries.map((g) => projectGeometry(g, fn)),
    };
  }
  return { ...geometry, coordinates: projectCoords(geometry.coordinates, fn) };
}

function scan(features) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const visit = (coords) => {
    if (typeof coords[0] === "number") {
      if (coords[0] < minX) minX = coords[0];
      if (coords[0] > maxX) maxX = coords[0];
      if (coords[1] < minY) minY = coords[1];
      if (coords[1] > maxY) maxY = coords[1];
      return;
    }
    for (const c of coords) visit(c);
  };
  const visitGeometry = (g) => {
    if (!g) return;
    if (g.type === "GeometryCollection") g.geometries.forEach(visitGeometry);
    else visit(g.coordinates);
  };
  features.forEach((f) => visitGeometry(f.geometry));
  return { minX, minY, maxX, maxY };
}

function toFeatureCollection(json) {
  if (json.type === "FeatureCollection") return json;
  if (json.type === "Feature")
    return { type: "FeatureCollection", features: [json] };
  return {
    type: "FeatureCollection",
    features: [{ type: "Feature", properties: {}, geometry: json }],
  };
}

async function loadJob(job) {
  let collection;
  let transform = { fn: null, assumed: false };

  if (job.kind === "geojson") {
    const response = await fetch(job.url);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    collection = toFeatureCollection(await response.json());
  } else {
    const [shpBuffer, dbfBuffer] = await Promise.all([
      fetchBuffer(job.url),
      job.dbf ? fetchBuffer(job.dbf) : Promise.resolve(null),
    ]);
    collection = await shapefile.read(shpBuffer, dbfBuffer, {
      encoding: job.encoding || undefined,
    });
    transform = makeTransform(job);
  }

  const raw = collection.features ?? [];
  const nullGeometry = raw.filter((f) => !f?.geometry).length;
  let features = raw.filter((f) => f?.geometry);
  if (transform.fn)
    features.forEach((f) => {
      f.geometry = projectGeometry(f.geometry, transform.fn);
    });
  // Validasi per objek: koordinat rusak dibuang, objek yang tidak tersisa geometrinya dilewati.
  // Satu objek rusak tidak lagi membuat seluruh layer gagal.
  let invalid = 0;
  features = features.filter((f) => {
    const clean = cleanGeometry(f.geometry);
    if (!clean) {
      invalid++;
      return false;
    }
    f.geometry = clean;
    if (!f.properties || typeof f.properties !== "object") f.properties = {};
    return true;
  });
  if (!features.length && invalid > 0)
    throw new Error(
      "Semua koordinat di luar rentang geografis. Periksa berkas .prj (CRS) layer ini.",
    );

  const { minX, minY, maxX, maxY } = scan(features);
  const valid =
    features.length > 0 &&
    minX >= -180 &&
    maxX <= 180 &&
    minY >= -90 &&
    maxY <= 90;
  if (features.length > 0 && !valid) {
    throw new Error(
      "Koordinat di luar rentang geografis. Periksa berkas .prj (CRS) layer ini.",
    );
  }

  return {
    geojson: { type: "FeatureCollection", features },
    meta: {
      count: features.length,
      bounds: features.length
        ? [
            [minY, minX],
            [maxY, maxX],
          ]
        : null,
      fields: Object.keys(features[0]?.properties ?? {}),
      assumedCrs: transform.assumed,
      issues: { nullGeometry, invalid, total: raw.length },
    },
  };
}

self.onmessage = async ({ data }) => {
  try {
    const result = await loadJob(data);
    self.postMessage({ seq: data.seq, ok: true, ...result });
  } catch (error) {
    self.postMessage({
      seq: data.seq,
      ok: false,
      error: error?.message ?? String(error),
    });
  }
};
