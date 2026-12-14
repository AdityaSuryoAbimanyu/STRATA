/* ==========================================================================
   Katalog layer: kategori tematik, label kolom yang mudah dibaca, kolom teknis
   yang disembunyikan, judul objek, CRS, dan metadata. Semua tebakan di sini
   berdasar NAMA layer/kolom (heuristik), jadi selalu ada jalur aman bila
   sebuah layer atau kolom tidak dikenali.
   ========================================================================== */
import { LAYER_META } from "../config/layerMeta.js";

/* ---------- Kategori ---------- */
// Ikon: path SVG 16x16 bergaya garis (stroke currentColor)
export const CATEGORIES = [
  {
    key: "oilgas",
    label: "Migas",
    hint: "Blok kerja, site, dan sumur",
    icon: "M8 1.5v4M5 14.5h6M6.5 14.5 8 5.5l1.5 9M4 8.5h8",
  },
  {
    key: "admin",
    label: "Administrasi",
    hint: "Kabupaten, kecamatan, desa, pulau",
    icon: "M2.5 3.5 6 2l4 1.5L13.5 2v10.5L10 14l-4-1.5L2.5 14zM6 2v10.5M10 3.5V14",
  },
  {
    key: "reference",
    label: "Referensi",
    hint: "Batas wilayah studi",
    icon: "M2.5 2.5h11v11h-11zM2.5 6h11M6 2.5v11",
  },
  {
    key: "education",
    label: "Pendidikan",
    hint: "Sekolah, guru, murid per kecamatan",
    icon: "M1.5 6 8 3l6.5 3L8 9zM4 7.3v3.4c1.2 1 2.6 1.5 4 1.5s2.8-.5 4-1.5V7.3",
  },
  {
    key: "social",
    label: "Sosial dan kesehatan",
    hint: "Kependudukan, fasilitas kesehatan agregat, permukiman",
    icon: "M5.5 6.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM1.5 13.5c0-2.2 1.8-4 4-4s4 1.8 4 4M11 7.5a1.6 1.6 0 1 0 0-3.2M11.5 9.6c1.7.3 3 1.8 3 3.9",
  },
  {
    key: "language",
    label: "Bahasa",
    hint: "Sebaran bahasa daerah",
    icon: "M2.5 3.5h7v5h-4l-3 2.5zM9.5 6h4v5h-1.5v2l-2.5-2H7.5V8.5",
  },
  {
    key: "fishing",
    label: "Perikanan",
    hint: "Rute dan jangkauan nelayan, keramba",
    icon: "M1.5 8c2-3 6-4 9-1.5L14.5 4v8l-4-2.5C7.5 12 3.5 11 1.5 8zM5 7.5h.01",
  },
  {
    key: "infrastructure",
    label: "Infrastruktur",
    hint: "Pelabuhan, bandara, fasilitas kesehatan, jalur pelayaran",
    icon: "M2 14V6l6-4 6 4v8M6 14V9h4v5",
  },
  {
    key: "environment",
    label: "Lingkungan",
    hint: "Kawasan lindung, gosong, karang, tutupan lahan",
    icon: "M8 14.5V8M8 8c0-3 2-5.5 5.5-6C13.5 5.5 11 8 8 8zM8 10.5C8 8 6.3 6 3 5.5 3 8.5 5 10.5 8 10.5z",
  },
  {
    key: "other",
    label: "Lainnya",
    hint: "Layer yang belum dikenali",
    icon: "M3 3h4v4H3zM9 3h4v4H9zM3 9h4v4H3zM9 9h4v4H9z",
  },
];
export const CATEGORY = Object.fromEntries(CATEGORIES.map((c) => [c.key, c]));

const RULES = [
  [/pendidikan|sekolah|school/i, "education"],
  [/bahasa|language/i, "language"],
  [/nelayan|keramba|ikan|fish/i, "fishing"],
  [
    /bandara|pelabuhan|puskesmas|rumah[-_ ]?sakit|pelayaran|jalan|road/i,
    "infrastructure",
  ],
  [/dilindungi|konservasi|karang|pasir|hutan|mangrove/i, "environment"],
  [/sosial|kesehatan|permukiman|penduduk/i, "social"],
  [/wilayah[-_ ]?studi|studi/i, "reference"],
  [/kabupaten|kecamatan|desa|kelurahan|pulau|provinsi|admin/i, "admin"],
  [/migas|sumur|well|blok|seismik|survey/i, "oilgas"],
];
export function categoryOf(layer) {
  if (layer.category && CATEGORY[layer.category]) return layer.category;
  const text = `${layer.id} ${layer.label ?? ""}`;
  return RULES.find(([re]) => re.test(text))?.[1] ?? "other";
}

/* ---------- Kolom ---------- */
const HIDDEN =
  /^(fid|objectid|object_id|ogc_fid|gid|id|globalid|shape_?(leng|length|area|len)|fcode|lcode|srs_id|metadata|uupp|kd[a-z]*|kode_?(prov|kab|kec|desa)|luas_?shape)$/i;
export const isHiddenField = (name) => HIDDEN.test(name);

const LABELS = {
  WADMPR: "Provinsi",
  WADMKK: "Kabupaten",
  WADMKC: "Kecamatan",
  WADMKD: "Desa/kelurahan",
  TIPADM: "Tipe wilayah",
  LUASWH: "Luas wilayah (ha)",
  NAMOBJ: "Nama",
  NAMA: "Nama",
  NAME: "Nama",
  NAMA_RUTE: "Nama rute",
  REMARK: "Keterangan",
  KETERANGAN: "Keterangan",
  KET: "Keterangan",
  JENIS: "Jenis",
  FUNGSI: "Fungsi kawasan",
  KELAS: "Kelas",
  STATUS: "Status",
  BAHASA: "Bahasa",
  ARMADA: "Armada",
  TARGET: "Target tangkapan",
  KOMODITAS: "Komoditas",
  LOKASI: "Lokasi",
  KECAMATAN: "Kecamatan",
  KODE: "Kode",
  SK: "Dasar hukum (SK)",
  RAWAT_INAP: "Rawat inap",
  JARAK_NMI: "Jarak dari pantai",
  PT: "Perguruan tinggi",
  SD: "Sekolah SD/sederajat",
  SLTP: "Sekolah SLTP/sederajat",
  SLTA: "Sekolah SLTA/sederajat",
  SDN: "SD negeri",
  SD_SWASTA: "SD swasta",
  MI: "Madrasah ibtidaiyah",
  SMP_NEGERI: "SMP negeri",
  SMP_SWASTA: "SMP swasta",
  MTS: "Madrasah tsanawiyah",
  SMAN: "SMA negeri",
  SMA_SWASTA: "SMA swasta",
  MA: "Madrasah aliyah",
  SMK_NEGERI: "SMK negeri",
  SMK_SWASTA: "SMK swasta",
  GURU_SD: "Guru SD/sederajat",
  GURU_SLTP: "Guru SLTP/sederajat",
  GURU_SLTA: "Guru SLTA/sederajat",
  MURID_SD: "Murid SD/sederajat",
  MURID_SLTP: "Murid SLTP/sederajat",
  MURID_SLTA: "Murid SLTA/sederajat",
  RGM_SD: "Murid per guru SD",
  RGM_SLTP: "Murid per guru SLTP",
  RGM_SLTA: "Murid per guru SLTA",
  R_SMA: "Murid per guru SMA",
  R_SMK: "Murid per guru SMK",
  JML_PDDK: "Jumlah penduduk",
  JML_KK: "Jumlah KK",
  PDDK_MISK: "Penduduk miskin (%)",
  MATA_PENC: "Mata pencaharian utama",
  AKSES_AIR: "Akses air bersih (%)",
  PUSKESMAS: "Puskesmas",
  PUSTU: "Puskesmas pembantu",
  POSYANDU: "Posyandu",
  DOKTER: "Dokter",
  BIDAN: "Bidan",
  PERAWAT: "Perawat",
};
const WORDS = {
  JML: "jumlah",
  PDDK: "penduduk",
  MISK: "miskin",
  KEC: "kecamatan",
  KAB: "kabupaten",
  PROV: "provinsi",
  LS: "luas",
  PJG: "panjang",
  THN: "tahun",
  TGL: "tanggal",
  KET: "keterangan",
  NM: "nama",
};
export function fieldLabel(name) {
  if (LABELS[name]) return LABELS[name];
  const up = String(name).toUpperCase();
  if (LABELS[up]) return LABELS[up];
  const words = String(name)
    .split(/[_\s]+/)
    .filter(Boolean)
    .map((w) => WORDS[w.toUpperCase()] ?? w.toLowerCase());
  const s = words.join(" ");
  return s ? s[0].toUpperCase() + s.slice(1) : name;
}
const UNITS = { JARAK_NMI: "mil laut", LUASWH: "ha" };
export function unitOf(name) {
  if (UNITS[name]) return UNITS[name];
  if (/_HA$|^LUAS.*HA/i.test(name)) return "ha";
  if (/(%|_PCT|PERSEN)$/i.test(name) || /\(%\)/.test(LABELS[name] ?? ""))
    return "%";
  return "";
}

// Kolom judul, berurutan menurut prioritas; kategori bahasa mengutamakan BAHASA
const TITLE_ORDER = [
  "NAMOBJ",
  "NAMA",
  "NAMA_RUTE",
  "NAME",
  "NM_OBJ",
  "BAHASA",
  "WADMKD",
  "WADMKC",
  "WADMKK",
  "LOKASI",
  "PULAU",
  "KETERANGAN",
  "REMARK",
  "KET",
];
const TITLE_RE =
  /^(nama|namobj|name|nm_?\w*|remark|ket(erangan)?|objek|label|desa|kec\w*|lokasi)$/i;
export function titleField(properties, category) {
  const keys = Object.keys(properties ?? {});
  const has = (k) => {
    const real = keys.find((x) => x.toUpperCase() === k);
    return real && properties[real] != null && String(properties[real]).trim()
      ? real
      : null;
  };
  if (category === "language" && has("BAHASA")) return has("BAHASA");
  for (const k of TITLE_ORDER) {
    const real = has(k);
    if (real) return real;
  }
  return (
    keys.find(
      (k) =>
        TITLE_RE.test(k) &&
        properties[k] != null &&
        String(properties[k]).trim(),
    ) ?? null
  );
}
export function featureTitle(
  properties,
  category,
  fallback = "Objek tanpa nama",
) {
  const k = titleField(properties, category);
  return k ? String(properties[k]).trim() : fallback;
}

// Kolom "jenis" untuk baris kategori di popup
const SUBTYPE = [
  "JENIS",
  "FUNGSI",
  "KELAS",
  "TIPADM",
  "ARMADA",
  "KOMODITAS",
  "STATUS",
  "REMARK",
  "KETERANGAN",
  "MATA_PENC",
];
export function subtypeField(properties) {
  const keys = Object.keys(properties ?? {});
  for (const k of SUBTYPE) {
    const real = keys.find((x) => x.toUpperCase() === k);
    if (real && properties[real] != null && String(properties[real]).trim())
      return real;
  }
  return null;
}
const ADMIN_FIELDS = ["WADMKD", "WADMKC", "WADMKK", "WADMPR", "KECAMATAN"];
export function adminFromProperties(properties) {
  const out = {};
  Object.keys(properties ?? {}).forEach((k) => {
    const up = k.toUpperCase();
    if (
      ADMIN_FIELDS.includes(up) &&
      properties[k] != null &&
      String(properties[k]).trim()
    )
      out[up === "KECAMATAN" ? "WADMKC" : up] = String(properties[k]).trim();
  });
  return out;
}

// Atribut kunci untuk popup ringkas: tanpa kolom teknis, judul, jenis, dan administrasi
const KEY_FIRST = {
  education: [
    "SD",
    "SLTP",
    "SLTA",
    "MURID_SD",
    "MURID_SLTP",
    "MURID_SLTA",
    "PT",
  ],
  social: [
    "JML_PDDK",
    "JML_KK",
    "PDDK_MISK",
    "PUSKESMAS",
    "POSYANDU",
    "DOKTER",
  ],
  fishing: ["TARGET", "KOMODITAS", "JARAK_NMI"],
  infrastructure: ["KODE", "KELAS", "RAWAT_INAP"],
};
export function keyAttributes(properties, category, limit = 5) {
  const title = titleField(properties, category);
  const sub = subtypeField(properties);
  const skip = new Set([title, sub]);
  const entries = Object.entries(properties ?? {}).filter(
    ([k, v]) =>
      !skip.has(k) &&
      !isHiddenField(k) &&
      !ADMIN_FIELDS.includes(k.toUpperCase()) &&
      v != null &&
      String(v).trim() !== "",
  );
  const first = KEY_FIRST[category] ?? [];
  entries.sort((a, b) => {
    const ia = first.indexOf(a[0].toUpperCase());
    const ib = first.indexOf(b[0].toUpperCase());
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
  });
  return entries
    .slice(0, limit)
    .map(([k, v]) => ({
      key: k,
      label: fieldLabel(k),
      value: v,
      unit: unitOf(k),
    }));
}
export function formatValue(v, unit = "") {
  if (v == null || String(v).trim() === "") return "-";
  if (typeof v === "number") {
    const s = v.toLocaleString("id-ID", {
      maximumFractionDigits: Math.abs(v) < 100 ? 2 : 0,
    });
    return unit ? `${s} ${unit}` : s;
  }
  return String(v);
}

/* ---------- CRS ---------- */
export function crsLabel(layer, meta) {
  const wkt = layer?.wkt ?? "";
  const m = /^\s*(PROJCS|GEOGCS)\["([^"]+)"/i.exec(wkt);
  let label;
  if (!m)
    label = layer?.kind === "geojson" ? "WGS 84 (GeoJSON)" : "Tidak tercantum";
  else {
    const name = m[2].replace(/_/g, " ").replace(/^GCS /i, "");
    const utm = /UTM Zone (\d+)([NS])/i.exec(name);
    label = utm
      ? `WGS 84 / UTM zona ${utm[1]}${utm[2].toUpperCase()}`
      : /WGS 1984/i.test(name)
        ? "WGS 84 (geografis)"
        : name;
  }
  if (meta?.assumedCrs) label += ", diasumsikan UTM 51S";
  return label;
}
export const isProjected = (layer) => /^\s*PROJCS/i.test(layer?.wkt ?? "");

/* ---------- Metadata gabungan ---------- */
export function metaOf(layer) {
  const own = LAYER_META[layer.id] ?? {};
  const pick = (k) => own[k] ?? layer[k] ?? null;
  return {
    source: pick("source"),
    year: pick("year"),
    updated: pick("updated"),
    methodology: pick("methodology"),
    limitations: pick("limitations"),
    description: layer.description || own.description || null,
  };
}

/* ---------- Peran layer untuk analisis ---------- */
// Layer administrasi yang dipakai untuk penugasan wilayah, dari yang paling rinci
export function adminLevel(layer) {
  if (/desa|kelurahan/i.test(layer.id))
    return { level: 3, label: "Desa/kelurahan", field: "WADMKD" };
  if (/kecamatan-js|^kecamatan$/i.test(layer.id))
    return { level: 2, label: "Kecamatan", field: "WADMKC" };
  if (/kabupaten/i.test(layer.id))
    return { level: 1, label: "Kabupaten", field: "WADMKK" };
  return null;
}

/* ---------- Gaya kartografi per layer ----------
   Warna semantik per tema (bukan acak): batas administrasi netral & tipis,
   zona perikanan keluarga teal, infrastruktur hangat, lingkungan hijau/pasir.
   fill = pengali opasitas isian (default 0.28), dash = pola garis. */
const STYLE_RULES = [
  [
    /kabupaten/i,
    { color: "#d4ddd8", onLight: "#3c4a44", fill: 0.04, weight: 1.8 },
  ],
  [
    /kecamatan-js|^kecamatan$/i,
    { color: "#aebdb6", onLight: "#56655e", fill: 0.05, weight: 1.3 },
  ],
  [
    /desa|kelurahan/i,
    { color: "#8a9b94", onLight: "#6f7f78", fill: 0.03, weight: 0.8 },
  ],
  [
    /pulau-js/i,
    { color: "#c3cec8", onLight: "#4f5e57", fill: 0.08, weight: 1 },
  ],
  [
    /wilayah-studi/i,
    { color: "#e8eeea", onLight: "#2f3a35", fill: 0, weight: 1.5, dash: "6 6" },
  ],
  [/pendidikan/i, { color: "#6f98cf" }],
  [/sosial/i, { color: "#c97fa6" }],
  [/kesehatan/i, { color: "#d98c5f" }],
  [/permukiman/i, { color: "#c8625a", fill: 0.6 }],
  [/bahasa/i, { color: "#a78bd0" }],
  [/12-nmi/i, { color: "#3f8f9a", fill: 0.12 }],
  [/4-nmi/i, { color: "#4fb3bf", fill: 0.16 }],
  [/jelajah-nelayan|jalur-nelayan/i, { color: "#7fd1d9", weight: 2.5 }],
  [/keramba/i, { color: "#9ad0a8", fill: 0.6 }],
  [/bandara/i, { color: "#f0e6d2", onLight: "#8a6d3b" }],
  [/pelabuhan/i, { color: "#d6c35a" }],
  [/puskesmas|rumah-sakit/i, { color: "#e07a5f" }],
  [/pelayaran/i, { color: "#7f9cc9", dash: "7 5" }],
  [/dilindungi|konservasi/i, { color: "#6fae7b", fill: 0.22 }],
  [/karang|pasir/i, { color: "#bfa17a", fill: 0.4 }],
];
const FALLBACK = [
  "#7f9cc9",
  "#c97fa6",
  "#9aa86a",
  "#d98c5f",
  "#4fb3bf",
  "#bfa17a",
];
export function layerStyle(entry, index = 0) {
  const hit = STYLE_RULES.find(([re]) => re.test(entry.id));
  return {
    fill: 0.28,
    weight: null,
    dash: null,
    ...(hit ? hit[1] : { color: FALLBACK[index % FALLBACK.length] }),
  };
}
// Warna yang dipakai di atas peta dasar terang (garis batas pucat tidak terbaca di latar terang)
export const colorOnTheme = (layer, theme) =>
  (theme === "light" && layer.style?.onLight) || layer.color;
// Kolom yang otomatis dipakai untuk mewarnai saat layer pertama dimuat
export function defaultStyleField(layer, fields) {
  const cat = categoryOf(layer);
  const names = fields.filter((f) => !f.numeric).map((f) => f.name);
  const find = (re) => names.find((n) => re.test(n));
  if (cat === "language") return find(/^bahasa$/i) ?? null;
  if (/dilindungi|konservasi/i.test(layer.id)) return find(/^fungsi$/i) ?? null;
  if (cat === "infrastructure" && layer.geometry === "point")
    return find(/^jenis$/i) ?? null;
  return null;
}
