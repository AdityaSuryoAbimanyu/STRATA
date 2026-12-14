/* ==========================================================================
   Panel detail objek (konteks kanan; bottom sheet di ponsel).
   Ringkasan | Atribut | Konteks spasial | Metadata, plus aksi kontekstual:
   zoom, buffer dari objek ini, objek terdekat, profil wilayah, tabel, ekspor.
   ========================================================================== */
import { useEffect, useMemo, useState } from "react";
import { useStrata } from "../state/StrataContext.jsx";
import {
  CATEGORY,
  adminFromProperties,
  adminLevel,
  categoryOf,
  crsLabel,
  featureTitle,
  fieldLabel,
  formatValue,
  isHiddenField,
  keyAttributes,
  metaOf,
  subtypeField,
  unitOf,
} from "../lib/layerCatalog.js";
import {
  areaOfFeature,
  bboxOfFeature,
  getFeature,
  infoOf,
  lengthOfFeature,
  perimeterOfFeature,
  repPoint,
} from "../lib/featureRef.js";
import { formatArea, formatDistance, formatLatLng } from "../lib/geo.js";
import { ADMIN_PRELOAD, locatePoint } from "../lib/adminLookup.js";
import {
  nearestQuery,
  regionProfile,
  download,
  slug,
} from "../lib/analysis.js";
import { indexOfFeature } from "../lib/featureRef.js";
import { toast } from "../lib/toast.js";
import { Icon, ICONS, MiniBars, Stat } from "./MiniCharts.jsx";
import "./inspector.css";

const nf = (n, d = 0) =>
  n.toLocaleString("id-ID", { maximumFractionDigits: d });
const MAX_CONTEXT_FEATURES = 6000; // layer lebih besar dilewati agar panel tetap cepat

function readyLayers(spatial) {
  return spatial.layers
    .filter((l) => spatial.states[l.id]?.status === "ready")
    .map((l) => ({
      layer: l,
      features: spatial.filters
        ? spatial.filters.featuresOf(l.id)
        : spatial.states[l.id].data.geojson.features,
    }));
}

function vertexCount(g) {
  let n = 0;
  const walk = (c) => (typeof c[0] === "number" ? n++ : c.forEach(walk));
  if (g.type === "GeometryCollection")
    g.geometries.forEach((x) => walk(x.coordinates));
  else walk(g.coordinates);
  return n;
}

export default function FeatureInspector() {
  const ctx = useStrata();
  const spatial = ctx?.spatial;
  const ref = ctx?.selection;
  const feature = spatial ? getFeature(spatial, ref) : null;
  const layer = feature
    ? spatial.layers.find((l) => l.id === ref.layerId)
    : null;
  const [tab, setTab] = useState("ringkas");
  const [showTech, setShowTech] = useState(false);

  useEffect(() => setTab("ringkas"), [ref?.layerId, ref?.index]);

  const category = layer ? categoryOf(layer) : "other";
  const props = feature?.properties ?? {};
  const info = feature ? infoOf(feature) : null;
  const rp = feature ? repPoint(feature) : null;
  const title = feature ? featureTitle(props, category, layer?.label) : "";

  // Lokasi administratif: dari atribut, lalu dari batas wilayah yang dimuat
  const adminProps = useMemo(() => adminFromProperties(props), [props]);
  const located = useMemo(
    () => (feature && spatial ? locatePoint(spatial, rp) : []),
    [feature, spatial?.states, rp],
  ); // eslint-disable-line react-hooks/exhaustive-deps
  const adminIds = spatial ? ADMIN_PRELOAD(spatial) : [];
  const adminMissing = adminIds.filter(
    (id) => spatial.states[id]?.status !== "ready",
  );
  const adminLoaded =
    adminIds.length > adminMissing.length ||
    (spatial?.layers ?? []).some(
      (l) => adminLevel(l) && spatial.states[l.id]?.status === "ready",
    );

  const nearest = useMemo(() => {
    if (!feature || tab !== "konteks") return [];
    const origin = {
      geometry:
        info.kind === "point"
          ? feature.geometry
          : { type: "Point", coordinates: rp },
      feature,
    };
    return readyLayers(spatial)
      .filter(
        ({ layer: l, features }) =>
          features.length &&
          features.length <= MAX_CONTEXT_FEATURES &&
          !adminLevel(l) &&
          categoryOf(l) !== "reference",
      )
      .map(({ layer: l, features }) => {
        const r = nearestQuery({ origin, layer: l, features, k: 1 });
        return r.items[0] ? { layer: l, ...r.items[0] } : null;
      })
      .filter(Boolean)
      .sort((a, b) => a.distance - b.distance)
      .slice(0, 8);
  }, [feature, tab, spatial?.states, spatial?.filters]); // eslint-disable-line react-hooks/exhaustive-deps

  const profile = useMemo(() => {
    if (!feature || info.kind !== "polygon" || tab !== "konteks") return null;
    const others = readyLayers(spatial).filter(
      ({ layer: l, features }) =>
        l.id !== layer.id &&
        features.length <= MAX_CONTEXT_FEATURES * 3 &&
        !(
          adminLevel(l) &&
          adminLevel(layer) &&
          adminLevel(l).level <= adminLevel(layer).level
        ),
    );
    return regionProfile({ region: feature, regionLayer: layer, others });
  }, [feature, tab, spatial?.states, spatial?.filters]); // eslint-disable-line react-hooks/exhaustive-deps

  // Data agregat lain yang memakai nama wilayah yang sama (mis. kecamatan -> pendidikan, sosial, kesehatan)
  const related = useMemo(() => {
    if (!feature || !spatial) return [];
    const key = adminProps.WADMKC
      ? ["WADMKC", adminProps.WADMKC]
      : adminProps.WADMKD
        ? ["WADMKD", adminProps.WADMKD]
        : null;
    if (!key) return [];
    return readyLayers(spatial)
      .filter(({ layer: l }) => l.id !== layer.id)
      .map(({ layer: l }) => {
        const all = spatial.states[l.id].data.geojson.features;
        const hit = all.find((f) => {
          const p = f.properties ?? {};
          const k = Object.keys(p).find((x) => x.toUpperCase() === key[0]);
          return (
            k && String(p[k]).trim().toLowerCase() === key[1].toLowerCase()
          );
        });
        return hit
          ? { layer: l, feature: hit, index: indexOfFeature(all, hit) }
          : null;
      })
      .filter(Boolean);
  }, [feature, spatial?.states, adminProps]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!ctx?.inspecting || !feature || !layer) return null;

  const meta = metaOf(layer);
  const keys = keyAttributes(props, category, 8);
  const sub = subtypeField(props);
  const coordText = rp ? formatLatLng(rp) : "";
  const allAttrs = Object.entries(props).filter(
    ([k]) => showTech || !isHiddenField(k),
  );
  const hiddenCount = Object.keys(props).filter(isHiddenField).length;

  const startBuffer = () => {
    ctx.setSideTab("analyze");
    window.dispatchEvent(
      new CustomEvent("strata:analysis", {
        detail: { tool: "buffer", origin: ref },
      }),
    );
  };
  const startNearest = () => {
    ctx.setSideTab("analyze");
    window.dispatchEvent(
      new CustomEvent("strata:analysis", {
        detail: { tool: "nearest", origin: ref },
      }),
    );
  };
  const copyCoord = async () => {
    try {
      await navigator.clipboard.writeText(coordText);
      toast(`Koordinat disalin: ${coordText}`, "success");
    } catch {
      toast("Peramban memblokir akses papan klip", "error");
    }
  };
  const exportFeature = () =>
    download(
      `${slug(title)}.geojson`,
      JSON.stringify(
        { type: "FeatureCollection", features: [feature] },
        null,
        1,
      ),
      "application/geo+json",
    );

  const measures = [];
  if (info.kind === "polygon") {
    measures.push(
      <Stat
        key="a"
        label="Luas"
        value={formatArea(areaOfFeature(feature))}
        sub="geodesik"
      />,
    );
    measures.push(
      <Stat
        key="p"
        label="Keliling"
        value={formatDistance(perimeterOfFeature(feature))}
      />,
    );
  } else if (info.kind === "line") {
    measures.push(
      <Stat
        key="l"
        label="Panjang"
        value={formatDistance(lengthOfFeature(feature))}
        sub="geodesik"
      />,
    );
    measures.push(
      <Stat
        key="v"
        label="Titik simpul"
        value={nf(vertexCount(feature.geometry))}
      />,
    );
  } else {
    measures.push(
      <Stat
        key="c"
        label="Koordinat"
        value={coordText}
        sub="lintang, bujur (WGS 84)"
      />,
    );
  }

  const adminLine = [
    adminProps.WADMKD && `Desa ${adminProps.WADMKD}`,
    adminProps.WADMKC && `Kecamatan ${adminProps.WADMKC}`,
    adminProps.WADMKK && `Kabupaten ${adminProps.WADMKK}`,
  ].filter(Boolean);

  return (
    <section className="panel open ix-panel" aria-label={`Detail ${title}`}>
      <div className="panel-head ix-head">
        <div>
          <span className="ix-cat" style={{ "--c": layer.color }}>
            <i />
            {CATEGORY[category]?.label}
            {sub ? `, ${String(props[sub]).toLowerCase()}` : ""}
          </span>
          <h3>{title}</h3>
          <small>Layer {layer.label}</small>
        </div>
        <button
          type="button"
          onClick={ctx.clearSelection}
          aria-label="Tutup panel detail"
          title="Tutup (Esc)"
        >
          <Icon d={ICONS.close} />
        </button>
      </div>

      <div className="ix-tabs" role="tablist" aria-label="Bagian detail">
        {[
          ["ringkas", "Ringkasan"],
          ["atribut", "Atribut"],
          ["konteks", "Konteks spasial"],
          ["meta", "Metadata"],
        ].map(([k, label]) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={tab === k}
            className={tab === k ? "on" : ""}
            onClick={() => setTab(k)}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="panel-body ix-body">
        {tab === "ringkas" && (
          <>
            <div className="ix-stats">{measures}</div>
            {keys.length > 0 && (
              <dl className="ix-keys">
                {keys.map((k) => (
                  <div key={k.key}>
                    <dt>{k.label}</dt>
                    <dd>{formatValue(k.value, k.unit)}</dd>
                  </div>
                ))}
              </dl>
            )}
            <div className="ix-where">
              <Icon d={ICONS.region} size={14} />
              <div>
                {adminLine.length > 0 ? (
                  <span>{adminLine.join(", ")}</span>
                ) : located.length > 0 ? (
                  <span>
                    {located.map((x) => `${x.level} ${x.name}`).join(", ")}
                    <small> (dihitung dari batas wilayah)</small>
                  </span>
                ) : adminLoaded ? (
                  <span>
                    Berada di luar batas wilayah yang dimuat
                    {info.kind !== "polygon"
                      ? " (titik acuan objek ini di laut atau di luar cakupan)"
                      : ""}
                    .
                    {adminMissing.length > 0 && (
                      <>
                        {" "}
                        <button
                          type="button"
                          className="ix-link"
                          onClick={() => spatial.preload(adminMissing)}
                        >
                          Muat batas kabupaten
                        </button>
                      </>
                    )}
                  </span>
                ) : (
                  <span>
                    Lokasi administratif belum diketahui.{" "}
                    <button
                      type="button"
                      className="ix-link"
                      onClick={() => spatial.preload(adminMissing)}
                    >
                      Muat batas kecamatan
                    </button>
                  </span>
                )}
              </div>
            </div>
            <div className="ix-actions" role="group" aria-label="Aksi">
              <button
                type="button"
                onClick={() => ctx.select(ref, { fit: true })}
              >
                <Icon d={ICONS.zoom} size={14} /> Zoom ke objek
              </button>
              <button type="button" onClick={startBuffer}>
                <Icon d={ICONS.target} size={14} /> Buffer dari sini
              </button>
              <button type="button" onClick={startNearest}>
                <Icon d={ICONS.nearby} size={14} /> Objek terdekat
              </button>
              {info.kind === "polygon" && (
                <button type="button" onClick={() => setTab("konteks")}>
                  <Icon d={ICONS.region} size={14} /> Profil wilayah
                </button>
              )}
              <button type="button" onClick={() => ctx.openTable(layer.id)}>
                <Icon d={ICONS.table} size={14} /> Lihat di tabel
              </button>
              <button type="button" onClick={copyCoord}>
                <Icon d={ICONS.copy} size={14} /> Salin koordinat
              </button>
              <button type="button" onClick={exportFeature}>
                <Icon d={ICONS.download} size={14} /> GeoJSON
              </button>
            </div>
          </>
        )}

        {tab === "atribut" && (
          <>
            <table className="ix-attrs">
              <tbody>
                {allAttrs.map(([k, v]) => (
                  <tr key={k}>
                    <th scope="row">
                      {fieldLabel(k)}
                      {fieldLabel(k) !== k && <code>{k}</code>}
                    </th>
                    <td>{formatValue(v, unitOf(k))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!allAttrs.length && (
              <p className="ix-empty">Objek ini tidak memiliki atribut.</p>
            )}
            {hiddenCount > 0 && (
              <button
                type="button"
                className="ix-link"
                onClick={() => setShowTech((v) => !v)}
              >
                {showTech ? "Sembunyikan" : "Tampilkan"} {hiddenCount} kolom
                teknis
              </button>
            )}
          </>
        )}

        {tab === "konteks" && (
          <>
            {profile && (
              <div className="ix-block">
                <h4>Profil wilayah</h4>
                <p className="ix-lead">
                  {title} seluas {formatArea(profile.area)}.{" "}
                  {profile.groups.length
                    ? `Dari layer yang dimuat, ${profile.groups.length} layer memiliki objek di dalam wilayah ini.`
                    : "Belum ada objek dari layer lain yang dimuat di dalam wilayah ini."}
                </p>
                {profile.groups.map((g) => (
                  <div key={g.layer.id} className="ix-prof">
                    <div className="ix-prof-h">
                      <i style={{ background: g.layer.color }} />
                      <span>{g.layer.label}</span>
                      <b>
                        {nf(g.count)} objek
                        {g.length > 0
                          ? `, ${formatDistance(g.length)} di dalam`
                          : ""}
                      </b>
                    </div>
                    {g.breakdown && g.breakdown.rows.length > 1 && (
                      <MiniBars
                        rows={g.breakdown.rows}
                        color={g.layer.color}
                        label={`${g.layer.label} per ${fieldLabel(g.breakdown.field)}`}
                      />
                    )}
                  </div>
                ))}
                <details className="ix-method">
                  <summary>Cara hitung</summary>
                  <p>
                    <b>Perhitungan.</b> Titik dan poligon dihitung bila titik
                    representatifnya berada di dalam wilayah (point-in-polygon).
                    Garis dihitung bila beririsan; panjang di dalam wilayah
                    diukur dengan sampling tiap 100 m.
                  </p>
                  <p>
                    <b>Tafsiran.</b> Hanya mencakup layer yang sedang dimuat dan
                    filter yang aktif. Keberadaan objek di dalam wilayah tidak
                    menunjukkan dampak atau hubungan sebab-akibat.
                  </p>
                </details>
              </div>
            )}

            {related.length > 0 && (
              <div className="ix-block">
                <h4>Data agregat wilayah yang sama</h4>
                <ul className="ix-related">
                  {related.map((r) => (
                    <li key={r.layer.id}>
                      <button
                        type="button"
                        onClick={() =>
                          ctx.inspect({ layerId: r.layer.id, index: r.index })
                        }
                      >
                        <i style={{ background: r.layer.color }} />
                        <span>{r.layer.label}</span>
                        <small>
                          {keyAttributes(
                            r.feature.properties,
                            categoryOf(r.layer),
                            2,
                          )
                            .map(
                              (k) =>
                                `${k.label} ${formatValue(k.value, k.unit)}`,
                            )
                            .join(", ")}
                        </small>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="ix-block">
              <h4>Objek terdekat per layer</h4>
              {nearest.length ? (
                <ol className="ix-near">
                  {nearest.map((n) => (
                    <li key={n.layer.id}>
                      <button
                        type="button"
                        onClick={() => {
                          const all =
                            spatial.states[n.layer.id].data.geojson.features;
                          ctx.inspect(
                            {
                              layerId: n.layer.id,
                              index: indexOfFeature(all, n.feature),
                            },
                            { fit: false },
                          );
                        }}
                      >
                        <i style={{ background: n.layer.color }} />
                        <span>
                          {n.title}
                          <small>{n.layer.label}</small>
                        </span>
                        <b>
                          {n.distance === 0
                            ? "bersinggungan"
                            : formatDistance(n.distance)}
                        </b>
                      </button>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="ix-empty">
                  Nyalakan atau muat layer lain (mis. pelabuhan, fasilitas
                  kesehatan) untuk melihat objek terdekat.
                </p>
              )}
              <p className="ix-foot">
                Jarak garis lurus geodesik dari{" "}
                {info.kind === "point"
                  ? "titik ini"
                  : "titik representatif objek ini"}{" "}
                ke tepi objek terdekat. Bukan jarak tempuh jalan atau laut.
              </p>
            </div>
          </>
        )}

        {tab === "meta" && (
          <>
            <dl className="lm-facts">
              <div>
                <dt>Layer</dt>
                <dd>{layer.label}</dd>
              </div>
              <div>
                <dt>Tipe geometri</dt>
                <dd>{feature.geometry.type}</dd>
              </div>
              <div>
                <dt>Simpul</dt>
                <dd>{nf(vertexCount(feature.geometry))}</dd>
              </div>
              <div>
                <dt>CRS sumber</dt>
                <dd>{crsLabel(layer, spatial.states[layer.id]?.data)}</dd>
              </div>
              <div>
                <dt>CRS tampilan</dt>
                <dd>WGS 84 (EPSG:4326)</dd>
              </div>
              <div>
                <dt>Titik representatif</dt>
                <dd>{coordText}</dd>
              </div>
              <div>
                <dt>Bbox</dt>
                <dd className="mono">
                  {bboxOfFeature(feature)
                    .map((v) => v.toFixed(4))
                    .join(", ")}
                </dd>
              </div>
              <div>
                <dt>Indeks objek</dt>
                <dd>{ref.index}</dd>
              </div>
              <div>
                <dt>Sumber</dt>
                <dd className={meta.source ? "" : "missing"}>
                  {meta.source ?? "Belum dicantumkan"}
                </dd>
              </div>
              <div>
                <dt>Tahun data</dt>
                <dd className={meta.year ? "" : "missing"}>
                  {meta.year ?? "Belum dicantumkan"}
                </dd>
              </div>
            </dl>
            {meta.limitations && (
              <p className="lm-note">
                <b>Keterbatasan.</b> {meta.limitations}
              </p>
            )}
          </>
        )}
      </div>
    </section>
  );
}
