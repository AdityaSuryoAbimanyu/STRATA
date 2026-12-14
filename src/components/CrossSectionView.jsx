import { FORMATION_COLORS } from "../data/constants.js";
import { surfaceDistance, unionFormations } from "../lib/interpolate.js";
import "./panels.css";
import { useEffect, useRef, useState } from "react";
import { downloadSvg } from "../lib/exportUtils.js";

const W = 760;
const H = 460;
const MARGIN = { top: 64, right: 48, bottom: 44, left: 84 };
const FALLBACK_COLOR = "#6f7f8c";
const colorOf = (name) => FORMATION_COLORS[name] ?? FALLBACK_COLOR;
const fmt = (n) => Math.round(n).toLocaleString("id-ID");

export default function CrossSectionView({
  wells,
  wellAId,
  wellBId,
  onChangeWells,
  onClose,
}) {
  const [hovered, setHovered] = useState(null);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const wellA = wells.find((w) => w.id === wellAId);
  const wellB = wells.find((w) => w.id === wellBId);
  const svgRef = useRef(null);
  if (!wellA || !wellB) return null;

  const distance = surfaceDistance(wellA, wellB);
  const formations = unionFormations(wellA, wellB);
  const maxDepth = Math.max(wellA.depth, wellB.depth);

  const plotW = W - MARGIN.left - MARGIN.right;
  const plotH = H - MARGIN.top - MARGIN.bottom;
  const pxPerMeter = plotH / maxDepth;
  const yScale = (d) => MARGIN.top + d * pxPerMeter;
  const xA = MARGIN.left;
  const xB = MARGIN.left + plotW;

  const topsA = Object.fromEntries(wellA.tops);
  const topsB = Object.fromEntries(wellB.tops);

  // Kedalaman pada data diperlakukan sebagai batas bawah tiap formasi (sama dengan viewer 3D).
  // Formasi yang tidak ada di salah satu sumur menipis (ketebalan 0), dan sisa sampai TD jadi band TD.
  // Ini interpolasi LINEAR antara dua sumur; untuk banyak sumur, lakukan gridding di layer data.
  let curA = 0;
  let curB = 0;
  const bands = [...formations, "TD"].map((name) => {
    const startA = curA;
    const startB = curB;
    const endA =
      name === "TD"
        ? wellA.depth
        : Math.min(Math.max(topsA[name] ?? curA, curA), wellA.depth);
    const endB =
      name === "TD"
        ? wellB.depth
        : Math.min(Math.max(topsB[name] ?? curB, curB), wellB.depth);
    curA = endA;
    curB = endB;
    const midPx = ((endA - startA + (endB - startB)) / 2) * pxPerMeter;
    const midY =
      (yScale(startA) + yScale(startB) + yScale(endA) + yScale(endB)) / 4;
    return { name, startA, startB, endA, endB, midPx, midY };
  });

  const sameWell = wellA.id === wellB.id;

  return (
    <div
      className="modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Penampang 2D"
    >
      <div className="modal cs-modal">
        <div className="modal-head">
          <div>
            <h3>
              Penampang 2D: {wellA.id} ke {wellB.id}
            </h3>
            <div className="cs-chips">
              <span>Jarak permukaan ≈ {fmt(distance)} m</span>
              <span>Interpolasi linear</span>
              <span>Kedalaman maks. {fmt(maxDepth)} m</span>
            </div>
          </div>
          <button onClick={onClose}>Tutup</button>
        </div>

        <div className="cs-controls">
          <label>
            <span>Sumur kiri</span>
            <select
              value={wellAId}
              onChange={(e) => onChangeWells(e.target.value, wellBId)}
            >
              {wells.map((w) => (
                <option key={w.id} value={w.id} disabled={w.id === wellBId}>
                  {w.id}, {w.name}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="cs-swap"
            onClick={() => onChangeWells(wellBId, wellAId)}
            aria-label="Tukar posisi sumur"
            title="Tukar posisi sumur"
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M2 5h11M10 2l3 3-3 3M14 11H3M6 8l-3 3 3 3" />
            </svg>
          </button>
          <label>
            <span>Sumur kanan</span>
            <select
              value={wellBId}
              onChange={(e) => onChangeWells(wellAId, e.target.value)}
            >
              {wells.map((w) => (
                <option key={w.id} value={w.id} disabled={w.id === wellAId}>
                  {w.id}, {w.name}
                </option>
              ))}
            </select>
          </label>
        </div>

        {sameWell && (
          <div className="cs-note">
            Pilih dua sumur yang berbeda untuk membuat penampang.
          </div>
        )}

        <svg
          ref={svgRef}
          className="cs-svg"
          width="100%"
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label="Penampang stratigrafi antar sumur"
        >
          {/* Garis jarak permukaan */}
          <g className="cs-dim">
            <line x1={xA} y1="20" x2={xB} y2="20" />
            <line x1={xA} y1="14" x2={xA} y2="26" />
            <line x1={xB} y1="14" x2={xB} y2="26" />
            <text x={(xA + xB) / 2} y="14" textAnchor="middle">
              ≈ {fmt(distance)} m
            </text>
          </g>

          {/* Sumbu & grid kedalaman */}
          {[0, 0.25, 0.5, 0.75, 1].map((f) => {
            const d = Math.round(maxDepth * f);
            return (
              <g key={f}>
                <line
                  x1={MARGIN.left - 6}
                  y1={yScale(d)}
                  x2={xB}
                  y2={yScale(d)}
                  className="cs-grid"
                />
                <text
                  x={MARGIN.left - 12}
                  y={yScale(d) + 4}
                  textAnchor="end"
                  className="cs-axis"
                >
                  {fmt(d)} m
                </text>
              </g>
            );
          })}
          <text
            transform={`translate(16 ${MARGIN.top + plotH / 2}) rotate(-90)`}
            textAnchor="middle"
            className="cs-axis"
          >
            Kedalaman
          </text>

          {/* Band formasi */}
          {bands.map((b) => {
            const dim = hovered && hovered !== b.name;
            const active = hovered === b.name;
            return (
              <g
                key={b.name}
                onMouseEnter={() => setHovered(b.name)}
                onMouseLeave={() => setHovered(null)}
              >
                <polygon
                  points={`${xA},${yScale(b.startA)} ${xB},${yScale(b.startB)} ${xB},${yScale(b.endB)} ${xA},${yScale(b.endA)}`}
                  fill={colorOf(b.name)}
                  fillOpacity={active ? 0.7 : dim ? 0.18 : 0.45}
                  stroke={colorOf(b.name)}
                  strokeWidth={active ? 2 : 1}
                >
                  <title>{`${b.name}: tebal ${fmt(b.endA - b.startA)} m di ${wellA.id}, ${fmt(b.endB - b.startB)} m di ${wellB.id}`}</title>
                </polygon>
                {b.midPx >= 18 && (
                  <text
                    x={(xA + xB) / 2}
                    y={b.midY + 4}
                    textAnchor="middle"
                    className="cs-band-label"
                  >
                    {b.name === "TD" ? "TD (dasar)" : b.name}
                  </text>
                )}
              </g>
            );
          })}

          {/* Lubang sumur */}
          {[
            { x: xA, w: wellA, side: 1 },
            { x: xB, w: wellB, side: -1 },
          ].map(({ x, w, side }) => (
            <g key={w.id}>
              <line
                x1={x}
                y1={MARGIN.top}
                x2={x}
                y2={yScale(w.depth)}
                className="cs-bore"
              />
              {w.tops.map(([name, depth]) => (
                <g key={name}>
                  <circle
                    cx={x}
                    cy={yScale(depth)}
                    r="4"
                    fill={colorOf(name)}
                    className="cs-top"
                  >
                    <title>{`${name}: ${fmt(depth)} m`}</title>
                  </circle>
                  <text
                    x={x + side * 10}
                    y={yScale(depth) + 3}
                    textAnchor={side === 1 ? "start" : "end"}
                    className="cs-depth"
                  >
                    {fmt(depth)}
                  </text>
                </g>
              ))}
              <line
                x1={x - 7}
                y1={yScale(w.depth)}
                x2={x + 7}
                y2={yScale(w.depth)}
                className="cs-bore"
              />
              <text
                x={x}
                y={yScale(w.depth) + 16}
                textAnchor="middle"
                className="cs-depth"
              >
                TD {fmt(w.depth)} m
              </text>
              <text
                x={x}
                y={MARGIN.top - 12}
                textAnchor="middle"
                className="cs-well"
              >
                {w.id}
              </text>
            </g>
          ))}
        </svg>

        <div className="cs-legend">
          {bands.map((b) => (
            <button
              key={b.name}
              type="button"
              className={hovered === b.name ? "active" : ""}
              onMouseEnter={() => setHovered(b.name)}
              onMouseLeave={() => setHovered(null)}
              onFocus={() => setHovered(b.name)}
              onBlur={() => setHovered(null)}
            >
              <span className="sw" style={{ background: colorOf(b.name) }} />
              {b.name === "TD" ? "TD (dasar)" : b.name}
            </button>
          ))}
        </div>
        <div className="cs-export">
          <button
            type="button"
            onClick={() =>
              downloadSvg(svgRef.current, `${wellA.id}-${wellB.id}`, "svg")
            }
          >
            Unduh SVG
          </button>
          <button
            type="button"
            onClick={() =>
              downloadSvg(svgRef.current, `${wellA.id}-${wellB.id}`, "png")
            }
          >
            Unduh PNG
          </button>
        </div>
      </div>
    </div>
  );
}
