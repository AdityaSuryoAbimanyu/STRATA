// Menambahkan BASE_URL ke path mutlak seperti "/data/..." (aman di dev dan di GitHub Pages)
const withBase = (p) =>
  typeof p === "string" && p.startsWith("/")
    ? import.meta.env.BASE_URL + p.slice(1)
    : p;

const MANIFEST_URL = withBase("/data/manifest.json");

export const GEOMETRY_LABEL = {
  polygon: "Poligon",
  line: "Garis",
  point: "Titik",
  unknown: "Lainnya",
};
export const GEOMETRY_ORDER = ["polygon", "line", "point", "unknown"];

export function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1).replace(".", ",")} MB`;
}

export async function fetchCatalog(signal) {
  const response = await fetch(MANIFEST_URL, { signal, cache: "no-store" });
  if (!response.ok) throw new Error(`manifest.json: HTTP ${response.status}`);
  try {
    const json = await response.json();
    return json.layers ?? [];
  } catch {
    // Saat file tidak ada, Vite mengembalikan index.html, bukan 404
    throw new Error("manifest.json belum dibuat atau isinya tidak valid.");
  }
}

/* ---- Worker: satu instance dipakai bersama, permintaan dicocokkan lewat nomor urut ---- */
let worker = null;
let sequence = 0;
const pending = new Map();

function failAll(message) {
  pending.forEach((job) => job.reject(new Error(message)));
  pending.clear();
  worker = null;
}

function getWorker() {
  if (worker) return worker;
  worker = new Worker(new URL("./shapefile.worker.js", import.meta.url), {
    type: "module",
  });
  worker.onmessage = ({ data }) => {
    const job = pending.get(data.seq);
    if (!job) return;
    pending.delete(data.seq);
    if (data.ok) job.resolve({ geojson: data.geojson, ...data.meta });
    else job.reject(new Error(data.error));
  };
  worker.onerror = (event) =>
    failAll(event.message || "Pembaca data gagal dijalankan.");
  return worker;
}

function run(entry) {
  return new Promise((resolve, reject) => {
    const seq = ++sequence;
    pending.set(seq, { resolve, reject });
    getWorker().postMessage({
      seq,
      kind: entry.kind,
      url: entry.kind === "geojson" ? withBase(entry.url) : withBase(entry.shp),
      dbf: entry.dbf ? withBase(entry.dbf) : null,
      wkt: entry.wkt ?? null,
      encoding: entry.encoding ?? null,
      bbox: entry.bbox ?? null,
    });
  });
}

/* ---- Cache: setiap layer hanya diunduh dan di-parsing sekali ---- */
const cache = new Map();

export function loadLayer(entry) {
  if (!cache.has(entry.id)) {
    const promise = run(entry);
    cache.set(entry.id, promise);
    promise.catch(() => cache.delete(entry.id)); // izinkan percobaan ulang
  }
  return cache.get(entry.id);
}
