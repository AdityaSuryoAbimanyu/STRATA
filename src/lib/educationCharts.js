// Fungsi pembuat grafik SVG untuk data Pendidikan Namori (dihasilkan dari dasbor mandiri).
// Nama wilayah di-escape pada rowsFromGeojson, jadi aman disisipkan sebagai HTML.
const J = ["SD", "SMP", "SMA"],
  JC = ["#d98e3f", "#3f8f7a", "#4f7cb5"],
  MG = ["Negeri", "Swasta", "Madrasah", "SMK", "Tidak terperinci"],
  MC = ["#4f7cb5", "#d98e3f", "#8a6fb5", "#3f8f7a", "#7d8b93"];
const sum = (a) => a.reduce((x, y) => x + y, 0),
  fmt = (n) => Math.round(n).toLocaleString("id-ID"),
  f1 = (n) => n.toLocaleString("id-ID", { maximumFractionDigits: 1 });
const has = (d) => sum(d.sch) > 0;
const T = (d, k) =>
  k === "k"
    ? d.k
    : k === "b"
      ? d.b
      : k[0] === "r"
        ? d.r[+k[1]] || 0
        : sum(d[k]);

function bars(S) {
  const rows = [...S].sort((a, b) => sum(b.stu) - sum(a.stu)),
    max = Math.max(1, ...rows.map((d) => sum(d.stu))),
    L = 112,
    pw = 470,
    rh = 26,
    W = L + pw + 60,
    H = rows.length * rh + 26;
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Murid per kecamatan">`;
  for (let i = 0; i <= 4; i++) {
    const x = L + (pw * i) / 4;
    s += `<line class="gl" x1="${x}" x2="${x}" y1="14" y2="${H - 8}"/><text class="ax" x="${x}" y="10" text-anchor="middle">${fmt((max * i) / 4)}</text>`;
  }
  rows.forEach((d, i) => {
    const y = i * rh + 20;
    let x = L;
    s += `<g data-k="${d.k}"><text class="lb" x="${L - 8}" y="${y + 12}" text-anchor="end">${d.k}</text>`;
    d.stu.forEach((v, j) => {
      const w = (v / max) * pw;
      s += `<rect x="${x}" y="${y}" width="${w}" height="18" fill="${JC[j]}" data-tip="${d.k} · ${J[j]}: ${fmt(v)} murid"/>`;
      x += w;
    });
    s += `<text class="val" x="${x + 6}" y="${y + 13}">${has(d) ? fmt(sum(d.stu)) : "tanpa data"}</text></g>`;
  });
  return s + "</svg>";
}
function arc(cx, cy, r0, r1, a0, a1) {
  a1 = Math.min(a1, a0 + Math.PI * 2 - 1e-4);
  const p = (r, a) => [cx + r * Math.cos(a), cy + r * Math.sin(a)],
    [x0, y0] = p(r1, a0),
    [x1, y1] = p(r1, a1),
    [x2, y2] = p(r0, a1),
    [x3, y3] = p(r0, a0),
    l = a1 - a0 > Math.PI ? 1 : 0;
  return `M${x0} ${y0}A${r1} ${r1} 0 ${l} 1 ${x1} ${y1}L${x2} ${y2}A${r0} ${r0} 0 ${l} 0 ${x3} ${y3}Z`;
}
function donut(S) {
  const v = J.map((_, j) => sum(S.map((d) => d.stu[j]))),
    t = sum(v) || 1;
  let a = -Math.PI / 2,
    s = `<svg viewBox="0 0 300 250" role="img" aria-label="Komposisi murid">`;
  v.forEach((x, j) => {
    const b = a + (x / t) * Math.PI * 2;
    s += `<path d="${arc(150, 115, 62, 100, a, b)}" fill="${JC[j]}" stroke="var(--card)" stroke-width="2" data-tip="${J[j]}: ${fmt(x)} murid (${f1((x / t) * 100)}%)"/>`;
    a = b;
  });
  s += `<text x="150" y="112" text-anchor="middle" style="font-size:24px;font-weight:650;fill:var(--ink)">${fmt(t)}</text><text class="val" x="150" y="130" text-anchor="middle">total murid</text>`;
  v.forEach((x, j) => {
    s += `<g><rect x="${28 + j * 88}" y="226" width="10" height="10" rx="3" fill="${JC[j]}"/><text class="lb" x="${43 + j * 88}" y="235">${J[j]} ${f1((x / t) * 100)}%</text></g>`;
  });
  return s + "</svg>";
}
function ratio(S, idx = [0, 1, 2], names = J, colors = JC) {
  const top = (d) => Math.max(...idx.map((i) => d.r[i] || 0)),
    rows = S.filter((d) => has(d) && top(d) > 0).sort(
      (a, b) => top(b) - top(a),
    ),
    R = rows.map((d) => idx.map((i) => (d.r[i] > 0 ? d.r[i] : null))),
    max = Math.max(
      5,
      Math.ceil(Math.max(...R.flat().filter((x) => x != null), 1) / 5) * 5,
    ),
    L = 112,
    pw = 420,
    rh = 26,
    H = rows.length * rh + 26,
    W = L + pw + 30;
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Rasio murid per guru">`;
  for (let i = 0; i <= max; i += 5) {
    const x = L + (pw * i) / max;
    s += `<line class="gl" x1="${x}" x2="${x}" y1="14" y2="${H - 8}"/><text class="ax" x="${x}" y="10" text-anchor="middle">${i}</text>`;
  }
  rows.forEach((d, i) => {
    const y = i * rh + 27,
      r = R[i],
      vs = r.filter((x) => x != null),
      X = (v) => L + (v / max) * pw;
    s += `<g data-k="${d.k}"><text class="lb" x="${L - 8}" y="${y + 4}" text-anchor="end">${d.k}</text>`;
    if (vs.length > 1)
      s += `<line x1="${X(Math.min(...vs))}" x2="${X(Math.max(...vs))}" y1="${y}" y2="${y}" stroke="var(--dim)" stroke-width="2" opacity=".4"/>`;
    r.forEach((v, j) => {
      if (v != null)
        s += `<circle cx="${X(v)}" cy="${y}" r="6" fill="${colors[j]}" stroke="var(--card)" stroke-width="1.5" data-tip="${d.k} · ${names[j]}: ${f1(v)} murid per guru"/>`;
    });
    s += "</g>";
  });
  return (
    s +
    `<text class="ax" x="${L + pw}" y="${H}" text-anchor="end">murid per guru</text></svg>`
  );
}
function mgr(S, key = "mg", unit = "sekolah") {
  const cols = J.map((_, j) =>
      MG.map((_, m) => sum(S.map((d) => d[key][j][m]))),
    ),
    max = Math.max(1, ...cols.map(sum)),
    W = 300,
    H = 250,
    pw = 70,
    base = 205,
    ph = 170;
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Sekolah menurut pengelola">`;
  cols.forEach((c, j) => {
    const x = 22 + j * 92;
    let y = base;
    c.forEach((v, m) => {
      const h = (v / max) * ph;
      y -= h;
      s += `<rect x="${x}" y="${y}" width="${pw}" height="${h}" fill="${MC[m]}" data-tip="${J[j]} · ${MG[m]}: ${fmt(v)} ${unit}"/>`;
      if (h > 16)
        s += `<text x="${x + pw / 2}" y="${y + h / 2 + 4}" text-anchor="middle" style="font-size:11px;fill:#fff;font-weight:600;pointer-events:none">${fmt(v)}</text>`;
    });
    s += `<text class="lb" x="${x + pw / 2}" y="${base + 18}" text-anchor="middle">${J[j]}</text><text class="val" x="${x + pw / 2}" y="${y - 6}" text-anchor="middle">${fmt(sum(c))}</text>`;
  });
  return s + "</svg>";
}
function scat(S) {
  const P = S.filter(has).map((d) => ({
      d,
      x: sum(d.tea),
      y: sum(d.stu),
      r: sum(d.sch),
    })),
    W = 520,
    H = 300,
    L = 52,
    B = 34,
    mx = Math.max(1, ...P.map((p) => p.x)) * 1.08,
    my = Math.max(1, ...P.map((p) => p.y)) * 1.08,
    X = (v) => L + (v / mx) * (W - L - 14),
    Y = (v) => H - B - (v / my) * (H - B - 12);
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Guru dan murid">`;
  for (let i = 0; i <= 4; i++) {
    const y = Y((my * i) / 4),
      x = X((mx * i) / 4);
    s += `<line class="gl" x1="${L}" x2="${W - 14}" y1="${y}" y2="${y}"/><text class="ax" x="${L - 6}" y="${y + 3}" text-anchor="end">${fmt((my * i) / 4)}</text><text class="ax" x="${x}" y="${H - B + 14}" text-anchor="middle">${fmt((mx * i) / 4)}</text>`;
  }
  s += `<text class="ax" x="${(L + W) / 2}" y="${H - 4}" text-anchor="middle">Jumlah guru</text><text class="ax" transform="translate(12 ${H / 2}) rotate(-90)" text-anchor="middle">Jumlah murid</text>`;
  if (P.length > 2) {
    const n = P.length,
      sx = sum(P.map((p) => p.x)),
      sy = sum(P.map((p) => p.y)),
      sxy = sum(P.map((p) => p.x * p.y)),
      sxx = sum(P.map((p) => p.x * p.x)),
      b = (n * sxy - sx * sy) / (n * sxx - sx * sx || 1),
      a = (sy - b * sx) / n;
    s += `<line x1="${X(0)}" y1="${Y(a)}" x2="${X(mx)}" y2="${Y(a + b * mx)}" stroke="var(--accent)" stroke-width="1.5" stroke-dasharray="5 4"/>`;
  }
  const top = new Set(
    [...P]
      .sort((a, b) => b.y - a.y)
      .slice(0, 4)
      .map((p) => p.d.k),
  );
  P.forEach((p) => {
    s += `<g data-k="${p.d.k}"><circle cx="${X(p.x)}" cy="${Y(p.y)}" r="${4 + p.r * 0.45}" fill="${p.d.b === "Kupang" ? "#4f7cb5" : "#d98e3f"}" fill-opacity=".75" stroke="var(--card)" stroke-width="1.5" data-tip="${p.d.k}: ${fmt(p.y)} murid, ${fmt(p.x)} guru, ${p.r} sekolah"/>${top.has(p.d.k) ? `<text class="val" x="${X(p.x) + 8 + p.r * 0.45}" y="${Y(p.y) + 3}">${p.d.k}</text>` : ""}</g>`;
  });
  return (
    s +
    `</svg><div class="leg"><span><i style="background:#d98e3f"></i>Rote Ndao</span><span><i style="background:#4f7cb5"></i>Kupang</span></div>`
  );
}
function insights(S) {
  const ok = S.filter(has),
    tm = sum(S.map((d) => sum(d.stu))),
    top = [...ok].sort((a, b) => sum(b.stu) - sum(a.stu))[0],
    rr = ok.filter((d) => d.r[0] > 0).sort((a, b) => b.r[0] - a.r[0]),
    noSMA = ok.filter((d) => !d.sch[2]).map((d) => d.k),
    emp = S.filter((d) => !has(d)).map((d) => d.k),
    pt = ok.filter((d) => d.pt > 0).map((d) => d.k),
    ts = sum(ok.map((d) => sum(d.sch))),
    neg = sum(ok.map((d) => d.mg.reduce((x, y) => x + y[0], 0))),
    mad = sum(ok.map((d) => d.mg.reduce((x, y) => x + y[2], 0)));
  const li = [];
  if (top)
    li.push(
      `<b>${top.k}</b> memiliki murid terbanyak: ${fmt(sum(top.stu))} anak (${f1((sum(top.stu) / tm) * 100)}% dari wilayah ini).`,
    );
  if (rr.length > 1)
    li.push(
      `Rasio murid per guru SD tertinggi di <b>${rr[0].k}</b> (${f1(rr[0].r[0])}), terendah di <b>${rr.at(-1).k}</b> (${f1(rr.at(-1).r[0])}).`,
    );
  if (ts)
    li.push(
      `Dari ${fmt(ts)} satuan pendidikan, <b>${f1((neg / ts) * 100)}%</b> tercatat negeri (SDN, SMPN, SMAN) dan <b>${f1((mad / ts) * 100)}%</b> madrasah.`,
    );
  li.push(
    pt.length
      ? `Perguruan tinggi tercatat di <b>${pt.join(", ")}</b>.`
      : "Tidak ada perguruan tinggi tercatat di wilayah ini.",
  );
  li.push(
    noSMA.length
      ? `Belum ada jenjang SLTA di <b>${noSMA.join(", ")}</b>.`
      : "Semua kecamatan bertabel memiliki jenjang SLTA.",
  );
  if (emp.length) li.push(`Tanpa data pada tabel: <b>${emp.join(", ")}</b>.`);
  return li.map((x) => `<li>${x}</li>`).join("");
}
function table(S, sk, sd) {
  const C = [
      ["k", "Kecamatan"],
      ["b", "Kabupaten"],
      ["sch", "Sekolah"],
      ["tea", "Guru"],
      ["stu", "Murid"],
      ["r0", "Rasio SD"],
      ["r1", "Rasio SMP"],
      ["r2", "Rasio SMA"],
    ],
    rows = [...S].sort((a, b) => {
      const x = T(a, sk),
        y = T(b, sk);
      return (typeof x === "string" ? x.localeCompare(y, "id") : x - y) * sd;
    }),
    rv = (v) => (v > 0 ? f1(v) : "-");
  return `<thead><tr>${C.map(([k, l]) => `<th data-s="${k}" class="${sk === k ? "s" : ""}">${l}${sk === k ? (sd < 0 ? " ↓" : " ↑") : ""}</th>`).join("")}</tr></thead><tbody>${rows.map((d) => `<tr data-k="${d.k}"><td>${d.k}</td><td>${d.b}</td>${has(d) ? `<td>${fmt(sum(d.sch))}</td><td>${fmt(sum(d.tea))}</td><td>${fmt(sum(d.stu))}</td><td>${rv(d.r[0])}</td><td>${rv(d.r[1])}</td><td>${rv(d.r[2])}</td>` : '<td colspan="6" style="color:var(--dim)">Tanpa data</td>'}</tr>`).join("")}</tbody>`;
}

export {
  J,
  JC,
  MG,
  MC,
  sum,
  fmt,
  f1,
  has,
  T,
  bars,
  donut,
  ratio,
  mgr,
  scat,
  insights,
  table,
};

const esc = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

// Layer pendidikan dikenali dari nama berkas/layer
export const isEducationLayer = (l) => /pendidikan/i.test(`${l.id} ${l.label}`);

// Rasio pada tabel ada yang bertipe teks (RGM_SLTA) atau berisi karakter kosong; nilai 0 berarti tidak dihitung
const ratioOf = (v) => {
  const x =
    typeof v === "string"
      ? parseFloat(v.replace(/[^\d.,-]/g, "").replace(",", "."))
      : Number(v);
  return Number.isFinite(x) && x > 0 ? x : 0;
};
const rest = (total, parts) => Math.max(0, total - sum(parts));

// Mengubah fitur shapefile (tabel atribut) menjadi baris per kecamatan, mengikuti nama kolom tabel
export function rowsFromGeojson(gj) {
  return gj.features.map(({ properties: p }) => {
    const g = (k) => num(p[k]);
    const smk = g("SMK_NEGERI") + g("SMK_SWASTA");
    const sma = [g("SMAN"), g("SMA_SWASTA"), g("MA"), smk];
    const gSma = [
      g("GURU_SMAN"),
      g("GURU_SMA_S"),
      g("GURU_MA"),
      g("GURU_SMKN") + g("GURU_SMK_S"),
    ];
    const mSma = [
      g("MURID_SMAN"),
      g("MURID_SMA"),
      g("MURID_MA"),
      g("MURID_SMK") + g("MURID_SM_1"),
    ];
    return {
      k: esc(p.WADMKC ?? "-"),
      b: esc(p.WADMKK ?? "-"),
      pt: g("PT"),
      sch: [g("SD"), g("SLTP"), g("SLTA")],
      tea: [g("GURU_SD"), g("GURU_SLTP"), g("GURU_SLTA")],
      stu: [g("MURID_SD"), g("MURID_SLTP"), g("MURID_SLTA")],
      r: [
        ratioOf(p.RGM_SD),
        ratioOf(p.RGM_SLTP),
        ratioOf(p.RGM_SLTA),
        ratioOf(p.R_SMA),
        ratioOf(p.R_SMK),
      ],
      mg: [
        [g("SDN"), g("SD_SWASTA"), g("MI"), 0, 0],
        [g("SMP_NEGERI"), g("SMP_SWASTA"), g("MTS"), 0, 0],
        [...sma, rest(g("SLTA"), [...sma])],
      ],
      gm: [
        [g("GURU_SD_NE"), g("GURU_SD_SW"), g("GURU_MI"), 0, 0],
        [g("GURU_SMPN"), g("GURU_SMP_S"), g("GURU_MTS"), 0, 0],
        [...gSma, rest(g("GURU_SLTA"), gSma)],
      ],
      sm: [
        [g("MURID_SDN"), g("MURID_SWAS"), g("MURID_MI"), 0, 0],
        [g("MURID_SMPN"), g("JUMLAH_MUR"), g("MURID_MTS"), 0, 0],
        [...mSma, rest(g("MURID_SLTA"), mSma)],
      ],
    };
  });
}
