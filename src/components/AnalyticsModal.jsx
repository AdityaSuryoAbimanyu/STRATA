import { useEffect, useMemo, useState } from "react";
import { FORMATION_COLORS, STATUS_COLORS } from "../data/constants.js";
import "./analytics.css";

const colorOf = (name) => FORMATION_COLORS[name] ?? "#6f7f8c";
const fmt = (n) => Math.round(n).toLocaleString("id-ID");
const SORTS = [
  ["depth", "Terdalam"],
  ["name", "Nama"],
  ["spud", "Terbaru dibor"],
];

function segmentsOf(well) {
  const out = [];
  let prev = 0;
  [...well.tops]
    .filter(([, d]) => Number.isFinite(d))
    .sort((a, b) => a[1] - b[1])
    .forEach(([name, depth]) => {
      const to = Math.min(well.depth, Math.max(prev, depth));
      if (to > prev) out.push({ name, from: prev, to });
      prev = to;
    });
  if (well.depth > prev) out.push({ name: "TD", from: prev, to: well.depth });
  return out;
}

// Dasbor perbandingan semua sumur: kolom formasi bertumpuk, filter, urutan, klik untuk lompat ke peta
export default function AnalyticsModal({ wells, onPick, onClose }) {
  const [status, setStatus] = useState("all");
  const [sort, setSort] = useState("depth");
  const [formation, setFormation] = useState(null);
  const [hover, setHover] = useState(null);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const rows = useMemo(
    () => wells.map((well) => ({ well, segs: segmentsOf(well) })),
    [wells],
  );
  const formations = useMemo(
    () => [...new Set(rows.flatMap((r) => r.segs.map((s) => s.name)))],
    [rows],
  );
  const shown = useMemo(() => {
    const compare = {
      depth: (a, b) => b.well.depth - a.well.depth,
      name: (a, b) =>
        a.well.name.localeCompare(b.well.name, "id", { numeric: true }),
      spud: (a, b) =>
        String(b.well.spudDate).localeCompare(String(a.well.spudDate)),
    }[sort];
    return rows
      .filter((r) => status === "all" || r.well.status === status)
      .sort(compare);
  }, [rows, status, sort]);

  const maxDepth = Math.max(1, ...shown.map((r) => r.well.depth));
  const activeCount = wells.filter((w) => w.status === "active").length;
  const avg = shown.length
    ? shown.reduce((s, r) => s + r.well.depth, 0) / shown.length
    : 0;
  const deepest = shown.reduce(
    (m, r) => (!m || r.well.depth > m.depth ? r.well : m),
    null,
  );
  const info = shown.find((r) => r.well.id === hover) ?? null;
  const counts = {
    all: wells.length,
    active: activeCount,
    dry: wells.length - activeCount,
  };

  const choose = (id) => {
    onClose();
    onPick({ type: "well", id, nonce: Date.now() });
  };

  return (
    <div
      className="modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Analitik sumur"
    >
      <div className="modal an-modal">
        <div className="modal-head">
          <div>
            <h3>Analitik sumur</h3>
            <div className="an-sub">Klik baris untuk melihat sumur di peta</div>
          </div>
          <button onClick={onClose}>Tutup</button>
        </div>

        <div className="an-kpis">
          <div>
            <small>Sumur ditampilkan</small>
            <strong>{shown.length}</strong>
          </div>
          <div>
            <small>Rasio produktif</small>
            <strong>
              {wells.length
                ? Math.round((activeCount / wells.length) * 100)
                : 0}
              %
            </strong>
          </div>
          <div>
            <small>Kedalaman rata-rata</small>
            <strong>{fmt(avg)} m</strong>
          </div>
          <div>
            <small>Terdalam</small>
            <strong>{deepest ? `${deepest.name}` : "-"}</strong>
          </div>
        </div>

        <div className="an-bar">
          <div className="an-chips" role="group" aria-label="Filter status">
            {[
              ["all", "Semua"],
              ["active", "Produktif"],
              ["dry", "Kering"],
            ].map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={status === key ? "active" : ""}
                aria-pressed={status === key}
                onClick={() => setStatus(key)}
              >
                {key !== "all" && (
                  <i style={{ background: STATUS_COLORS[key] }} />
                )}
                {label} <b>{counts[key]}</b>
              </button>
            ))}
          </div>
          <label className="an-sort">
            <span>Urutkan</span>
            <select value={sort} onChange={(e) => setSort(e.target.value)}>
              {SORTS.map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="an-body">
          <div className="an-chart">
            <div className="an-axis">
              {[0, 0.25, 0.5, 0.75, 1].map((f) => (
                <span key={f} style={{ left: `${f * 100}%` }}>
                  {fmt(maxDepth * f)} m
                </span>
              ))}
            </div>
            <div className="an-rows">
              {shown.map(({ well, segs }) => (
                <button
                  key={well.id}
                  type="button"
                  className={`an-row${hover === well.id ? " hot" : ""}`}
                  onMouseEnter={() => setHover(well.id)}
                  onFocus={() => setHover(well.id)}
                  onClick={() => choose(well.id)}
                >
                  <span className="an-name">
                    <i style={{ background: STATUS_COLORS[well.status] }} />
                    {well.id}
                  </span>
                  <span className="an-track">
                    <span
                      className="an-fill"
                      style={{ width: `${(well.depth / maxDepth) * 100}%` }}
                    >
                      {segs.map((s) => (
                        <span
                          key={s.name}
                          style={{
                            width: `${((s.to - s.from) / well.depth) * 100}%`,
                            background: colorOf(s.name),
                            opacity:
                              formation && formation !== s.name ? 0.15 : 1,
                          }}
                        />
                      ))}
                    </span>
                  </span>
                  <span className="an-depth">{fmt(well.depth)} m</span>
                </button>
              ))}
              {shown.length === 0 && (
                <p className="an-empty">Tidak ada sumur dengan status ini.</p>
              )}
            </div>
            <div className="an-legend">
              {formations.map((name) => (
                <button
                  key={name}
                  type="button"
                  className={formation === name ? "active" : ""}
                  aria-pressed={formation === name}
                  onClick={() =>
                    setFormation((c) => (c === name ? null : name))
                  }
                >
                  <span style={{ background: colorOf(name) }} />
                  {name === "TD" ? "TD (dasar)" : name}
                </button>
              ))}
            </div>
          </div>

          <aside className="an-info" aria-live="polite">
            {info ? (
              <>
                <strong>{info.well.name}</strong>
                <small>
                  {info.well.id},{" "}
                  {info.well.status === "active" ? "Produktif" : "Kering"}
                </small>
                <dl>
                  <div>
                    <dt>Kedalaman total</dt>
                    <dd>{fmt(info.well.depth)} m</dd>
                  </div>
                  <div>
                    <dt>Tanggal bor</dt>
                    <dd>{info.well.spudDate}</dd>
                  </div>
                </dl>
                <table>
                  <tbody>
                    {info.segs.map((s) => (
                      <tr key={s.name}>
                        <td>
                          <span style={{ background: colorOf(s.name) }} />
                          {s.name}
                        </td>
                        <td>{fmt(s.to - s.from)} m</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <button type="button" onClick={() => choose(info.well.id)}>
                  Buka di peta
                </button>
              </>
            ) : (
              <p>
                Arahkan kursor ke salah satu sumur untuk melihat rinciannya.
              </p>
            )}
          </aside>
        </div>
      </div>
    </div>
  );
}
