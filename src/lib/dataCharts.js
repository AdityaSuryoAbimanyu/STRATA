// Profil kolom dan grafik SVG otomatis untuk tabel atribut apa pun
const esc = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const HIDDEN = /^(fid|objectid|id|shape_?(leng|length|area))$/i;
const filled = (v) =>
  v != null && String(v).trim() !== "" && !/^[\u0000\s]+$/.test(String(v));
export const fmt = (n) =>
  Number(n).toLocaleString("id-ID", { maximumFractionDigits: 2 });

// Mengelompokkan kolom: angka (histogram), kategori (batang), atau dilewati (identitas/kosong/konstan)
export function profile(rows) {
  const keys = [];
  const seen = new Set();
  rows.slice(0, 3000).forEach((r) =>
    Object.keys(r).forEach((k) => {
      if (!seen.has(k)) {
        seen.add(k);
        keys.push(k);
      }
    }),
  );
  const fields = [];
  const skipped = [];
  keys.forEach((name) => {
    if (HIDDEN.test(name)) return;
    const vals = rows.map((r) => r[name]).filter(filled);
    const distinct = new Set(vals.map(String)).size;
    if (distinct < 2) {
      skipped.push(name);
      return;
    }
    const numeric = vals.every(
      (v) => typeof v === "number" && Number.isFinite(v),
    );
    const base = { name, n: vals.length, missing: rows.length - vals.length };
    if (numeric && distinct > 8) fields.push({ ...base, type: "num", vals });
    else if (distinct <= 60)
      fields.push({ ...base, type: "cat", vals: vals.map(String) });
    else skipped.push(name);
  });
  return { fields, skipped };
}

export function hbars(items, { max = 8, total } = {}) {
  let list = [...items].sort((a, b) => b[1] - a[1]);
  const rest = list.slice(max).reduce((s, [, n]) => s + n, 0);
  list = list.slice(0, max);
  if (rest) list.push(["Lainnya", rest]);
  const sum = (total ?? list.reduce((s, [, n]) => s + n, 0)) || 1;
  const mx = Math.max(1, ...list.map(([, n]) => n)),
    L = 112,
    pw = 140,
    rh = 21,
    W = L + pw + 48;
  let s = `<svg viewBox="0 0 ${W} ${list.length * rh + 4}" role="img">`;
  list.forEach(([label, n], i) => {
    const y = i * rh + 2,
      short = label.length > 17 ? `${label.slice(0, 16)}…` : label;
    s += `<text class="lb" x="${L - 8}" y="${y + 13}" text-anchor="end">${esc(short)}</text><rect x="${L}" y="${y + 2}" width="${Math.max(2, (n / mx) * pw)}" height="14" rx="3" fill="${label === "Lainnya" ? "var(--ink-mute)" : "var(--accent)"}" fill-opacity=".85" data-tip="${esc(label)}: ${fmt(n)} (${fmt((n / sum) * 100)}%)"/><text class="val" x="${L + (n / mx) * pw + 6}" y="${y + 13}">${fmt(n)}</text>`;
  });
  return `${s}</svg>`;
}

export function catChart(vals) {
  const c = new Map();
  vals.forEach((v) => c.set(v, (c.get(v) ?? 0) + 1));
  return hbars([...c], { total: vals.length });
}

export function histChart(vals) {
  const s = [...vals].sort((a, b) => a - b),
    n = s.length,
    min = s[0],
    max = s[n - 1];
  const B = 10,
    w = (max - min) / B || 1,
    bins = Array(B).fill(0);
  vals.forEach((v) => {
    bins[Math.min(B - 1, Math.floor((v - min) / w))] += 1;
  });
  const W = 300,
    H = 132,
    L = 6,
    bw = (W - 12) / B,
    mx = Math.max(...bins),
    bh = H - 34;
  let svg = `<svg viewBox="0 0 ${W} ${H}" role="img">`;
  bins.forEach((c, i) => {
    const h = (c / mx) * bh;
    svg += `<rect x="${L + i * bw + 1}" y="${H - 24 - h}" width="${bw - 2}" height="${h}" rx="2" fill="var(--accent)" fill-opacity=".85" data-tip="${fmt(min + i * w)} sampai ${fmt(min + (i + 1) * w)}: ${c} objek"/>`;
  });
  svg += `<text class="ax" x="${L}" y="${H - 8}">${fmt(min)}</text><text class="ax" x="${W - L}" y="${H - 8}" text-anchor="end">${fmt(max)}</text></svg>`;
  const mean = s.reduce((a, b) => a + b, 0) / n;
  return {
    svg,
    stats: [
      ["Rata-rata", fmt(mean)],
      ["Median", fmt(s[n >> 1])],
      ["Min", fmt(min)],
      ["Maks", fmt(max)],
    ],
  };
}
