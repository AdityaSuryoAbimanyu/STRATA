import { useId, useMemo, useState } from "react";
import { FORMATION_COLORS } from "../data/constants.js";
import "./wellpanel.css";

const M = { top: 10, right: 10, bottom: 22, left: 34 };
const fmt = (n) => Math.round(n).toLocaleString("id-ID");

/**
 * Kurva log sepanjang kedalaman.
 * - data: array nilai log (boleh berisi NaN/null sebagai celah)
 * - depth (opsional): kedalaman total (m) untuk sumbu-x dan keterangan hover
 * - segments (opsional): [{ name, from, to }] untuk latar warna formasi
 * - unit (opsional): satuan nilai, mis. 'API'
 */
export default function WellLogChart({
  data,
  width = 240,
  height = 100,
  depth,
  segments = [],
  unit = "",
}) {
  const gradId = `wlc-${useId().replace(/:/g, "")}`;
  const [hover, setHover] = useState(null);

  const model = useMemo(() => {
    const values = Array.isArray(data) ? data : [];
    const finite = values.filter(Number.isFinite);
    if (values.length < 2 || finite.length < 2) return null;

    let lo = Math.min(...finite);
    let hi = Math.max(...finite);
    const normalized = lo >= 0 && hi <= 1;
    if (normalized) {
      lo = 0;
      hi = 1;
    } else if (hi === lo) {
      lo -= 0.5;
      hi += 0.5;
    } else {
      const pad = (hi - lo) * 0.04;
      lo -= pad;
      hi += pad;
    }

    const plotW = width - M.left - M.right;
    const plotH = height - M.top - M.bottom;
    const x = (i) => M.left + (i / (values.length - 1)) * plotW;
    const y = (v) => M.top + (1 - (v - lo) / (hi - lo)) * plotH; // nilai tinggi di atas

    let line = "";
    let pen = false;
    values.forEach((v, i) => {
      if (!Number.isFinite(v)) {
        pen = false;
        return;
      }
      line += `${pen ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
      pen = true;
    });
    const complete = finite.length === values.length;
    const area = complete
      ? `${line}L${x(values.length - 1).toFixed(1)},${M.top + plotH}L${M.left},${M.top + plotH}Z`
      : null;

    return { values, lo, hi, normalized, plotW, plotH, x, y, line, area };
  }, [data, width, height]);

  if (!model) return <div className="wlc-empty">Data log belum tersedia</div>;

  const { values, lo, hi, normalized, plotW, plotH, x, y, line, area } = model;
  const tick = (v) => (normalized ? v.toFixed(1) : fmt(v));
  const bottom = M.top + plotH;
  const depthAt = (i) => (depth ? (i / (values.length - 1)) * depth : null);

  const onMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * width;
    const t = Math.min(Math.max((px - M.left) / plotW, 0), 1);
    setHover(Math.round(t * (values.length - 1)));
  };

  const hv = hover != null ? values[hover] : null;
  const hasHover = hover != null && Number.isFinite(hv);

  return (
    <svg
      className="wlc"
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label="Kurva gamma ray sepanjang kedalaman"
      onPointerMove={onMove}
      onPointerLeave={() => setHover(null)}
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--accent)" stopOpacity="0.32" />
          <stop offset="1" stopColor="var(--accent)" stopOpacity="0" />
        </linearGradient>
      </defs>

      {depth &&
        segments.map((s) => (
          <rect
            key={s.name}
            x={M.left + (s.from / depth) * plotW}
            y={M.top}
            width={Math.max(0, ((s.to - s.from) / depth) * plotW)}
            height={plotH}
            fill={FORMATION_COLORS[s.name] ?? "#6f7f8c"}
            opacity="0.16"
          />
        ))}

      {[lo, (lo + hi) / 2, hi].map((v) => (
        <g key={v}>
          <line
            x1={M.left}
            x2={M.left + plotW}
            y1={y(v)}
            y2={y(v)}
            className="wlc-grid"
          />
          {v !== (lo + hi) / 2 && (
            <text x={M.left - 5} y={y(v) + 3} textAnchor="end">
              {tick(v)}
            </text>
          )}
        </g>
      ))}

      <line
        x1={M.left}
        x2={M.left}
        y1={M.top}
        y2={bottom}
        className="wlc-axis"
      />
      <line
        x1={M.left}
        x2={M.left + plotW}
        y1={bottom}
        y2={bottom}
        className="wlc-axis"
      />

      {depth ? (
        <>
          <text x={M.left} y={height - 6} textAnchor="start">
            0
          </text>
          <text x={M.left + plotW / 2} y={height - 6} textAnchor="middle">
            {fmt(depth / 2)}
          </text>
          <text x={M.left + plotW} y={height - 6} textAnchor="end">
            {fmt(depth)} m
          </text>
        </>
      ) : (
        <text x={M.left + plotW} y={height - 6} textAnchor="end">
          Kedalaman
        </text>
      )}

      {area && <path d={area} fill={`url(#${gradId})`} />}
      <path
        d={line}
        fill="none"
        stroke="var(--accent)"
        strokeWidth="1.5"
        strokeLinejoin="round"
        strokeLinecap="round"
      />

      {hasHover && (
        <g pointerEvents="none">
          <line
            x1={x(hover)}
            x2={x(hover)}
            y1={M.top}
            y2={bottom}
            className="wlc-cursor"
          />
          <circle
            cx={x(hover)}
            cy={y(hv)}
            r="3.2"
            fill="var(--accent)"
            stroke="var(--bg)"
            strokeWidth="1.5"
          />
          <text
            x={x(hover) > M.left + plotW / 2 ? x(hover) - 6 : x(hover) + 6}
            y={M.top + 9}
            textAnchor={x(hover) > M.left + plotW / 2 ? "end" : "start"}
            className="wlc-readout"
          >
            {depthAt(hover) != null ? `${fmt(depthAt(hover))} m, ` : ""}
            {normalized ? hv.toFixed(2) : hv.toFixed(1)}
            {unit ? ` ${unit}` : ""}
          </text>
        </g>
      )}
    </svg>
  );
}
