// Memindai public/data dan menulis public/data/manifest.json.
// Browser tidak bisa membaca isi folder, jadi daftar shapefile (dan GeoJSON tambahan) dibuat di sini.
// Jalankan manual: node scripts/data-manifest.js   (atau otomatis lewat plugin Vite saat dev/build)

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Data inti aplikasi, ditangani langsung oleh App.jsx, jadi tidak masuk daftar layer tambahan
const CORE_FILES = new Set([
  "wells.geojson",
  "block.geojson",
  "sites.geojson",
  "manifest.json",
]);

// Kode tipe shape pada header .shp -> kategori geometri
const SHAPE_TYPES = {
  0: "unknown",
  1: "point",
  8: "point",
  11: "point",
  18: "point",
  21: "point",
  28: "point",
  3: "line",
  13: "line",
  23: "line",
  5: "polygon",
  15: "polygon",
  25: "polygon",
  31: "polygon",
};

function walk(dir) {
  const files = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...walk(full));
    else files.push(full);
  }
  return files;
}

const prettify = (name) =>
  name.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
const slug = (text) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

function readShpHeader(file) {
  const fd = fs.openSync(file, "r");
  try {
    const buf = Buffer.alloc(100);
    const read = fs.readSync(fd, buf, 0, 100, 0);
    if (read < 100 || buf.readInt32BE(0) !== 9994) return null;
    return {
      shapeType: buf.readInt32LE(32),
      bbox: [36, 44, 52, 60].map((offset) => buf.readDoubleLE(offset)), // xmin, ymin, xmax, ymax
    };
  } finally {
    fs.closeSync(fd);
  }
}

function encodingFromCpg(text) {
  const t = text.trim().toLowerCase();
  if (!t) return "windows-1252";
  if (t.includes("utf")) return "utf-8";
  const match = t.match(/(\d{3,5})/);
  if (match) return match[1] === "65001" ? "utf-8" : `windows-${match[1]}`;
  return t;
}

function readDescription(file) {
  try {
    const xml = fs.readFileSync(file, "utf8");
    const match = xml.match(/<idAbs>([\s\S]*?)<\/idAbs>/);
    if (!match) return "";
    const text = match[1]
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&amp;/g, "&")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    // Buang teks bawaan ArcGIS yang tidak bermakna
    if (!text || /^REQUIRED|^Shapefile\b/i.test(text)) return "";
    return text.length > 280 ? `${text.slice(0, 277)}...` : text;
  } catch {
    return "";
  }
}

export function buildManifest(publicDir) {
  const dataDir = path.join(publicDir, "data");
  if (!fs.existsSync(dataDir)) return { version: 1, layers: [] };

  const files = walk(dataDir);
  const lookup = new Map(files.map((f) => [f.toLowerCase(), f]));
  const toUrl = (full) =>
    `/${path.relative(publicDir, full).split(path.sep).map(encodeURIComponent).join("/")}`;
  const sibling = (stem, ext) => lookup.get(`${stem}${ext}`.toLowerCase());
  const layers = [];

  for (const file of files) {
    const ext = path.extname(file).toLowerCase();
    const relDir = path
      .relative(dataDir, path.dirname(file))
      .split(path.sep)
      .join("/");
    const base = path.basename(file);

    if (ext === ".shp") {
      const stem = file.slice(0, -4);
      const name = path.basename(stem);
      const header = readShpHeader(file);
      if (!header) continue; // bukan shapefile yang valid
      const dbf = sibling(stem, ".dbf");
      const prj = sibling(stem, ".prj");
      const cpg = sibling(stem, ".cpg");
      const xml = sibling(stem, ".shp.xml");
      layers.push({
        id: slug(path.posix.join(relDir, name)),
        kind: "shapefile",
        name,
        label: prettify(name),
        dir: relDir,
        shp: toUrl(file),
        dbf: dbf ? toUrl(dbf) : null,
        wkt: prj ? fs.readFileSync(prj, "utf8").trim() : null,
        encoding: cpg
          ? encodingFromCpg(fs.readFileSync(cpg, "utf8"))
          : "windows-1252",
        geometry: SHAPE_TYPES[header.shapeType] ?? "unknown",
        shapeType: header.shapeType,
        bbox: header.bbox,
        size: fs.statSync(file).size + (dbf ? fs.statSync(dbf).size : 0),
        description: xml ? readDescription(xml) : "",
        missing: [!dbf && "dbf", !prj && "prj"].filter(Boolean),
      });
    } else if (
      (ext === ".geojson" || ext === ".json") &&
      !(relDir === "" && CORE_FILES.has(base.toLowerCase()))
    ) {
      const stat = fs.statSync(file);
      let geometry = "unknown";
      if (stat.size < 30 * 1024 * 1024) {
        try {
          const json = JSON.parse(fs.readFileSync(file, "utf8"));
          if (!json.type) continue; // bukan GeoJSON
          const type =
            (json.features?.[0]?.geometry ?? json.geometry ?? json)?.type ?? "";
          geometry = /Polygon/.test(type)
            ? "polygon"
            : /Line/.test(type)
              ? "line"
              : /Point/.test(type)
                ? "point"
                : "unknown";
        } catch {
          continue;
        }
      }
      const name = base.replace(/\.[^.]+$/, "");
      layers.push({
        id: slug(path.posix.join(relDir, name)),
        kind: "geojson",
        name,
        label: prettify(name),
        dir: relDir,
        url: toUrl(file),
        geometry,
        size: stat.size,
        description: "",
        missing: [],
      });
    }
  }

  layers.sort(
    (a, b) =>
      a.dir.localeCompare(b.dir, "id") ||
      a.label.localeCompare(b.label, "id", { numeric: true }),
  );
  return { version: 1, layers };
}

// Mengembalikan true bila isi manifest berubah
export function writeManifest(publicDir) {
  const dataDir = path.join(publicDir, "data");
  if (!fs.existsSync(dataDir)) return false;
  const json = JSON.stringify(buildManifest(publicDir), null, 2);
  const out = path.join(dataDir, "manifest.json");
  if (fs.existsSync(out) && fs.readFileSync(out, "utf8") === json) return false;
  fs.writeFileSync(out, json);
  return true;
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const publicDir = path.resolve(process.cwd(), "public");
  const changed = writeManifest(publicDir);
  const { layers } = buildManifest(publicDir);
  console.log(
    `manifest.json ${changed ? "diperbarui" : "sudah mutakhir"}: ${layers.length} layer`,
  );
  layers.forEach((l) =>
    console.log(
      `  ${l.geometry.padEnd(8)} ${l.dir ? `${l.dir}/` : ""}${l.name}${l.missing.length ? `  (tanpa ${l.missing.join(", ")})` : ""}`,
    ),
  );
}
