/* =====================================================================
   LAPORAN HTML MANDIRI (bisa dibuka offline dan dicetak ke PDF)
   Semua teks dinamis di-escape; tidak ada skrip di dalam laporan.
   Daftar isi: 1 Escape | 2 Kerangka dokumen | 3 Laporan Quicklook | 4 Laporan Analisis
   ===================================================================== */

/* ---------- 1. ESCAPE ---------- */
export const escapeHtml = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );

// Teks dengan **tebal** dan *miring* sederhana, tetap aman dari HTML
export const richHtml = (s) =>
  escapeHtml(s)
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\*(.+?)\*/g, "<em>$1</em>");

/* ---------- 2. KERANGKA DOKUMEN ---------- */
const CSS = `
:root{color-scheme:light}
*{box-sizing:border-box}
body{margin:0;background:#f4f6f5;color:#16201c;font:14px/1.6 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{max-width:860px;margin:0 auto;padding:36px 28px 60px;background:#fff;min-height:100vh}
h1{margin:0 0 4px;font-size:26px;letter-spacing:-.02em}
h2{margin:30px 0 10px;padding-bottom:6px;border-bottom:2px solid #e0a458;font-size:17px}
.sub{color:#5c6b64;font-size:13px}
.kpis{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin:18px 0}
.kpis div{padding:10px 12px;border:1px solid #dfe5e1;border-radius:8px;background:#f8faf9}
.kpis small{display:block;color:#5c6b64;font-size:11px}
.kpis strong{display:block;margin-top:2px;font-size:20px}
.kpis span{color:#5c6b64;font-size:11px}
ul.find{margin:0;padding-left:20px}
ul.find li{margin:5px 0}
li.warn{color:#8a4b12}
table{width:100%;border-collapse:collapse;margin:8px 0;font-size:13px}
th,td{padding:6px 8px;border-bottom:1px solid #e3e8e5;text-align:left}
th{background:#f1f4f2;font-size:11px;letter-spacing:.04em;text-transform:uppercase;color:#4c5a53}
td.n,th.n{text-align:right;font-variant-numeric:tabular-nums}
.note{margin:10px 0;padding:10px 12px;border-left:3px solid #e0a458;background:#fdf6ea;font-size:13px}
.foot{margin-top:34px;color:#6b7a73;font-size:12px}
@media print{body{background:#fff}main{padding:0}h2{break-after:avoid}table,.kpis div{break-inside:avoid}}
`;

export function reportDocument({ title, subtitle, body }) {
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title><style>${CSS}</style></head><body><main><h1>${escapeHtml(title)}</h1><div class="sub">${escapeHtml(subtitle)}</div>${body}<p class="foot">Dibuat otomatis oleh Strata. Angka berasal dari data yang dimuat saat laporan dibuat; periksa sumber sebelum dipakai untuk keputusan.</p></main></body></html>`;
}

const table = (head, rows) =>
  `<table><thead><tr>${head.map(([h, num]) => `<th${num ? ' class="n"' : ""}>${escapeHtml(h)}</th>`).join("")}</tr></thead><tbody>${rows
    .map(
      (r) =>
        `<tr>${r.map((c, i) => `<td${head[i][1] ? ' class="n"' : ""}>${escapeHtml(c)}</td>`).join("")}</tr>`,
    )
    .join("")}</tbody></table>`;

/* ---------- 3. LAPORAN QUICKLOOK ---------- */
export function quicklookReport(
  q,
  { title = "Quicklook Strata", date = "" } = {},
) {
  const body = [
    `<div class="kpis">${q.kpis.map((k) => `<div><small>${escapeHtml(k.label)}</small><strong>${escapeHtml(k.value)}</strong><span>${escapeHtml(k.hint)}</span></div>`).join("")}</div>`,
    "<h2>Temuan</h2>",
    `<ul class="find">${q.insights.map((i) => `<li class="${i.tone}">${escapeHtml(i.text)}</li>`).join("")}</ul>`,
    q.formations.length
      ? `<h2>Ketebalan formasi rata-rata</h2>${table(
          [
            ["Formasi"],
            ["Rata-rata (m)", true],
            ["Porsi", true],
            ["Jumlah sumur", true],
          ],
          q.formations.map((f) => [
            f.name,
            Math.round(f.avg),
            `${Math.round(f.share)}%`,
            f.wells,
          ]),
        )}`
      : "",
  ].join("");
  return reportDocument({
    title,
    subtitle: date ? `Dibuat ${date}` : "Ringkasan sekilas wilayah dan data",
    body,
  });
}

/* ---------- 4. LAPORAN ANALISIS ---------- */
export function analysisReport({
  res,
  weights,
  total,
  quality,
  sens,
  labels,
  date = "",
}) {
  const wsum = Object.values(weights).reduce((a, b) => a + b, 0) || 1;
  const pctOf = (k) => `${Math.round((weights[k] / wsum) * 100)}%`;
  const f1 = (n) => n.toFixed(1).replace(".", ",");
  const body = [
    `<div class="kpis">
      <div><small>Prioritas tertinggi</small><strong>${escapeHtml(res.scores[0].name)}</strong><span>skor ${f1(res.scores[0].score)} dari 100</span></div>
      <div><small>Konsentrasi murid</small><strong>${res.k50} dari ${res.n}</strong><span>kecamatan = 50% murid, Gini ${f1(res.gini)} (${escapeHtml(labels.gini)})</span></div>
      <div><small>Moran's I</small><strong>${res.moran.I.toFixed(2).replace(".", ",")}</strong><span>p = ${res.moran.p.toFixed(2).replace(".", ",")} (${res.moran.significant ? "nyata" : "tidak nyata"})</span></div>
    </div>`,
    quality ? `<div class="note">${escapeHtml(quality)}</div>` : "",
    "<h2>Ringkasan eksekutif</h2>",
    `<ul class="find">${res.summary.map((s) => `<li>${richHtml(s)}</li>`).join("")}</ul>`,
    `<h2>Peringkat prioritas</h2><p class="sub">Bobot: beban guru ${pctOf("load")}, jumlah murid ${pctOf("scale")}, tanpa SLTA ${pctOf("access")}.</p>`,
    table(
      [
        ["#", true],
        ["Kecamatan"],
        ["Skor", true],
        ["Murid/guru", true],
        ["Murid", true],
        ["Kuadran"],
      ],
      res.scores
        .slice(0, 15)
        .map((d, i) => [
          i + 1,
          d.name,
          f1(d.score),
          f1(d.load),
          Math.round(d.total),
          res.quads[d.id],
        ]),
    ),
    sens
      ? `<h2>Ketahanan peringkat terhadap bobot</h2><p class="sub">Peringkat tiap kecamatan di ${sens.presets.length} skema bobot. Angka kecil = prioritas tinggi.</p>${table(
          [
            ["Kecamatan"],
            ...sens.presets.map((p) => [p.label, true]),
            ["Di 3 besar", true],
          ],
          sens.rows
            .slice(0, 12)
            .map((r) => [
              r.name,
              ...r.ranks,
              `${r.top3} dari ${sens.presets.length}`,
            ]),
        )}${
          sens.robust.length
            ? `<div class="note">Selalu di 3 besar pada semua skema: <strong>${sens.robust.map((r) => escapeHtml(r.name)).join(", ")}</strong>. Ini temuan yang paling kokoh.</div>`
            : ""
        }`
      : "",
    `<h2>Metode dan batasan</h2><p>Indeks prioritas adalah penjumlahan berbobot (SAW) dari tiga kriteria yang dinormalkan 0 sampai 1: rata-rata murid per guru, jumlah murid, dan ketiadaan SLTA. Moran's I memakai bobot invers jarak antar titik pusat kecamatan dan uji permutasi 999 kali. Dengan ${res.n} kecamatan${total ? ` dari ${total}` : ""}, daya uji statistik terbatas; gunakan sebagai penyaring awal, bukan penentu keputusan.</p>`,
  ].join("");
  return reportDocument({
    title: "Analisis Pendidikan Namori",
    subtitle: date
      ? `Dibuat ${date}`
      : "Prioritas, pola spasial, dan konsentrasi antar kecamatan",
    body,
  });
}
