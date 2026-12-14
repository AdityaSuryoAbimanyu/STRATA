import { useMemo } from "react";
import { geometryPaths, makeProjector } from "../lib/quicklook.js";

/**
 * Thumbnail jejak layer (quicklook): bingkai bersama + kotak cakupan + geometri sederhana.
 * - frame   : [[S, W], [N, E]] bingkai bersama semua thumbnail
 * - bounds  : cakupan layer ini
 * - features: bila layer sudah dimuat, geometrinya digambar (disampel agar tetap ringan)
 */
export default function FootprintThumb({
  frame,
  bounds,
  features,
  color = "var(--accent)",
  width = 220,
  height = 120,
  label = "Jejak layer",
}) {
  const model = useMemo(() => {
    if (!frame) return null;
    const project = makeProjector(frame, width, height, 8);
    let box = null;
    if (bounds) {
      const x0 = project.x(bounds[0][1]);
      const x1 = project.x(bounds[1][1]);
      const y0 = project.y(bounds[1][0]);
      const y1 = project.y(bounds[0][0]);
      box = { x: x0, y: y0, w: Math.max(x1 - x0, 3), h: Math.max(y1 - y0, 3) };
    }
    return {
      box,
      paths: features?.length ? geometryPaths(features, project) : null,
    };
  }, [frame, bounds, features, width, height]);

  return (
    <svg
      className="ql-thumb"
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={label}
    >
      {[1, 2, 3].map((i) => (
        <line
          key={`v${i}`}
          className="ql-gl"
          x1={(width * i) / 4}
          x2={(width * i) / 4}
          y1="0"
          y2={height}
        />
      ))}
      {[1, 2].map((i) => (
        <line
          key={`h${i}`}
          className="ql-gl"
          x1="0"
          x2={width}
          y1={(height * i) / 3}
          y2={(height * i) / 3}
        />
      ))}
      {!model?.box && (
        <text
          className="ql-none"
          x={width / 2}
          y={height / 2}
          textAnchor="middle"
        >
          Cakupan tidak diketahui
        </text>
      )}
      {model?.box && (
        <rect
          className={`ql-bbox${model.paths ? " solid" : ""}`}
          x={model.box.x}
          y={model.box.y}
          width={model.box.w}
          height={model.box.h}
          rx="2"
          stroke={color}
        />
      )}
      {model?.paths && (
        <g>
          {model.paths.d && (
            <path
              d={model.paths.d}
              fill={color}
              fillOpacity=".28"
              stroke={color}
              strokeWidth="1"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          )}
          {model.paths.lines && (
            <path
              d={model.paths.lines}
              fill="none"
              stroke={color}
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          )}
          {model.paths.dots.map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r="2.3" fill={color} />
          ))}
        </g>
      )}
    </svg>
  );
}
