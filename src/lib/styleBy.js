// Klasifikasi warna layer berdasarkan atribut: angka -> 5 kelas kuantil, teks -> kategori
const RAMP = ["#fde68a", "#f2b45c", "#e0794f", "#b8475a", "#6d2f6b"];
const CAT = [
  "#e0a458",
  "#5a8fb5",
  "#b46b63",
  "#a78bd0",
  "#4fb3bf",
  "#d6c35a",
  "#c97fa6",
  "#9aa86a",
];
const OTHER = "#6f7f8c";
const HIDDEN = /^(fid|objectid|shape_?(leng|length|area))$/i;
const num = (n) => n.toLocaleString("id-ID", { maximumFractionDigits: 2 });
const filled = (v) => v != null && String(v).trim() !== "";

// Kolom yang layak dipakai untuk mewarnai: minimal 2 nilai berbeda, kategori maksimal 40
export function listFields(geojson) {
  const feats = geojson.features.slice(0, 1500);
  const keys = new Set();
  feats.forEach((f) =>
    Object.keys(f.properties ?? {}).forEach((k) => keys.add(k)),
  );
  const out = [];
  keys.forEach((name) => {
    if (HIDDEN.test(name)) return;
    const vals = feats.map((f) => f.properties?.[name]).filter(filled);
    const numeric =
      vals.length > 0 &&
      vals.every((v) => typeof v === "number" && Number.isFinite(v));
    const distinct = new Set(vals).size;
    if (distinct < 2 || (!numeric && distinct > 40)) return;
    out.push({ name, numeric });
  });
  return out;
}

export function classify(geojson, field) {
  const feats = geojson.features;
  const raw = (f) => f.properties?.[field];
  const isNum = feats
    .map(raw)
    .filter(filled)
    .every((v) => typeof v === "number");

  if (isNum) {
    const sorted = feats
      .map(raw)
      .filter(Number.isFinite)
      .sort((a, b) => a - b);
    const n = sorted.length;
    if (!n) return null;
    const edges = [0, 1, 2, 3, 4, 5].map(
      (i) => sorted[Math.min(n - 1, Math.floor((i * n) / 5))],
    );
    const classes = RAMP.map((color, i) => ({
      color,
      label: `${num(edges[i])} – ${num(edges[i + 1])}`,
    }));
    const colorOf = (f) => {
      const v = raw(f);
      if (!Number.isFinite(v)) return OTHER;
      let c = 0;
      for (let i = 1; i < 5; i++) if (v >= edges[i]) c = i;
      return RAMP[c];
    };
    return { field, numeric: true, classes, colorOf };
  }

  const counts = new Map();
  feats
    .map(raw)
    .filter(filled)
    .forEach((v) => counts.set(String(v), (counts.get(String(v)) ?? 0) + 1));
  const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  const top = ranked.slice(0, CAT.length);
  const lookup = new Map(top.map(([value], i) => [value, CAT[i]]));
  const classes = top.map(([value, count], i) => ({
    color: CAT[i],
    label: value,
    count,
  }));
  const rest = ranked.slice(CAT.length).reduce((s, [, c]) => s + c, 0);
  if (rest) classes.push({ color: OTHER, label: "Lainnya", count: rest });
  return {
    field,
    numeric: false,
    classes,
    colorOf: (f) => lookup.get(String(raw(f))) ?? OTHER,
  };
}
