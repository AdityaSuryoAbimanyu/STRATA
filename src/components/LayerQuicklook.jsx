import { fmtBytes, fmtNum } from "../lib/geo.js";
import { GEOMETRY_LABEL } from "../lib/spatialData.js";
import FootprintThumb from "./FootprintThumb.jsx";
import "./quicklook.css";

const deg = (v, pos, neg) =>
  `${Math.abs(v).toFixed(2).replace(".", ",")}° ${v >= 0 ? pos : neg}`;

function crsText(layer, meta) {
  if (meta?.assumedCrs || (layer.missing ?? []).includes("prj"))
    return "diasumsikan UTM 51S";
  const proj = /PROJCS\["([^"]+)"/.exec(layer.wkt ?? "");
  if (proj) return proj[1].replace(/_/g, " ");
  if (/^\s*GEOGCS/i.test(layer.wkt ?? "")) return "WGS 84 (derajat)";
  return layer.kind === "geojson" ? "WGS 84 (GeoJSON)" : "tidak diketahui";
}

// Kartu quicklook satu layer: thumbnail jejak + fakta ringkas. Dipakai di panel sidebar dan katalog Quicklook.
export default function LayerQuicklook({
  layer,
  state,
  bounds,
  frame,
  compact = false,
}) {
  const ready = state?.status === "ready";
  const meta = ready ? state.data : null;
  const features = ready ? state.data.geojson.features : null;
  const fields = meta?.fields ?? [];

  return (
    <div className={`ql-layer${compact ? " compact" : ""}`}>
      <FootprintThumb
        frame={frame}
        bounds={bounds}
        features={features}
        color={layer.color}
        width={compact ? 200 : 260}
        height={compact ? 104 : 130}
        label={`Jejak ${layer.label}`}
      />
      <dl className="ql-facts">
        <div>
          <dt>Geometri</dt>
          <dd>{GEOMETRY_LABEL[layer.geometry] ?? GEOMETRY_LABEL.unknown}</dd>
        </div>
        <div>
          <dt>Objek</dt>
          <dd>
            {ready
              ? fmtNum(meta.count)
              : state?.status === "loading"
                ? "memuat…"
                : "belum dimuat"}
          </dd>
        </div>
        <div>
          <dt>Ukuran</dt>
          <dd>{fmtBytes(layer.size)}</dd>
        </div>
        {bounds && (
          <>
            <div>
              <dt>Bujur</dt>
              <dd>
                {deg(bounds[0][1], "BT", "BB")} sampai{" "}
                {deg(bounds[1][1], "BT", "BB")}
              </dd>
            </div>
            <div>
              <dt>Lintang</dt>
              <dd>
                {deg(bounds[0][0], "LU", "LS")} sampai{" "}
                {deg(bounds[1][0], "LU", "LS")}
              </dd>
            </div>
          </>
        )}
        <div>
          <dt>CRS</dt>
          <dd>{crsText(layer, meta)}</dd>
        </div>
      </dl>
      {ready && fields.length > 0 && (
        <div className="ql-attrs">
          <span>{fields.length} atribut</span>
          <div>
            {fields.slice(0, compact ? 5 : 8).map((f) => (
              <code key={f}>{f}</code>
            ))}
            {fields.length > (compact ? 5 : 8) && (
              <em>+{fields.length - (compact ? 5 : 8)}</em>
            )}
          </div>
        </div>
      )}
      {!ready && state?.status !== "loading" && (
        <p className="ql-hint">
          Kotak putus-putus menunjukkan cakupan dari manifest. Geometri tampil
          setelah layer dimuat.
        </p>
      )}
    </div>
  );
}
