/* ==========================================================================
   Analisis spasial dan multikriteria untuk data pendidikan (fungsi murni, mudah diuji).
   Bagian: 1 Utilitas | 2 Persiapan data | 3 Statistik (Moran, Gini, korelasi)
           4 Indeks prioritas | 5 Uji sensitivitas bobot | 6 Label interpretasi | 7 Ringkasan
   ========================================================================== */
import { sum, has, fmt, f1 } from "./educationCharts.js";

/* ---------- 1. UTILITAS ---------- */
const plain = (s) =>
  String(s)
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&");
const median = (a) => {
  const s = [...a].sort((x, y) => x - y);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const mulberry32 = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const km = (a, b) =>
  Math.hypot(
    (a.lon - b.lon) * Math.cos(((a.lat + b.lat) * Math.PI) / 360),
    a.lat - b.lat,
  ) * 111.32;
const norm = (vals) => {
  const lo = Math.min(...vals),
    hi = Math.max(...vals);
  return vals.map((v) => (hi === lo ? 0 : (v - lo) / (hi - lo)));
};
const comma = (n, d = 2) => n.toFixed(d).replace(".", ",");

export function centroid(feature) {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  const visit = (c) => {
    if (typeof c[0] === "number") {
      x0 = Math.min(x0, c[0]);
      x1 = Math.max(x1, c[0]);
      y0 = Math.min(y0, c[1]);
      y1 = Math.max(y1, c[1]);
    } else c.forEach(visit);
  };
  visit(feature.geometry.coordinates);
  return [(x0 + x1) / 2, (y0 + y1) / 2];
}

/* ---------- 2. PERSIAPAN DATA ---------- */
// Baris per kecamatan berdata: beban = rata-rata rasio murid per guru (SD, SMP, SLTA yang tercatat)
export function prepare(rows, features) {
  return rows
    .map((d, i) => {
      const [lon, lat] = centroid(features[i]);
      const ratios = d.r.slice(0, 3).filter((x) => x > 0);
      return {
        ...d,
        id: i,
        name: plain(d.k),
        lon,
        lat,
        total: sum(d.stu),
        load: ratios.length ? sum(ratios) / ratios.length : null,
        noSLTA: d.sch[2] === 0,
      };
    })
    .filter((d) => has(d) && d.load != null);
}

// Kecamatan yang tidak ikut analisis (semua kolom 0 atau tanpa rasio), untuk catatan kualitas data
export function excludedNames(rows, data) {
  const used = new Set(data.map((d) => d.id));
  return rows
    .map((d, i) => ({ d, i }))
    .filter(({ i }) => !used.has(i))
    .map(({ d }) => plain(d.k));
}

/* ---------- 3. STATISTIK ---------- */
// Moran's I global: bobot invers jarak (km), baris distandarkan, uji permutasi 999x dengan benih tetap
export function moran(values, pts, perms = 999, seed = 7) {
  const n = values.length,
    mean = sum(values) / n;
  const z = values.map((v) => v - mean);
  const den = sum(z.map((v) => v * v)) || 1;
  const W = pts.map((a, i) => {
    const row = pts.map((b, j) => (i === j ? 0 : 1 / Math.max(km(a, b), 0.1)));
    const s = sum(row) || 1;
    return row.map((w) => w / s);
  });
  const stat = (zz) => {
    let s = 0;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) s += W[i][j] * zz[i] * zz[j];
    return s / den;
  };
  const I = stat(z),
    E = -1 / (n - 1),
    rnd = mulberry32(seed),
    dist = [];
  let extreme = 0;
  for (let p = 0; p < perms; p++) {
    const zz = [...z];
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [zz[i], zz[j]] = [zz[j], zz[i]];
    }
    const v = stat(zz);
    dist.push(v);
    if (Math.abs(v - E) >= Math.abs(I - E)) extreme++;
  }
  const pval = (extreme + 1) / (perms + 1);
  const label =
    pval < 0.05
      ? I > E
        ? "mengelompok: kecamatan dengan beban serupa cenderung berdekatan"
        : "berselang-seling: beban tinggi dan rendah cenderung bertetangga"
      : "tidak berbeda nyata dari acak";
  return { I, E, p: pval, n, label, dist, significant: pval < 0.05 };
}

export function gini(values) {
  const s = [...values].sort((a, b) => a - b),
    n = s.length,
    t = sum(s) || 1;
  return (2 * sum(s.map((v, i) => (i + 1) * v))) / (n * t) - (n + 1) / n;
}

export function pearson(a, b) {
  const n = a.length,
    ma = sum(a) / n,
    mb = sum(b) / n;
  const num = sum(a.map((v, i) => (v - ma) * (b[i] - mb)));
  const den = Math.sqrt(
    sum(a.map((v) => (v - ma) ** 2)) * sum(b.map((v) => (v - mb) ** 2)),
  );
  return den ? num / den : 0;
}

/* ---------- 4. INDEKS PRIORITAS (SAW: penjumlahan berbobot) ---------- */
export const DEFAULT_WEIGHTS = { load: 50, scale: 30, access: 20 };

// Skor semua kecamatan untuk satu set bobot, terurut dari prioritas tertinggi
export function scoreAll(data, weights = DEFAULT_WEIGHTS) {
  const W = sum(Object.values(weights)) || 1;
  const L = norm(data.map((d) => d.load));
  const S = norm(data.map((d) => d.total));
  const A = data.map((d) => (d.noSLTA ? 1 : 0));
  return data
    .map((d, i) => {
      const parts = {
        load: ((weights.load * L[i]) / W) * 100,
        scale: ((weights.scale * S[i]) / W) * 100,
        access: ((weights.access * A[i]) / W) * 100,
      };
      return { ...d, parts, score: parts.load + parts.scale + parts.access };
    })
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, "id"));
}

// Kalimat pembuka ringkasan; dihitung ulang di antarmuka saat bobot berubah
export const headline = (top) =>
  `**${top.name}** berada di peringkat prioritas teratas (skor ${f1(top.score)}): rata-rata ${f1(top.load)} murid per guru dengan ${fmt(top.total)} murid.`;

export function analyze(data, weights = DEFAULT_WEIGHTS) {
  const scores = scoreAll(data, weights);
  const medX = median(data.map((d) => d.total)),
    medY = median(data.map((d) => d.load));
  const quad = (d) =>
    d.total >= medX
      ? d.load >= medY
        ? "Besar & padat"
        : "Besar & lega"
      : d.load >= medY
        ? "Kecil & padat"
        : "Kecil & lega";
  const quads = Object.fromEntries(data.map((d) => [d.id, quad(d)]));

  const mo = moran(
    data.map((d) => d.load),
    data,
  );
  const sorted = [...data].sort((a, b) => b.total - a.total),
    tot = sum(sorted.map((d) => d.total));
  let cum = 0,
    k50 = 0;
  for (const d of sorted) {
    cum += d.total;
    k50++;
    if (cum >= tot / 2) break;
  }
  const g = gini(data.map((d) => d.total));
  const r = pearson(
    data.map((d) => sum(d.tea)),
    data.map((d) => d.total),
  );

  const top = scores[0];
  const dense = data
    .filter((d) => quads[d.id] === "Besar & padat")
    .map((d) => d.name);
  const noSLTA = data.filter((d) => d.noSLTA).map((d) => d.name);
  const summary = [
    headline(top),
    `Murid terkonsentrasi: **${k50} dari ${data.length} kecamatan** menampung separuh murid (Gini ${comma(g)}).`,
    `Pola spasial beban guru **${mo.label}** (Moran's I = ${comma(mo.I)}, p = ${comma(mo.p)}).`,
    dense.length
      ? `Kuadran *besar dan padat*: ${dense.join(", ")}. Jumlah murid dan beban guru di atas median.`
      : "Tidak ada kecamatan yang sekaligus besar dan padat.",
    noSLTA.length
      ? `Belum ada jenjang SLTA di ${noSLTA.join(", ")}.`
      : "Semua kecamatan berdata memiliki jenjang SLTA.",
    `Jumlah guru dan murid berkorelasi ${r >= 0 ? "positif" : "negatif"} (r = ${comma(r)}).`,
  ];
  return {
    scores,
    quads,
    medX,
    medY,
    moran: mo,
    gini: g,
    k50,
    pearson: r,
    summary,
    n: data.length,
    dense,
    noSLTA,
  };
}

/* ---------- 5. UJI SENSITIVITAS BOBOT ----------
   Seberapa tahan peringkat bila bobot kriteria diganti? Kecamatan yang tetap di 3 besar
   pada semua skema bobot adalah temuan yang kokoh; yang naik-turun sangat bergantung pada pilihan bobot. */
export const PRESETS = [
  { key: "default", label: "Bawaan", w: { load: 50, scale: 30, access: 20 } },
  {
    key: "balanced",
    label: "Seimbang",
    w: { load: 34, scale: 33, access: 33 },
  },
  {
    key: "load",
    label: "Fokus beban guru",
    w: { load: 70, scale: 20, access: 10 },
  },
  {
    key: "scale",
    label: "Fokus jumlah murid",
    w: { load: 20, scale: 60, access: 20 },
  },
  {
    key: "access",
    label: "Fokus akses SLTA",
    w: { load: 20, scale: 20, access: 60 },
  },
];

export function sensitivity(data, presets = PRESETS) {
  const rankSets = presets.map(
    (p) => new Map(scoreAll(data, p.w).map((d, i) => [d.id, i + 1])),
  );
  const rows = data
    .map((d) => {
      const ranks = rankSets.map((m) => m.get(d.id));
      const best = Math.min(...ranks),
        worst = Math.max(...ranks);
      return {
        id: d.id,
        name: d.name,
        ranks,
        best,
        worst,
        spread: worst - best,
        mean: sum(ranks) / ranks.length,
        top3: ranks.filter((r) => r <= 3).length,
      };
    })
    .sort((a, b) => a.mean - b.mean || a.name.localeCompare(b.name, "id"));
  const need = presets.length;
  return {
    presets,
    rows,
    robust: rows.filter((r) => r.top3 === need),
    frequent: rows.filter(
      (r) => r.top3 >= Math.ceil(need * 0.6) && r.top3 < need,
    ),
  };
}

/* ---------- 6. LABEL INTERPRETASI (bahasa awam) ---------- */
export const giniLabel = (g) =>
  g < 0.3 ? "relatif merata" : g < 0.5 ? "sedang" : "timpang";
export const corrLabel = (r) => {
  const a = Math.abs(r);
  return a < 0.3 ? "lemah" : a < 0.7 ? "sedang" : "kuat";
};
export const moranHint = (m) =>
  m.significant
    ? m.I > m.E
      ? "Kecamatan yang bertetangga cenderung punya beban guru serupa, sehingga masalahnya kemungkinan bersifat regional, bukan kasus per kecamatan."
      : "Kecamatan bertetangga justru cenderung berbeda beban; ketimpangan terjadi di jarak dekat."
    : "Tidak ada bukti pola kewilayahan: beban guru tampak tersebar acak, jadi penanganan per kecamatan lebih masuk akal daripada per kawasan.";
export const burdenLabel = (ratio) =>
  ratio >= 30 ? "tinggi" : ratio >= 20 ? "sedang" : "rendah";

/* ---------- 7. CATATAN KUALITAS DATA ---------- */
export function qualityNote(total, used, excluded) {
  if (!total || used >= total) return null;
  return `Analisis memakai ${used} dari ${total} kecamatan. Tidak diikutkan karena tanpa data atau tanpa rasio murid per guru: ${excluded.join(", ") || "-"}.`;
}
