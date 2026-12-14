/* ==========================================================================
   Mesin wawasan deterministik. Setiap wawasan = hasil hitung dari data yang
   sedang dimuat (setelah filter), lengkap dengan:
     text  : observasi dalam bahasa awam
     calc  : bagaimana angka itu dihitung
     note  : batas tafsir (bukan sebab-akibat, bukan dampak)
   Bila bukti tidak cukup, wawasan menyatakannya, tidak menebak.
   ========================================================================== */
import {
  categoryOf,
  featureTitle,
  fieldLabel,
  isHiddenField,
  subtypeField,
  unitOf,
} from "./layerCatalog.js";
import { areaOfFeature, infoOf, lengthOfFeature } from "./featureRef.js";
import { formatArea, formatDistance } from "./geo.js";

const nf = (n, d = 0) =>
  n.toLocaleString("id-ID", { maximumFractionDigits: d });
const pct = (x) => `${nf(x * 100, x < 0.1 ? 1 : 0)}%`;
const filled = (v) => v != null && String(v).trim() !== "";
// Nilai TERCATAT nol: ada, berupa angka, dan sama dengan 0. Sel kosong/null bukan nol.
export const isRecordedZero = (v) => {
  if (!filled(v)) return false;
  const x =
    typeof v === "number" ? v : Number(String(v).trim().replace(",", "."));
  return Number.isFinite(x) && x === 0;
};
const ADMIN = ["WADMKD", "WADMKC", "WADMKK"];

export function categoryBreakdown(features, field, top = 8) {
  const counts = new Map();
  let n = 0;
  features.forEach((f) => {
    const v = f.properties?.[field];
    if (!filled(v)) return;
    n++;
    counts.set(String(v), (counts.get(String(v)) ?? 0) + 1);
  });
  const ranked = [...counts.entries()].sort(
    (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
  );
  const rows = ranked
    .slice(0, top)
    .map(([value, count]) => ({ value, count, share: n ? count / n : 0 }));
  const restCount = ranked.slice(top).reduce((s, [, c]) => s + c, 0);
  if (restCount)
    rows.push({
      value: "Lainnya",
      count: restCount,
      share: restCount / n,
      other: true,
    });
  return { rows, total: n, distinct: counts.size };
}

// Kolom kategori terbaik: kolom "jenis" yang dikenal, lalu kolom teks dengan 2–12 nilai
export function bestCategoryField(features, category) {
  if (!features.length) return null;
  const sample = features.slice(0, 2000);
  const props = sample[0].properties ?? {};
  if (category === "language") {
    const b = Object.keys(props).find((k) => /^bahasa$/i.test(k));
    if (b) return b;
  }
  const sub = subtypeField(props);
  const ok = (field) => {
    const vals = sample.map((f) => f.properties?.[field]).filter(filled);
    if (vals.length < sample.length * 0.6) return false;
    if (vals.some((v) => typeof v === "number")) return false;
    const d = new Set(vals.map(String)).size;
    return d >= 2 && d <= 12;
  };
  if (sub && ok(sub)) return sub;
  return (
    Object.keys(props).find(
      (k) => !isHiddenField(k) && !ADMIN.includes(k.toUpperCase()) && ok(k),
    ) ?? null
  );
}

export function numericFields(features) {
  if (!features.length) return [];
  const keys = Object.keys(features[0].properties ?? {}).filter(
    (k) => !isHiddenField(k),
  );
  return keys.filter((k) => {
    const vals = features.map((f) => f.properties?.[k]).filter(filled);
    return (
      vals.length >= Math.max(2, features.length * 0.6) &&
      vals.every((v) => typeof v === "number")
    );
  });
}

export function adminFieldOf(features) {
  if (!features.length) return null;
  const keys = Object.keys(features[0].properties ?? {});
  for (const a of ["WADMKC", "KECAMATAN", "WADMKD", "WADMKK"]) {
    const k = keys.find((x) => x.toUpperCase() === a);
    if (!k) continue;
    const d = new Set(features.map((f) => f.properties?.[k]).filter(filled))
      .size;
    // kolom wilayah hanya berguna bila objek tersebar di >= 2 wilayah dan bukan 1 objek = 1 wilayah
    if (d >= 2 && d < features.length) return k;
  }
  return null;
}

export function layerStats(layer, features) {
  const category = categoryOf(layer);
  const kinds = { polygon: 0, line: 0, point: 0, unknown: 0 };
  let area = 0;
  let length = 0;
  features.forEach((f) => {
    const k = infoOf(f).kind;
    kinds[k] = (kinds[k] ?? 0) + 1;
    if (k === "polygon") area += areaOfFeature(f);
    if (k === "line") length += lengthOfFeature(f);
  });
  const catField = bestCategoryField(features, category);
  const adminField = adminFieldOf(features);
  return {
    category,
    count: features.length,
    kinds,
    area,
    length,
    catField,
    breakdown: catField ? categoryBreakdown(features, catField) : null,
    adminField,
    byAdmin: adminField ? categoryBreakdown(features, adminField, 6) : null,
    numeric: numericFields(features),
  };
}

const geometryNoun = {
  polygon: "poligon",
  line: "garis",
  point: "titik",
  unknown: "objek",
};

export function layerInsights(
  layer,
  features,
  stats = layerStats(layer, features),
  { total } = {},
) {
  const out = [];
  const category = stats.category;
  const n = stats.count;
  const filtered = total != null && total !== n;

  if (n === 0) {
    out.push({
      id: "empty",
      text: filtered
        ? "Tidak ada objek yang cocok dengan filter."
        : "Layer ini tidak berisi objek bergeometri.",
      calc: "Jumlah objek setelah filter.",
      tone: "caution",
    });
    return out;
  }
  // 1. Ukuran
  const mainKind = Object.entries(stats.kinds).sort(
    (a, b) => b[1] - a[1],
  )[0][0];
  let size = `${nf(n)} ${geometryNoun[mainKind]}`;
  if (stats.area > 0) size += ` dengan luas total ${formatArea(stats.area)}`;
  if (stats.length > 0)
    size += ` dengan panjang total ${formatDistance(stats.length)}`;
  out.push({
    id: "size",
    text: `${filtered ? `Filter aktif: ${nf(n)} dari ${nf(total)} objek tampil. ` : ""}Layer berisi ${size}.`,
    calc:
      stats.area > 0
        ? "Luas geodesik tiap poligon (rumus luas bola) dijumlahkan; lubang poligon dikurangkan."
        : stats.length > 0
          ? "Panjang tiap garis dihitung dengan haversine per ruas lalu dijumlahkan."
          : "Jumlah objek bergeometri valid.",
  });

  if (n < 3) {
    out.push({
      id: "few",
      text: "Objek terlalu sedikit untuk menyimpulkan pola sebaran.",
      calc: "Ambang minimal 3 objek.",
      tone: "caution",
    });
    return out;
  }

  // 2. Kategori dominan
  if (stats.breakdown && stats.breakdown.total >= 3) {
    const top = stats.breakdown.rows[0];
    const label = fieldLabel(stats.catField).toLowerCase();
    if (top.share >= 0.4)
      out.push({
        id: "dominant",
        text: `${category === "language" ? `Bahasa ${top.value}` : `"${top.value}"`} paling sering muncul pada kolom ${label}: ${nf(top.count)} dari ${nf(stats.breakdown.total)} objek (${pct(top.share)}).`,
        calc: `Hitung frekuensi nilai kolom ${stats.catField}.`,
        note:
          category === "language"
            ? "Ini jumlah poligon wilayah sebaran, bukan jumlah penutur atau dominasi bahasa."
            : "Ini jumlah objek, bukan luas atau tingkat kepentingan.",
      });
    else
      out.push({
        id: "spread",
        text: `Tidak ada nilai ${label} yang dominan: nilai terbanyak ("${top.value}") hanya ${pct(top.share)} dari ${nf(stats.breakdown.total)} objek, tersebar dalam ${nf(stats.breakdown.distinct)} nilai.`,
        calc: `Hitung frekuensi nilai kolom ${stats.catField}; dominan bila >= 40 %.`,
      });
  }

  // 3. Sebaran per wilayah
  if (stats.byAdmin && stats.byAdmin.total >= 3) {
    const top = stats.byAdmin.rows[0];
    const lvl = fieldLabel(stats.adminField).toLowerCase();
    out.push({
      id: "region",
      text:
        top.share >= 0.3
          ? `Objek paling banyak tercatat di ${lvl} ${top.value} (${nf(top.count)} objek, ${pct(top.share)}).`
          : `Objek tersebar di ${nf(stats.byAdmin.distinct)} ${lvl}; ${lvl} terbanyak (${top.value}) hanya memuat ${pct(top.share)}.`,
      calc: `Hitung objek per nilai kolom ${stats.adminField} pada tabel atribut.`,
      note: "Kolom wilayah berasal dari atribut, bukan dari hitung ulang geometri.",
    });
  }

  // 4. Nilai ekstrem kolom angka terpenting
  const numField = pickNumeric(stats.numeric, category);
  if (numField) {
    const vals = features
      .map((f) => ({ f, v: f.properties?.[numField] }))
      .filter((x) => typeof x.v === "number");
    if (vals.length >= 3) {
      vals.sort((a, b) => b.v - a.v);
      const hi = vals[0],
        lo = vals[vals.length - 1];
      const u = unitOf(numField);
      const title = (f) => featureTitle(f.properties, category);
      const sum = vals.reduce((s, x) => s + x.v, 0);
      const ratioLike = /^(R_|RGM|RASIO)|%|PCT|PERSEN/i.test(
        `${numField} ${fieldLabel(numField)}`,
      );
      out.push({
        id: "extreme",
        text: `${fieldLabel(numField)} tertinggi di ${title(hi.f)} (${nf(hi.v, 2)}${u ? ` ${u}` : ""}) dan terendah di ${title(lo.f)} (${nf(lo.v, 2)}${u ? ` ${u}` : ""})${ratioLike ? "" : `; total ${nf(sum, 1)}${u ? ` ${u}` : ""}`}.`,
        calc: `Urutkan nilai kolom ${numField} pada ${nf(vals.length)} objek yang berisi angka.`,
        note: "Perbandingan nilai mentah; belum disesuaikan dengan luas atau jumlah penduduk.",
      });
    }
  }

  // 5. Khusus pendidikan: kecamatan tanpa sekolah jenjang tertentu
  if (category === "education") {
    ["SLTA", "SLTP", "SD"].forEach((lv) => {
      const key = Object.keys(features[0].properties ?? {}).find(
        (k) => k.toUpperCase() === lv,
      );
      if (!key) return;
      const zero = features.filter((f) => isRecordedZero(f.properties?.[key]));
      if (zero.length && zero.length < features.length)
        out.push({
          id: `zero-${lv}`,
          text: `${nf(zero.length)} wilayah tercatat tanpa sekolah ${lv}: ${zero
            .slice(0, 4)
            .map((f) => featureTitle(f.properties, category))
            .join(", ")}${zero.length > 4 ? ", dan lainnya" : ""}.`,
          calc: `Objek dengan nilai kolom ${key} = 0.`,
          note: `Data tidak memuat lokasi sekolah, jadi jarak ke ${lv} terdekat di wilayah lain tidak dapat dihitung.`,
          tone: "caution",
        });
    });
  }
  return out;
}

const PREFERRED_NUM = {
  education: ["MURID_SD", "SD", "MURID_SLTP", "MURID_SLTA"],
  social: ["JML_PDDK", "PDDK_MISK", "POSYANDU"],
  fishing: ["JARAK_NMI"],
};
function pickNumeric(fields, category) {
  if (!fields.length) return null;
  const pref = PREFERRED_NUM[category] ?? [];
  for (const p of pref) {
    const k = fields.find((f) => f.toUpperCase() === p);
    if (k) return k;
  }
  return (
    fields.find(
      (f) => !/^(luas|shape|x|y|lat|lon|lng|long|bujur|lintang)/i.test(f),
    ) ?? null
  );
}
