import { useEffect, useMemo, useRef, useState } from "react";
import { GEOMETRY_LABEL, formatBytes } from "../lib/spatialData.js";
import { profile, catChart, histChart, fmt } from "../lib/dataCharts.js";
import { isEducationLayer } from "../lib/educationCharts.js";
import LegendSymbol from "./LegendSymbol.jsx";
import "./explorer.css";

const scalar = (props) =>
  Object.fromEntries(
    Object.entries(props ?? {}).filter(
      ([, v]) => v == null || typeof v !== "object",
    ),
  );
const yearOf = (d) => {
  const y = new Date(d).getFullYear();
  return Number.isFinite(y) ? y : null;
};
const FIELD_PAGE = 12;
const BAR_MAX = 12;
const geoLabel = (g) => GEOMETRY_LABEL[g] ?? GEOMETRY_LABEL.unknown;

const STATUS = {
  ready: ["ok", "Siap"],
  loading: ["busy", "Memuat"],
  error: ["err", "Gagal"],
  idle: ["idle", "Belum dimuat"],
};
const statusOf = (d) => STATUS[d.status] ?? STATUS.idle;

const iconProps = {
  width: 18,
  height: 18,
  viewBox: "0 0 18 18",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.6,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
};

// Penjelajah Data: ringkasan dan grafik otomatis untuk semua data yang dimuat dari public/data
export default function DataExplorer({
  wells,
  blocks,
  sites,
  spatial,
  onOpenEducation,
  onClose,
}) {
  const [sel, setSel] = useState("ringkasan");
  const [all, setAll] = useState(false);
  const [q, setQ] = useState("");
  const [kind, setKind] = useState("all");
  const [fq, setFq] = useState("");
  const root = useRef(null);
  const tip = useRef(null);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const datasets = useMemo(() => {
    const core = [
      {
        id: "core-wells",
        core: true,
        label: "Sumur",
        geometry: "point",
        source: "wells.geojson",
        status: "ready",
        rows: wells.map((w) => ({
          Status: w.status === "active" ? "Produktif" : "Kering",
          "Kedalaman (m)": w.depth,
          "Tahun bor": yearOf(w.spudDate),
          "Jumlah formasi": w.tops.length,
        })),
      },
      {
        id: "core-blocks",
        core: true,
        label: "Blok kerja",
        geometry: "polygon",
        source: "block.geojson",
        status: "ready",
        rows: blocks.map((f) => scalar(f.properties)),
      },
      {
        id: "core-sites",
        core: true,
        label: "Site",
        geometry: "polygon",
        source: "sites.geojson",
        status: "ready",
        rows: sites.map((f) => ({
          ...scalar(f.properties),
          "Jumlah sumur": f.properties.well_ids?.length ?? 0,
        })),
      },
    ];
    const extra = spatial.layers.map((l) => {
      const st = spatial.states[l.id];
      const ready = st?.status === "ready";
      return {
        id: l.id,
        label: l.label,
        geometry: l.geometry,
        size: l.size,
        source: l.dir ? `${l.dir}/${l.name}` : l.name,
        status: ready ? "ready" : (st?.status ?? "idle"),
        error: st?.error,
        rows: ready
          ? st.data.geojson.features.map((f) => f.properties ?? {})
          : [],
        layer: l,
      };
    });
    return [...core, ...extra].map((d) => ({ ...d, count: d.rows.length }));
  }, [wells, blocks, sites, spatial.layers, spatial.states]);

  const current = datasets.find((d) => d.id === sel) ?? null;
  const prof = useMemo(
    () => (current?.status === "ready" ? profile(current.rows) : null),
    [current],
  );

  const needle = q.trim().toLowerCase();
  const matches = (d) =>
    !needle ||
    d.label.toLowerCase().includes(needle) ||
    d.source.toLowerCase().includes(needle);
  const coreList = datasets.filter((d) => d.core && matches(d));
  const layerList = datasets.filter((d) => !d.core && matches(d));

  const totalObjects = datasets.reduce((s, d) => s + d.count, 0);

  const bars = useMemo(() => {
    const list = datasets
      .filter((d) => d.count)
      .sort((a, b) => b.count - a.count);
    const top = list.slice(0, BAR_MAX);
    const rest = list.slice(BAR_MAX).reduce((s, d) => s + d.count, 0);
    return { top, rest, max: Math.max(1, ...top.map((d) => d.count), rest) };
  }, [datasets]);

  const geoSummary = useMemo(() => {
    const m = new Map();
    datasets.forEach((d) => {
      const g = d.geometry ?? "unknown";
      const e = m.get(g) ?? { n: 0, obj: 0 };
      m.set(g, { n: e.n + 1, obj: e.obj + d.count });
    });
    return [...m].sort((a, b) => b[1].obj - a[1].obj);
  }, [datasets]);

  const fields = useMemo(() => {
    if (!prof) return [];
    const needleF = fq.trim().toLowerCase();
    return prof.fields.filter(
      (f) =>
        (kind === "all" || f.type === kind) &&
        (!needleF || f.name.toLowerCase().includes(needleF)),
    );
  }, [prof, kind, fq]);
  const visible = all ? fields : fields.slice(0, FIELD_PAGE);
  const nNum = prof ? prof.fields.filter((f) => f.type === "num").length : 0;
  const nCat = prof ? prof.fields.length - nNum : 0;

  const show = (key) => {
    setSel(key);
    setAll(false);
    setKind("all");
    setFq("");
    root.current?.scrollTo({ top: 0 });
  };
  const onOver = (e) => {
    const t = e.target.closest("[data-tip]");
    tip.current.style.display = t ? "block" : "none";
    if (t) tip.current.textContent = t.dataset.tip;
  };
  const onMove = (e) => {
    const el = tip.current;
    el.style.left = `${Math.min(e.clientX + 14, window.innerWidth - el.offsetWidth - 8)}px`;
    el.style.top = `${e.clientY + 14}px`;
  };

  const tail = (d) => {
    if (d.status === "ready") return <em>{fmt(d.count)}</em>;
    if (d.status === "loading")
      return <span className="dx-spin" role="status" aria-label="Memuat" />;
    if (d.status === "error")
      return (
        <span className="dx-dot" title={d.error} aria-label="Gagal dimuat" />
      );
    return (
      <em className="off" title="Belum dimuat">
        –
      </em>
    );
  };

  const railItem = (d) => (
    <button
      key={d.id}
      type="button"
      className={`dx-item${sel === d.id ? " on" : ""}`}
      aria-pressed={sel === d.id}
      title={d.label}
      onClick={() => show(d.id)}
    >
      <LegendSymbol type={d.geometry} color="var(--accent)" />
      <span className="dx-item-name">{d.label}</span>
      {tail(d)}
    </button>
  );

  const rowKey = (e, id) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      show(id);
    }
  };

  return (
    <div
      className="modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Penjelajah data"
    >
      <div className="modal dx-modal dx">
        <div className="modal-head">
          <div>
            <h3>Penjelajah data</h3>
            <div className="dx-sub">
              {datasets.length} dataset dari public/data, {fmt(totalObjects)}{" "}
              objek
            </div>
          </div>
          <button onClick={onClose}>Tutup</button>
        </div>
        <div className="dx-wrap">
          <nav className="dx-rail" aria-label="Dataset">
            <input
              className="dx-find"
              type="search"
              placeholder="Cari dataset"
              aria-label="Cari dataset"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            <button
              type="button"
              className={`dx-item dx-overview${sel === "ringkasan" ? " on" : ""}`}
              aria-pressed={sel === "ringkasan"}
              onClick={() => show("ringkasan")}
            >
              <svg
                className="lg-sym"
                viewBox="0 0 18 14"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                aria-hidden="true"
              >
                <rect x="2" y="1.5" width="6" height="4.5" rx="1" />
                <rect x="10" y="1.5" width="6" height="4.5" rx="1" />
                <rect x="2" y="8.5" width="14" height="4" rx="1" />
              </svg>
              <span className="dx-item-name">Ringkasan semua data</span>
              <em>{fmt(totalObjects)}</em>
            </button>

            {coreList.length > 0 && (
              <div className="dx-rail-group">
                <div className="dx-rail-title">
                  <span>Data inti</span>
                  <span>{coreList.length}</span>
                </div>
                {coreList.map(railItem)}
              </div>
            )}
            {layerList.length > 0 && (
              <div className="dx-rail-group">
                <div className="dx-rail-title">
                  <span>Layer spasial</span>
                  <span>{layerList.length}</span>
                </div>
                {layerList.map(railItem)}
              </div>
            )}
            {coreList.length + layerList.length === 0 && (
              <p className="dx-rail-empty">
                Tidak ada dataset yang cocok dengan “{q.trim()}”.
              </p>
            )}
          </nav>

          <div
            className="dx-body"
            ref={root}
            onMouseOver={onOver}
            onMouseMove={onMove}
            onMouseLeave={() => {
              tip.current.style.display = "none";
            }}
          >
            {sel === "ringkasan" && (
              <>
                <header className="dx-top">
                  <div>
                    <h4>Ringkasan semua data</h4>
                    <div className="dx-meta">
                      <span>{datasets.length} dataset</span>
                      <span>{fmt(totalObjects)} objek</span>
                    </div>
                  </div>
                </header>
                <div className="dx-pane">
                  <div className="dx-strip">
                    <div>
                      <span>Dataset</span>
                      <strong>{datasets.length}</strong>
                    </div>
                    <div>
                      <span>Total objek</span>
                      <strong>{fmt(totalObjects)}</strong>
                    </div>
                    <div>
                      <span>Poligon</span>
                      <strong>
                        {
                          datasets.filter((d) => d.geometry === "polygon")
                            .length
                        }
                      </strong>
                    </div>
                    <div>
                      <span>Titik dan garis</span>
                      <strong>
                        {
                          datasets.filter((d) => d.geometry !== "polygon")
                            .length
                        }
                      </strong>
                    </div>
                  </div>

                  <section className="dx-card dx-split">
                    <div className="dx-split-main">
                      <h4>Jumlah objek per dataset</h4>
                      <p className="dx-hint">
                        Klik baris untuk membuka dataset
                      </p>
                      <ul className="dx-barlist">
                        {bars.top.map((d) => (
                          <li key={d.id}>
                            <button
                              type="button"
                              className="bl-row"
                              title={`${d.label}: ${fmt(d.count)} (${fmt((d.count / (totalObjects || 1)) * 100)}%)`}
                              onClick={() => show(d.id)}
                            >
                              <span className="bl-name">{d.label}</span>
                              <span className="bl-track">
                                <i
                                  style={{
                                    width: `${(d.count / bars.max) * 100}%`,
                                  }}
                                />
                              </span>
                              <span className="bl-val">{fmt(d.count)}</span>
                            </button>
                          </li>
                        ))}
                        {bars.rest > 0 && (
                          <li>
                            <div className="bl-row rest">
                              <span className="bl-name">Lainnya</span>
                              <span className="bl-track">
                                <i
                                  style={{
                                    width: `${(bars.rest / bars.max) * 100}%`,
                                  }}
                                />
                              </span>
                              <span className="bl-val">{fmt(bars.rest)}</span>
                            </div>
                          </li>
                        )}
                      </ul>
                    </div>
                    <aside className="dx-split-side">
                      <h4>Jenis geometri</h4>
                      <p className="dx-hint">Sebaran dataset dan objek</p>
                      <ul className="dx-geo">
                        {geoSummary.map(([g, e]) => (
                          <li key={g}>
                            <LegendSymbol type={g} color="var(--accent)" />
                            <span>{geoLabel(g)}</span>
                            <small>{e.n} dataset</small>
                            <b>{fmt(e.obj)}</b>
                          </li>
                        ))}
                      </ul>
                    </aside>
                  </section>

                  <section className="dx-card flush">
                    <div className="dx-card-head">
                      <h4>Daftar dataset</h4>
                      <p className="dx-hint">
                        Klik baris untuk melihat grafik atributnya
                      </p>
                    </div>
                    <div className="dx-scroll">
                      <table className="dx-table">
                        <thead>
                          <tr>
                            <th>Dataset</th>
                            <th>Geometri</th>
                            <th className="num">Objek</th>
                            <th>Sumber</th>
                            <th className="num">Ukuran</th>
                            <th>Status</th>
                          </tr>
                        </thead>
                        <tbody>
                          {datasets.map((d) => {
                            const [cls, text] = statusOf(d);
                            return (
                              <tr
                                key={d.id}
                                tabIndex={0}
                                onClick={() => show(d.id)}
                                onKeyDown={(e) => rowKey(e, d.id)}
                              >
                                <td>
                                  <span className="dx-cell">
                                    <LegendSymbol
                                      type={d.geometry}
                                      color="var(--accent)"
                                    />
                                    {d.label}
                                  </span>
                                </td>
                                <td>{geoLabel(d.geometry)}</td>
                                <td className="num">
                                  {d.status === "ready" ? fmt(d.count) : "-"}
                                </td>
                                <td className="dx-dim" title={d.source}>
                                  {d.source}
                                </td>
                                <td className="num">
                                  {d.size ? formatBytes(d.size) : "-"}
                                </td>
                                <td>
                                  <span className={`dx-st ${cls}`}>{text}</span>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </section>
                  <p className="dx-foot">
                    Raster penggunaan lahan (GeoTIFF) tidak ikut karena bukan
                    tabel atribut; legendanya ada di peta.
                  </p>
                </div>
              </>
            )}

            {current && (
              <>
                <header className="dx-top">
                  <div>
                    <h4>{current.label}</h4>
                    <div className="dx-meta">
                      <span>
                        <LegendSymbol
                          type={current.geometry}
                          color="var(--accent)"
                        />
                        {geoLabel(current.geometry)}
                      </span>
                      {current.status === "ready" && (
                        <span>{fmt(current.count)} objek</span>
                      )}
                      {current.size ? (
                        <span>{formatBytes(current.size)}</span>
                      ) : null}
                      <span className="dx-src" title={current.source}>
                        {current.source}
                      </span>
                    </div>
                  </div>
                  <div className="dx-actions">
                    <span className={`dx-st ${statusOf(current)[0]}`}>
                      {statusOf(current)[1]}
                    </span>
                  </div>
                </header>

                <div className="dx-pane">
                  {current.status === "loading" && (
                    <div className="dx-state">
                      <div className="dx-state-icon">
                        <span className="dx-spin" />
                      </div>
                      <strong>Memuat data…</strong>
                      <p>Atribut dataset sedang dibaca.</p>
                    </div>
                  )}
                  {current.status === "error" && (
                    <div className="dx-state err">
                      <div className="dx-state-icon">
                        <svg {...iconProps}>
                          <circle cx="9" cy="9" r="6.5" />
                          <path d="M9 5.5v4M9 12.4h.01" />
                        </svg>
                      </div>
                      <strong>Gagal dimuat</strong>
                      <p>{current.error}</p>
                    </div>
                  )}
                  {current.status === "idle" && (
                    <div className="dx-state">
                      <div className="dx-state-icon">
                        <svg {...iconProps}>
                          <path d="M9 3v8m0 0L5.5 7.5M9 11l3.5-3.5M3.5 14.5h11" />
                        </svg>
                      </div>
                      <strong>Layer belum dimuat</strong>
                      <p>
                        Layer ini belum dimuat agar halaman tetap ringan
                        {current.size ? ` (${formatBytes(current.size)})` : ""}.
                      </p>
                      <button
                        type="button"
                        className="dx-cta"
                        onClick={() => spatial.show(current.layer.id)}
                      >
                        Muat dan tampilkan layer
                      </button>
                    </div>
                  )}

                  {current.layer &&
                    isEducationLayer(current.layer) &&
                    current.status === "ready" && (
                      <div className="dx-banner">
                        <span>
                          Dataset ini punya dasbor khusus dengan perbandingan
                          antar kecamatan.
                        </span>
                        <button
                          type="button"
                          className="dx-ghost"
                          onClick={onOpenEducation}
                        >
                          Buka dasbor pendidikan
                        </button>
                      </div>
                    )}

                  {prof && (
                    <>
                      <div className="dx-strip">
                        <div>
                          <span>Objek</span>
                          <strong>{fmt(current.count)}</strong>
                        </div>
                        <div>
                          <span>Geometri</span>
                          <strong>{geoLabel(current.geometry)}</strong>
                        </div>
                        <div>
                          <span>Kolom digambar</span>
                          <strong>{prof.fields.length}</strong>
                        </div>
                        <div>
                          <span>Kolom dilewati</span>
                          <strong>{prof.skipped.length}</strong>
                        </div>
                      </div>

                      {prof.fields.length === 0 && (
                        <p className="dx-empty">
                          Tidak ada kolom yang bisa digambar (semua kosong,
                          konstan, atau berisi identitas unik).
                        </p>
                      )}

                      {prof.fields.length > 0 && (
                        <div className="dx-toolbar">
                          <div
                            className="dx-seg"
                            role="group"
                            aria-label="Jenis kolom"
                          >
                            {[
                              ["all", "Semua", prof.fields.length],
                              ["num", "Angka", nNum],
                              ["cat", "Kategori", nCat],
                            ].map(([k, l, n]) => (
                              <button
                                key={k}
                                type="button"
                                className={kind === k ? "on" : ""}
                                aria-pressed={kind === k}
                                onClick={() => {
                                  setKind(k);
                                  setAll(false);
                                }}
                              >
                                {l}
                                <b>{n}</b>
                              </button>
                            ))}
                          </div>
                          <input
                            className="dx-find sm"
                            type="search"
                            placeholder="Cari kolom"
                            aria-label="Cari kolom"
                            value={fq}
                            onChange={(e) => {
                              setFq(e.target.value);
                              setAll(false);
                            }}
                          />
                          <span className="dx-count">
                            {fmt(fields.length)} dari {fmt(prof.fields.length)}{" "}
                            kolom
                          </span>
                        </div>
                      )}

                      {prof.fields.length > 0 && fields.length === 0 && (
                        <p className="dx-empty">
                          Tidak ada kolom yang cocok dengan filter.
                        </p>
                      )}

                      <div className="dx-grid">
                        {visible.map((f) => {
                          const h = f.type === "num" ? histChart(f.vals) : null;
                          const pct = (f.n / (f.n + f.missing || 1)) * 100;
                          return (
                            <section className="dx-card" key={f.name}>
                              <h4>
                                <span className="dx-name" title={f.name}>
                                  {f.name}
                                </span>
                                <span className="dx-tag">
                                  {f.type === "num" ? "angka" : "kategori"}
                                </span>
                              </h4>
                              <p className="dx-hint">
                                {f.type === "num"
                                  ? "Sebaran nilai"
                                  : "Jumlah per kategori"}
                              </p>
                              <div
                                className={`dx-fill${f.missing ? " warn" : ""}`}
                                role="img"
                                aria-label={`${fmt(pct)}% terisi`}
                              >
                                <i style={{ width: `${pct}%` }} />
                              </div>
                              <div className="dx-fillmeta">
                                <span>{fmt(f.n)} terisi</span>
                                {f.missing > 0 && (
                                  <span>{fmt(f.missing)} kosong</span>
                                )}
                              </div>
                              <div
                                dangerouslySetInnerHTML={{
                                  __html: h ? h.svg : catChart(f.vals),
                                }}
                              />
                              {h && (
                                <dl className="dx-stats">
                                  {h.stats.map(([l, v]) => (
                                    <div key={l}>
                                      <dt>{l}</dt>
                                      <dd>{v}</dd>
                                    </div>
                                  ))}
                                </dl>
                              )}
                            </section>
                          );
                        })}
                      </div>

                      {fields.length > FIELD_PAGE && (
                        <button
                          type="button"
                          className="dx-ghost dx-more"
                          onClick={() => setAll((a) => !a)}
                        >
                          {all
                            ? "Tampilkan lebih sedikit"
                            : `Tampilkan semua ${fields.length} kolom`}
                        </button>
                      )}

                      {prof.skipped.length > 0 && (
                        <details className="dx-skipped">
                          <summary>
                            {prof.skipped.length} kolom dilewati
                          </summary>
                          <p>
                            Kosong, konstan, atau berisi nilai unik sehingga
                            tidak bisa digambar.
                          </p>
                          <div>
                            {prof.skipped.map((n) => (
                              <span className="dx-tag" key={n}>
                                {n}
                              </span>
                            ))}
                          </div>
                        </details>
                      )}
                    </>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
        <div className="dx-tip" ref={tip} role="tooltip" />
      </div>
    </div>
  );
}
