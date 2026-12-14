import { useEffect, useMemo, useRef, useState } from "react";
import {
  bars,
  donut,
  ratio,
  mgr,
  scat,
  insights,
  table,
  sum,
  fmt,
  f1,
  has,
  J,
  JC,
  MG,
  MC,
  isEducationLayer,
  rowsFromGeojson,
} from "../lib/educationCharts.js";
import { toast } from "../lib/toast.js";
import "./education.css";

const Legend = ({ names, colors }) => (
  <div className="edu-leg">
    {names.map((n, i) => (
      <span key={n}>
        <i style={{ background: colors[i] }} />
        {n}
      </span>
    ))}
  </div>
);

// Dasbor Pendidikan: membaca tabel atribut dari layer shapefile "Pendidikan Namori" yang sudah dimuat peta
export default function EducationModal({ spatial, onClose }) {
  const layer = spatial.layers.find(isEducationLayer);
  const state = layer ? spatial.states[layer.id] : null;
  const rows = useMemo(
    () =>
      state?.status === "ready" ? rowsFromGeojson(state.data.geojson) : [],
    [state],
  );
  const [kab, setKab] = useState("Semua");
  const [sort, setSort] = useState({ key: "stu", dir: -1 });
  const root = useRef(null);
  const tip = useRef(null);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Layer tidak dimuat saat halaman dibuka; dasbor ini memintanya dimuat begitu dibuka
  useEffect(() => {
    if (layer) spatial.show(layer.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layer?.id]);

  const kabs = useMemo(
    () => ["Semua", ...new Set(rows.map((d) => d.b))],
    [rows],
  );
  const S = useMemo(
    () => rows.filter((d) => kab === "Semua" || d.b === kab),
    [rows, kab],
  );
  const html = useMemo(
    () => ({
      stu: bars(S),
      don: donut(S),
      rat: ratio(S),
      ratB: ratio(S, [3, 4], ["SMA", "SMK"], ["#4f7cb5", "#3f8f7a"]),
      mgr: mgr(S, "mg", "sekolah"),
      gur: mgr(S, "gm", "guru"),
      mur: mgr(S, "sm", "murid"),
      sc: scat(S),
      ins: insights(S),
      tb: table(S, sort.key, sort.dir),
    }),
    [S, sort],
  );

  const ts = sum(S.map((d) => sum(d.sch)));
  const tg = sum(S.map((d) => sum(d.tea)));
  const tm = sum(S.map((d) => sum(d.stu)));
  const okCount = S.filter(has).length;

  const highlight = (key) =>
    root.current
      ?.querySelectorAll("g[data-k]")
      .forEach((g) => g.classList.toggle("dim", !!key && g.dataset.k !== key));
  const onOver = (e) => {
    const t = e.target.closest("[data-tip]");
    tip.current.style.display = t ? "block" : "none";
    if (t) tip.current.textContent = t.dataset.tip;
    highlight(e.target.closest("[data-k]")?.dataset.k ?? null);
  };
  const onMove = (e) => {
    const el = tip.current;
    el.style.left = `${Math.min(e.clientX + 14, window.innerWidth - el.offsetWidth - 8)}px`;
    el.style.top = `${e.clientY + 14}px`;
  };
  const onLeave = () => {
    tip.current.style.display = "none";
    highlight(null);
  };
  const onClick = (e) => {
    const th = e.target.closest("th[data-s]");
    if (!th) return;
    const key = th.dataset.s;
    setSort((s) => ({
      key,
      dir: s.key === key ? -s.dir : key === "k" || key === "b" ? 1 : -1,
    }));
  };

  // Ekspor tabel kecamatan (wilayah yang sedang dipilih) ke CSV; BOM agar Excel membaca UTF-8
  const downloadCsv = () => {
    const plain = (s) =>
      String(s)
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&amp;/g, "&");
    const q = (v) => `"${String(v).replace(/"/g, '""')}"`;
    const head = [
      "Kecamatan",
      "Kabupaten",
      "Sekolah SD",
      "Sekolah SMP",
      "Sekolah SLTA",
      "Guru SD",
      "Guru SMP",
      "Guru SLTA",
      "Murid SD",
      "Murid SMP",
      "Murid SLTA",
      "Rasio SD",
      "Rasio SMP",
      "Rasio SLTA",
      "Perguruan tinggi",
    ];
    const lines = [
      head,
      ...S.map((d) => [
        plain(d.k),
        plain(d.b),
        ...d.sch,
        ...d.tea,
        ...d.stu,
        d.r[0],
        d.r[1],
        d.r[2],
        d.pt,
      ]),
    ];
    const blob = new Blob(
      ["\uFEFF", lines.map((l) => l.map(q).join(",")).join("\n")],
      { type: "text/csv;charset=utf-8" },
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `pendidikan-namori-${kab.toLowerCase().replace(/\W+/g, "-")}.csv`;
    a.click();
    toast(`${S.length} kecamatan diekspor ke CSV`, "success");
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  let body;
  if (!layer) {
    body = (
      <p className="edu-empty">
        Layer <strong>Pendidikan Namori</strong> belum ada. Salin berkas
        shapefile-nya ke <code>public/data</code>, jalankan{" "}
        <code>npm run manifest</code>, lalu muat ulang.
      </p>
    );
  } else if (!state || state.status === "loading") {
    body = <p className="edu-empty">Memuat tabel atribut…</p>;
  } else if (state.status === "error") {
    body = <p className="edu-empty">Layer gagal dimuat: {state.error}</p>;
  } else if (
    !rows.length ||
    !("MURID_SD" in (state.data.geojson.features[0]?.properties ?? {}))
  ) {
    body = (
      <p className="edu-empty">
        Tabel atribut layer ini tidak memiliki kolom pendidikan yang dikenali
        (misalnya <code>MURID_SD</code>, <code>GURU_SD</code>).
      </p>
    );
  } else {
    body = (
      <>
        <div className="edu-bar">
          <div className="edu-seg" role="group" aria-label="Filter kabupaten">
            {kabs.map((k) => (
              <button
                key={k}
                type="button"
                className={kab === k ? "on" : ""}
                aria-pressed={kab === k}
                onClick={() => setKab(k)}
              >
                {k}
              </button>
            ))}
          </div>
          <span>{S.length} kecamatan</span>
        </div>
        <div className="edu-kpi">
          {[
            ["Satuan pendidikan", fmt(ts)],
            ["Guru", fmt(tg)],
            ["Murid", fmt(tm)],
            ["Perguruan tinggi", fmt(sum(S.map((d) => d.pt)))],
            ["Murid per guru (total)", tg ? f1(tm / tg) : "-"],
            ["Rata-rata murid/kecamatan", okCount ? fmt(tm / okCount) : "-"],
          ].map(([l, v]) => (
            <div key={l}>
              <small>{l}</small>
              <strong>{v}</strong>
            </div>
          ))}
        </div>
        <div className="edu-grid">
          <section className="edu-card c7">
            <h4>Jumlah murid per kecamatan</h4>
            <p>Bertumpuk menurut jenjang, urut dari terbanyak</p>
            <div dangerouslySetInnerHTML={{ __html: html.stu }} />
            <Legend names={J} colors={JC} />
          </section>
          <section className="edu-card c5">
            <h4>Komposisi murid menurut jenjang</h4>
            <p>Proporsi dari wilayah yang dipilih</p>
            <div dangerouslySetInnerHTML={{ __html: html.don }} />
          </section>
          <section className="edu-card c4">
            <h4>Sekolah menurut pengelola</h4>
            <p>Satuan pendidikan per jenjang</p>
            <div dangerouslySetInnerHTML={{ __html: html.mgr }} />
            <Legend names={MG} colors={MC} />
          </section>
          <section className="edu-card c4">
            <h4>Guru menurut pengelola</h4>
            <p>Jumlah guru per jenjang</p>
            <div dangerouslySetInnerHTML={{ __html: html.gur }} />
            <Legend names={MG} colors={MC} />
          </section>
          <section className="edu-card c4">
            <h4>Murid menurut pengelola</h4>
            <p>Jumlah murid per jenjang</p>
            <div dangerouslySetInnerHTML={{ __html: html.mur }} />
            <Legend names={MG} colors={MC} />
          </section>
          <section className="edu-card c7">
            <h4>Rasio murid per guru: SD, SMP, SLTA</h4>
            <p>Dari kolom RGM_SD, RGM_SLTP, RGM_SLTA pada tabel</p>
            <div dangerouslySetInnerHTML={{ __html: html.rat }} />
            <Legend names={J} colors={JC} />
          </section>
          <section className="edu-card c5">
            <h4>Rasio SMA dan SMK</h4>
            <p>Dari kolom R_SMA dan R_SMK pada tabel</p>
            <div dangerouslySetInnerHTML={{ __html: html.ratB }} />
            <Legend names={["SMA", "SMK"]} colors={["#4f7cb5", "#3f8f7a"]} />
          </section>
          <section className="edu-card c7">
            <h4>Guru dan murid</h4>
            <p>
              Ukuran titik menurut jumlah sekolah, garis tren regresi linear
            </p>
            <div dangerouslySetInnerHTML={{ __html: html.sc }} />
          </section>
          <section className="edu-card c5">
            <h4>Temuan utama</h4>
            <p>Dihitung otomatis dari wilayah yang dipilih</p>
            <ul
              className="edu-ins"
              dangerouslySetInnerHTML={{ __html: html.ins }}
            />
          </section>
          <section className="edu-card">
            <h4>Tabel kecamatan</h4>
            <p>Klik judul kolom untuk mengurutkan</p>
            <div className="edu-scroll">
              <table dangerouslySetInnerHTML={{ __html: html.tb }} />
            </div>
          </section>
        </div>
        <p className="edu-foot">
          Sumber: tabel atribut layer Pendidikan Namori; rasio memakai kolom
          RGM_* dan R_* dari tabel (murid per guru), nilai 0 berarti tidak
          dihitung dan tidak digambar. Murid SMP swasta dibaca dari JUMLAH_MUR,
          dan murid SMK swasta dari MURID_SM_1, karena dengan itulah total murid
          SLTP dan SLTA cocok. "Tidak terperinci" adalah selisih total SLTA
          dengan kolom SMA, SMK, dan MA, karena kolom SMA swasta dan SMK pada
          jumlah sekolah bernilai 0. Kecamatan yang semua kolomnya 0 ditandai
          tanpa data.
        </p>
      </>
    );
  }

  return (
    <div
      className="modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Dasbor pendidikan"
    >
      <div className="modal edu-modal edu">
        <div className="modal-head">
          <div>
            <h3>Pendidikan Namori</h3>
            <div className="edu-sub">
              Perbandingan sekolah, guru, dan murid antar kecamatan
            </div>
          </div>
          <div className="edu-actions">
            {S.length > 0 && (
              <button type="button" onClick={downloadCsv}>
                Unduh CSV
              </button>
            )}
            {layer && (
              <button
                type="button"
                onClick={() => {
                  spatial.zoomTo(layer.id);
                  onClose();
                }}
              >
                Lihat di peta
              </button>
            )}
            <button onClick={onClose}>Tutup</button>
          </div>
        </div>
        <div
          className="edu-body"
          ref={root}
          onMouseOver={onOver}
          onMouseMove={onMove}
          onMouseLeave={onLeave}
          onClick={onClick}
        >
          {body}
        </div>
        <div className="edu-tip" ref={tip} role="tooltip" />
      </div>
    </div>
  );
}
