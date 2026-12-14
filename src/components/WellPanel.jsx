import { useEffect, useMemo, useState } from "react";
import { FORMATION_COLORS } from "../data/constants.js";
import WellLogChart from "./WellLogChart.jsx";
import "./wellpanel.css";
import { downloadWellCsv } from "../lib/exportUtils.js";

const colorOf = (name) => FORMATION_COLORS[name] ?? "#6f7f8c";
const fmt = (n) => Math.round(n).toLocaleString("id-ID");

// Kedalaman pada data
function wellSegments(well) {
  const segments = [];
  let prev = 0;
  [...well.tops]
    .filter(([, depth]) => Number.isFinite(depth))
    .sort((a, b) => a[1] - b[1])
    .forEach(([name, depth]) => {
      const to = Math.min(well.depth, Math.max(prev, depth));
      if (to > prev) segments.push({ name, from: prev, to });
      prev = to;
    });
  if (well.depth > prev)
    segments.push({ name: "TD", from: prev, to: well.depth });
  return segments;
}

export default function WellPanel({
  well,
  wells,
  onClose,
  onOpen3d,
  onOpenCrossSection,
}) {
  const [compareId, setCompareId] = useState("");
  const segments = useMemo(() => (well ? wellSegments(well) : []), [well]);

  useEffect(() => {
    setCompareId("");
  }, [well?.id]);

  if (!well) return null;

  const otherWells = wells.filter((w) => w.id !== well.id);

  return (
    <section className="panel open" aria-label={`Detail sumur ${well.name}`}>
      <div className="panel-head">
        <div>
          <h3>{well.name}</h3>
          <div className="wp-sub">
            <small>{well.id}</small>
            <span className={`status ${well.status}`}>
              {well.status === "active" ? "Produktif" : "Kering"}
            </span>
          </div>
        </div>
        <button onClick={onClose} aria-label="Tutup panel">
          <svg
            width="14"
            height="14"
            viewBox="0 0 14 14"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M2 2l10 10M12 2L2 12" />
          </svg>
        </button>
      </div>

      <div className="panel-body">
        <div className="wp-tiles">
          <div>
            <small>Kedalaman total</small>
            <strong>{fmt(well.depth)} m</strong>
          </div>
          <div>
            <small>Tanggal bor</small>
            <strong>{well.spudDate}</strong>
          </div>
          <div className="wide">
            <small>Koordinat</small>
            <strong>
              {well.lat.toFixed(5)}, {well.lng.toFixed(5)}
            </strong>
          </div>
        </div>

        <div className="wp-title">Gamma Ray</div>
        <div className="log-box">
          <WellLogChart
            data={well.log}
            depth={well.depth}
            segments={segments}
          />
        </div>

        <div className="wp-title">Formasi</div>
        {segments.length > 0 ? (
          <>
            <div className="wp-column" aria-hidden="true">
              {segments.map((s) => (
                <span
                  key={s.name}
                  style={{
                    flexGrow: s.to - s.from,
                    background: colorOf(s.name),
                  }}
                  title={`${s.name}, ${fmt(s.to - s.from)} m`}
                />
              ))}
            </div>
            <table className="wp-table">
              <thead>
                <tr>
                  <th>Formasi</th>
                  <th>Kedalaman</th>
                  <th>Tebal</th>
                </tr>
              </thead>
              <tbody>
                {segments.map((s) => (
                  <tr key={s.name}>
                    <td>
                      <span
                        className="sw"
                        style={{ background: colorOf(s.name) }}
                      />
                      {s.name}
                    </td>
                    <td>{fmt(s.to)} m</td>
                    <td>{fmt(s.to - s.from)} m</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        ) : (
          <div className="wp-empty">Sumur ini belum memiliki data formasi.</div>
        )}

        <div className="wp-title">Bandingkan dengan sumur lain</div>
        <select
          value={compareId}
          onChange={(e) => setCompareId(e.target.value)}
          aria-label="Sumur pembanding"
          disabled={otherWells.length === 0}
        >
          <option value="">
            {otherWells.length
              ? "Pilih sumur pembanding"
              : "Tidak ada sumur lain di cakupan ini"}
          </option>
          {otherWells.map((w) => (
            <option key={w.id} value={w.id}>
              {w.id}, {w.name}
            </option>
          ))}
        </select>
        <button
          className="wp-btn secondary"
          disabled={!compareId}
          onClick={() => onOpenCrossSection(well.id, compareId)}
        >
          Lihat penampang 2D
        </button>
        <button
          className="wp-btn ghost"
          disabled={!segments.length}
          onClick={() => downloadWellCsv(well, segments)}
        >
          Unduh formasi (CSV)
        </button>
        <button className="wp-btn primary" onClick={onOpen3d}>
          Lihat site di 3D
        </button>
      </div>
    </section>
  );
}
