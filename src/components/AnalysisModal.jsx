import { useEffect, useMemo, useState } from "react";
import {
  rowsFromGeojson,
  isEducationLayer,
  fmt,
  f1,
} from "../lib/educationCharts.js";
import { prepare, analyze, DEFAULT_WEIGHTS } from "../lib/educationAnalysis.js";
import "./analysis.css";

/* ==========================================================================
   Analisis pendidikan: ringkasan eksekutif, indeks prioritas berbobot (bisa diatur),
   kuadran, konsentrasi, dan autokorelasi spasial (Moran's I).
   Bagian: 1 Utilitas | 2 Grafik | 3 Dialog
   ========================================================================== */

/* ---------- 1. UTILITAS ---------- */
const QC = {
  "Besar & padat": "#d9674f",
  "Kecil & padat": "#d98e3f",
  "Besar & lega": "#4f7cb5",
  "Kecil & lega": "#3f8f7a",
};
const PC = { load: "#d9674f", scale: "#4f7cb5", access: "#8a6fb5" };
const WL = { load: "Beban guru", scale: "Jumlah murid", access: "Tanpa SLTA" };
const esc = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const rich = (s) =>
  esc(s)
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\*(.+?)\*/g, "<em>$1</em>");
const nf = (n, d = 2) => n.toFixed(d).replace(".", ",");

/* ---------- 2. GRAFIK ---------- */
function Quadrant({ data, res }) {
  const W = 520,
    H = 330,
    L = 50,
    B = 36,
    R = 16,
    T = 14;
  const mx = Math.max(...data.map((d) => d.total)) * 1.08;
  const lo = Math.min(...data.map((d) => d.load)) * 0.9,
    hi = Math.max(...data.map((d) => d.load)) * 1.06;
  const X = (v) => L + (v / mx) * (W - L - R),
    Y = (v) => H - B - ((v - lo) / (hi - lo)) * (H - B - T);
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label="Kuadran jumlah murid dan beban guru"
    >
      <rect
        x={X(res.medX)}
        y={T}
        width={W - R - X(res.medX)}
        height={Y(res.medY) - T}
        fill={QC["Besar & padat"]}
        opacity=".07"
      />
      <line
        x1={X(res.medX)}
        x2={X(res.medX)}
        y1={T}
        y2={H - B}
        className="ana-med"
      />
      <line
        x1={L}
        x2={W - R}
        y1={Y(res.medY)}
        y2={Y(res.medY)}
        className="ana-med"
      />
      {[0, 0.5, 1].map((f) => (
        <text
          key={f}
          className="ana-ax"
          x={X(mx * f)}
          y={H - B + 14}
          textAnchor="middle"
        >
          {fmt(mx * f)}
        </text>
      ))}
      {[0, 0.5, 1].map((f) => {
        const v = lo + (hi - lo) * f;
        return (
          <text
            key={f}
            className="ana-ax"
            x={L - 6}
            y={Y(v) + 3}
            textAnchor="end"
          >
            {f1(v)}
          </text>
        );
      })}
      <text className="ana-ax" x={(L + W) / 2} y={H - 4} textAnchor="middle">
        Jumlah murid
      </text>
      <text
        className="ana-ax"
        transform={`translate(11 ${H / 2}) rotate(-90)`}
        textAnchor="middle"
      >
        Murid per guru (rata-rata)
      </text>
      <text className="ana-q" x={W - R - 4} y={T + 12} textAnchor="end">
        Besar &amp; padat
      </text>
      <text className="ana-q" x={L + 4} y={T + 12}>
        Kecil &amp; padat
      </text>
      <text className="ana-q" x={W - R - 4} y={H - B - 6} textAnchor="end">
        Besar &amp; lega
      </text>
      <text className="ana-q" x={L + 4} y={H - B - 6}>
        Kecil &amp; lega
      </text>
      {data.map((d) => (
        <g key={d.id}>
          <circle
            cx={X(d.total)}
            cy={Y(d.load)}
            r="5.5"
            fill={QC[res.quads[d.id]]}
            fillOpacity=".85"
            stroke="var(--panel2)"
            strokeWidth="1.5"
          >
            <title>{`${d.name}: ${fmt(d.total)} murid, ${f1(d.load)} murid per guru (${res.quads[d.id]})`}</title>
          </circle>
          <text className="ana-pt" x={X(d.total) + 8} y={Y(d.load) + 3}>
            {d.name}
          </text>
        </g>
      ))}
    </svg>
  );
}

function Concentration({ data, res }) {
  const W = 300,
    H = 240,
    L = 36,
    B = 30,
    R = 10,
    T = 10,
    tot = data.reduce((s, d) => s + d.total, 0);
  const desc = [...data].sort((a, b) => b.total - a.total);
  let c = 0;
  const pts = [
    [0, 0],
    ...desc.map((d, i) => {
      c += d.total;
      return [(i + 1) / desc.length, c / tot];
    }),
  ];
  const X = (v) => L + v * (W - L - R),
    Y = (v) => H - B - v * (H - B - T);
  const line = pts.map(([x, y]) => `${X(x)},${Y(y)}`).join(" ");
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label="Kurva konsentrasi murid"
    >
      {[0, 0.5, 1].map((f) => (
        <g key={f}>
          <line className="ana-grid" x1={L} x2={W - R} y1={Y(f)} y2={Y(f)} />
          <text className="ana-ax" x={L - 5} y={Y(f) + 3} textAnchor="end">
            {f * 100}%
          </text>
          <text className="ana-ax" x={X(f)} y={H - B + 13} textAnchor="middle">
            {f * 100}%
          </text>
        </g>
      ))}
      <line x1={X(0)} y1={Y(0)} x2={X(1)} y2={Y(1)} className="ana-med" />
      <polygon
        points={`${X(0)},${Y(0)} ${line} ${X(1)},${Y(0)}`}
        fill="var(--accent)"
        opacity=".12"
      />
      <polyline
        points={line}
        fill="none"
        stroke="var(--accent)"
        strokeWidth="2"
      />
      <line
        x1={X(res.k50 / desc.length)}
        x2={X(res.k50 / desc.length)}
        y1={Y(0)}
        y2={Y(pts[res.k50][1])}
        className="ana-med"
      />
      <circle
        cx={X(res.k50 / desc.length)}
        cy={Y(pts[res.k50][1])}
        r="5"
        fill="var(--accent)"
      >
        <title>{`${res.k50} kecamatan terbesar menampung ${f1(pts[res.k50][1] * 100)}% murid`}</title>
      </circle>
      <text className="ana-ax" x={(L + W) / 2} y={H - 3} textAnchor="middle">
        Persentase kecamatan (terbesar lebih dulu)
      </text>
    </svg>
  );
}

function MoranHist({ m }) {
  const W = 520,
    H = 190,
    L = 12,
    B = 28,
    R = 12,
    T = 12,
    BIN = 26;
  const lo = Math.min(...m.dist, m.I) - 0.02,
    hi = Math.max(...m.dist, m.I) + 0.02,
    w = (hi - lo) / BIN;
  const bins = Array(BIN).fill(0);
  m.dist.forEach((v) => {
    bins[Math.min(BIN - 1, Math.floor((v - lo) / w))] += 1;
  });
  const mx = Math.max(...bins),
    X = (v) => L + ((v - lo) / (hi - lo)) * (W - L - R),
    bh = H - B - T;
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label="Distribusi Moran's I hasil permutasi"
    >
      {bins.map((n, i) => (
        <rect
          key={i}
          x={L + (i * (W - L - R)) / BIN + 1}
          y={H - B - (n / mx) * bh}
          width={(W - L - R) / BIN - 2}
          height={(n / mx) * bh}
          rx="2"
          fill="var(--ink-mute)"
          opacity=".5"
        >
          <title>{`${n} dari ${m.dist.length} permutasi`}</title>
        </rect>
      ))}
      <line x1={X(m.E)} x2={X(m.E)} y1={T} y2={H - B} className="ana-med" />
      <line
        x1={X(m.I)}
        x2={X(m.I)}
        y1={T}
        y2={H - B}
        stroke="var(--accent)"
        strokeWidth="2.5"
      />
      <text
        className="ana-ax"
        x={X(m.I)}
        y={T + 8}
        textAnchor={X(m.I) > W / 2 ? "end" : "start"}
        dx={X(m.I) > W / 2 ? -6 : 6}
      >
        Teramati {nf(m.I)}
      </text>
      <text className="ana-ax" x={X(m.E)} y={H - B + 13} textAnchor="middle">
        Harapan acak {nf(m.E)}
      </text>
      <text className="ana-ax" x={W / 2} y={H - 2} textAnchor="middle">
        Moran's I dari {m.dist.length} pengacakan lokasi
      </text>
    </svg>
  );
}

/* ---------- 3. DIALOG ---------- */
// Panduan membaca: setiap angka statistik diterjemahkan ke bahasa awam,
// lengkap dengan batas tafsirnya. Ambang kualitatif dinyatakan terbuka.
function strength(r) {
  const a = Math.abs(r);
  return a >= 0.7 ? "kuat" : a >= 0.4 ? "sedang" : "lemah";
}
function ReadingGuide({ res }) {
  const I = res.moran.I;
  const g = res.gini;
  const r = res.pearson;
  return (
    <details className="ana-card ana-wide ana-guide">
      <summary>
        <h4>Cara membaca angka di atas</h4>
        <span>
          Penjelasan awam untuk setiap ukuran, beserta batas tafsirnya
        </span>
      </summary>
      <dl>
        <div>
          <dt>Indeks prioritas</dt>
          <dd>
            Skor 0 sampai 100 yang membandingkan kecamatan satu sama lain
            menurut bobot yang Anda atur (beban rasio murid per guru, jumlah
            murid, ketiadaan SLTA). {res.scores[0].name} di urutan teratas
            berarti paling tinggi dibanding kecamatan lain, bukan berarti
            kondisinya buruk secara mutlak. Ubah bobot untuk melihat apakah
            urutannya stabil.
          </dd>
        </div>
        <div>
          <dt>Moran&apos;s I = {nf(I)}</dt>
          <dd>
            Mengukur apakah kecamatan yang berdekatan cenderung punya beban guru
            (rata-rata murid per guru) yang mirip. Positif berarti mengelompok,
            mendekati 0 berarti acak, negatif berarti berselang-seling. Dengan p
            = {nf(res.moran.p)}{" "}
            {res.moran.significant
              ? "(di bawah 0,05), pola ini kecil kemungkinannya muncul secara kebetulan."
              : "(0,05 atau lebih), pola ini masih mungkin muncul secara kebetulan, jadi jangan dibaca sebagai pengelompokan nyata."}{" "}
            Nilai p berasal dari 999 kali pengacakan lokasi.
          </dd>
        </div>
        <div>
          <dt>Gini = {nf(g)}</dt>
          <dd>
            0 berarti murid tersebar rata di semua kecamatan, 1 berarti
            terkumpul di satu kecamatan. Nilai ini tergolong{" "}
            {g < 0.2 ? "rendah" : g < 0.4 ? "sedang" : "tinggi"} (ambang yang
            dipakai: di bawah 0,2 rendah, 0,2 sampai 0,4 sedang, di atas 0,4
            tinggi). Sebagian besar ketimpangan wajar mengikuti jumlah penduduk.
          </dd>
        </div>
        <div>
          <dt>Korelasi r = {nf(r)}</dt>
          <dd>
            Seberapa sejalan jumlah guru dengan jumlah murid antar kecamatan.
            Hubungan ini {strength(r)} ({r >= 0 ? "searah" : "berlawanan arah"};
            ambang: |r| 0,7 ke atas kuat, 0,4 sampai 0,7 sedang). Korelasi tidak
            menunjukkan sebab-akibat.
          </dd>
        </div>
        <div>
          <dt>Batas data</dt>
          <dd>
            Semua angka adalah agregat per kecamatan dari layer Pendidikan
            Namori. Data tidak memuat lokasi sekolah, kualitas, atau jarak
            tempuh, sehingga analisis ini tidak mengukur aksesibilitas.
          </dd>
        </div>
      </dl>
    </details>
  );
}

export default function AnalysisModal({ spatial, onClose }) {
  const layer = spatial.layers.find(isEducationLayer);
  const state = layer ? spatial.states[layer.id] : null;
  const [weights, setWeights] = useState(DEFAULT_WEIGHTS);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Layer dimuat saat dibutuhkan, bukan saat halaman dibuka
  useEffect(() => {
    if (layer)
      spatial.show(
        layer.id,
      ); /* eslint-disable-next-line react-hooks/exhaustive-deps */
  }, [layer?.id]);

  const data = useMemo(
    () =>
      state?.status === "ready"
        ? prepare(
            rowsFromGeojson(state.data.geojson),
            state.data.geojson.features,
          )
        : [],
    [state],
  );
  const res = useMemo(
    () => (data.length > 3 ? analyze(data, weights) : null),
    [data, weights],
  );
  const wsum = Object.values(weights).reduce((a, b) => a + b, 0) || 1;

  const focus = (d) => {
    onClose();
    setTimeout(
      () =>
        window.dispatchEvent(
          new CustomEvent("strata:focus-kecamatan", {
            detail: { index: d.id },
          }),
        ),
      80,
    );
  };

  let body;
  if (!layer)
    body = (
      <p className="ana-empty">
        Layer <strong>Pendidikan Namori</strong> belum ada di{" "}
        <code>public/data</code>.
      </p>
    );
  else if (!state || state.status === "loading")
    body = <p className="ana-empty">Memuat tabel atribut…</p>;
  else if (state.status === "error")
    body = <p className="ana-empty">Layer gagal dimuat: {state.error}</p>;
  else if (!res)
    body = (
      <p className="ana-empty">
        Data kecamatan berisi kurang dari empat wilayah, analisis tidak
        bermakna.
      </p>
    );
  else {
    const top = res.scores[0];
    body = (
      <>
        <div className="ana-kpis">
          <div>
            <small>Prioritas tertinggi</small>
            <strong>{top.name}</strong>
            <span>skor {f1(top.score)} dari 100</span>
          </div>
          <div>
            <small>Konsentrasi murid</small>
            <strong>
              {res.k50} dari {res.n}
            </strong>
            <span>kecamatan = 50% murid, Gini {nf(res.gini)}</span>
          </div>
          <div>
            <small>Pola spasial (Moran's I)</small>
            <strong>{nf(res.moran.I)}</strong>
            <span>
              {res.moran.significant ? "nyata" : "tidak nyata"}, p ={" "}
              {nf(res.moran.p)}
            </span>
          </div>
          <div>
            <small>Korelasi guru dan murid</small>
            <strong>r = {nf(res.pearson)}</strong>
            <span>{res.n} kecamatan berdata</span>
          </div>
        </div>

        <section className="ana-card ana-wide">
          <h4>Ringkasan eksekutif</h4>
          <ul className="ana-sum">
            {res.summary.map((s) => (
              <li key={s} dangerouslySetInnerHTML={{ __html: rich(s) }} />
            ))}
          </ul>
        </section>

        <ReadingGuide res={res} />

        <div className="ana-grid-2">
          <section className="ana-card ana-c7">
            <h4>Indeks prioritas</h4>
            <p>
              Atur bobot kriteria; peringkat dihitung ulang seketika. Klik baris
              untuk melihat kecamatan di peta.
            </p>
            <div className="ana-w">
              {Object.keys(weights).map((k) => (
                <label key={k}>
                  <span>
                    <i style={{ background: PC[k] }} />
                    {WL[k]}
                  </span>
                  <input
                    type="range"
                    min="0"
                    max="100"
                    step="5"
                    value={weights[k]}
                    onChange={(e) =>
                      setWeights((w) => ({ ...w, [k]: Number(e.target.value) }))
                    }
                    aria-label={`Bobot ${WL[k]}`}
                  />
                  <output>{Math.round((weights[k] / wsum) * 100)}%</output>
                </label>
              ))}
              <button type="button" onClick={() => setWeights(DEFAULT_WEIGHTS)}>
                Atur ulang
              </button>
            </div>
            <div className="ana-scroll">
              <table className="ana-tb">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Kecamatan</th>
                    <th>Skor</th>
                    <th />
                    <th>Murid/guru</th>
                    <th>Murid</th>
                  </tr>
                </thead>
                <tbody>
                  {res.scores.map((d, i) => (
                    <tr
                      key={d.id}
                      onClick={() => focus(d)}
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") focus(d);
                      }}
                    >
                      <td>{i + 1}</td>
                      <td>{d.name}</td>
                      <td>
                        <b>{f1(d.score)}</b>
                      </td>
                      <td>
                        <span
                          className="ana-bar"
                          title={`${WL.load} ${f1(d.parts.load)} + ${WL.scale} ${f1(d.parts.scale)} + ${WL.access} ${f1(d.parts.access)}`}
                        >
                          {Object.keys(PC).map((k) => (
                            <u
                              key={k}
                              style={{
                                width: `${d.parts[k]}%`,
                                background: PC[k],
                              }}
                            />
                          ))}
                        </span>
                      </td>
                      <td>{f1(d.load)}</td>
                      <td>{fmt(d.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="ana-card ana-c5">
            <h4>Kuadran: ukuran dan beban</h4>
            <p>Garis putus = median. Kuadran kanan atas paling mendesak.</p>
            <Quadrant data={data} res={res} />
          </section>

          <section className="ana-card ana-c5">
            <h4>Konsentrasi murid</h4>
            <p>Makin melengkung dari diagonal, makin terpusat.</p>
            <Concentration data={data} res={res} />
          </section>

          <section className="ana-card ana-c7">
            <h4>Autokorelasi spasial beban guru</h4>
            <p>
              Moran's I {nf(res.moran.I)} dibanding harapan acak{" "}
              {nf(res.moran.E)}. Hasil: <strong>{res.moran.label}</strong> (p ={" "}
              {nf(res.moran.p)}).
            </p>
            <MoranHist m={res.moran} />
          </section>
        </div>

        <p className="ana-foot">
          Metode: indeks prioritas = penjumlahan berbobot (SAW) dari tiga
          kriteria yang dinormalkan 0 sampai 1: rata-rata murid per guru (SD,
          SMP, SLTA yang tercatat), jumlah murid, dan ketiadaan SLTA. Bobot awal
          50/30/20 adalah asumsi awal dan dapat diubah. Moran's I memakai bobot
          invers jarak antar titik pusat kecamatan dan uji permutasi 999 kali.
          Dengan {res.n} kecamatan, uji statistik berdaya terbatas; gunakan
          sebagai penyaring awal, bukan penentu keputusan.
        </p>
      </>
    );
  }

  return (
    <div
      className="modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Analisis pendidikan"
    >
      <div className="modal ana-modal">
        <div className="modal-head">
          <div>
            <h3>Analisis pendidikan</h3>
            <div className="ana-sub">
              Prioritas, pola spasial, dan konsentrasi antar kecamatan
            </div>
          </div>
          <button onClick={onClose}>Tutup</button>
        </div>
        <div className="ana-body">{body}</div>
      </div>
    </div>
  );
}
