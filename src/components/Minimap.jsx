/* Peta mini SVG untuk Quicklook dan mode cerita: batas wilayah, blok kerja,
   sumur, pelabuhan & bandara. Proyeksi equirectangular dengan koreksi cos(lintang)
   (cukup untuk wilayah sekecil Rote). Klik wilayah memanggil onPick(layerId, index). */
import { useMemo } from "react";
import { bboxOf, bboxUnion, polygonsOf } from "../lib/geo.js";
import { categoryOf, featureTitle } from "../lib/layerCatalog.js";

const W = 520;
const H = 300;
const PAD = 12;

function decimate(ring, max) {
  if (ring.length <= max) return ring;
  const step = ring.length / max;
  const out = Array.from({ length: max }, (_, i) => ring[Math.floor(i * step)]);
  out.push(ring[ring.length - 1]);
  return out;
}

export default function MiniMap({
  base,
  overlays = [],
  blocks = [],
  wells = [],
  points = [],
  onPick,
  label = "Peta ringkas",
}) {
  const model = useMemo(() => {
    let bb = null;
    const add = (g) => {
      const b = g && bboxOf(g);
      if (b) bb = bboxUnion(bb, b);
    };
    base?.features.forEach((f) => add(f.geometry));
    blocks.forEach((f) => add(f.geometry));
    if (!bb)
      wells.forEach((w) => add({ type: "Point", coordinates: [w.lng, w.lat] }));
    if (!bb) return null;
    const midLat = ((bb[1] + bb[3]) / 2) * (Math.PI / 180);
    const kx = Math.cos(midLat);
    const sx = (W - PAD * 2) / Math.max(1e-6, (bb[2] - bb[0]) * kx);
    const sy = (H - PAD * 2) / Math.max(1e-6, bb[3] - bb[1]);
    const s = Math.min(sx, sy);
    const ox = (W - (bb[2] - bb[0]) * kx * s) / 2;
    const oy = (H - (bb[3] - bb[1]) * s) / 2;
    const P = ([x, y]) => [ox + (x - bb[0]) * kx * s, oy + (bb[3] - y) * s];
    const total = (base?.features ?? []).reduce(
      (n, f) => n + polygonsOf(f.geometry).reduce((m, r) => m + r[0].length, 0),
      0,
    );
    const per = Math.max(
      30,
      Math.floor(5000 / Math.max(1, base?.features.length ?? 1)),
    );
    const pathOf = (g) =>
      polygonsOf(g)
        .map((rings) =>
          rings
            .map((r) => {
              const pts = (total > 6000 ? decimate(r, per) : r).map(P);
              return `M${pts.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join("L")}Z`;
            })
            .join(""),
        )
        .join("");
    return {
      P,
      pathOf,
      inView: (p) => {
        const q = P(p);
        return q[0] >= 0 && q[0] <= W && q[1] >= 0 && q[1] <= H;
      },
    };
  }, [base, blocks, wells]);

  if (!model)
    return (
      <div className="qk-map empty">
        Muat batas wilayah untuk melihat peta ringkas.
      </div>
    );
  const { P, pathOf, inView } = model;
  const cat = base?.layer ? categoryOf(base.layer) : "admin";

  return (
    <svg
      className="qk-map"
      viewBox={`0 0 ${W} ${H}`}
      role={onPick ? "group" : "img"}
      aria-label={label}
    >
      <rect x="0" y="0" width={W} height={H} className="qk-sea" />
      {base?.features.map((f, i) => (
        <path
          key={i}
          d={pathOf(f.geometry)}
          className={`qk-land${onPick ? " pick" : ""}`}
          fillRule="evenodd"
          onClick={onPick ? () => onPick(base.layer.id, i) : undefined}
          {...(onPick
            ? {
                role: "button",
                tabIndex: 0,
                "aria-label": `Buka profil ${featureTitle(f.properties, cat)}`,
                onKeyDown: (e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onPick(base.layer.id, i);
                  }
                },
              }
            : {})}
        >
          <title>{featureTitle(f.properties, cat)}</title>
        </path>
      ))}
      {overlays.map((o) =>
        o.features.map((f, i) => (
          <path
            key={`${o.id}-${i}`}
            d={pathOf(f.geometry)}
            className="qk-over"
            style={{ stroke: o.color, fill: o.color }}
            fillRule="evenodd"
          />
        )),
      )}
      {blocks.map((b, i) => (
        <path
          key={`b${i}`}
          d={pathOf(b.geometry)}
          className={b.properties?.is_dummy ? "qk-block dummy" : "qk-block"}
          fillRule="evenodd"
        >
          <title>{b.properties?.name}</title>
        </path>
      ))}
      {wells.map((w) => {
        const [x, y] = P([w.lng, w.lat]);
        return (
          <circle
            key={w.id}
            cx={x}
            cy={y}
            r="2.6"
            className={`qk-well ${w.status}`}
          />
        );
      })}
      {points
        .filter((p) => inView(p.coord))
        .map((p, i) => {
          const [x, y] = P(p.coord);
          return (
            <g key={i} className="qk-pt" transform={`translate(${x} ${y})`}>
              <rect
                x="-3.5"
                y="-3.5"
                width="7"
                height="7"
                transform="rotate(45)"
                style={{ fill: p.color }}
              />
              <title>{p.label}</title>
            </g>
          );
        })}
    </svg>
  );
}
