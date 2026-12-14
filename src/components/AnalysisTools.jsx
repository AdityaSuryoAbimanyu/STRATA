/* ==========================================================================
   Mode Analisis (tab di sidebar). Hanya analisis yang didukung geometri data:
   buffer, objek terdekat, hitung per wilayah, tumpang-tindih, ukur jarak/luas.
   Setiap hasil: kalimat awam, lalu Observasi / Perhitungan / Interpretasi,
   grafis di peta (AnalysisLayer), legenda, dan ekspor CSV/GeoJSON.
   ========================================================================== */
import { useEffect, useState } from "react";
import { useStrata } from "../state/StrataContext.jsx";
import {
  bufferQuery,
  countByRegion,
  download,
  nearestQuery,
  overlapQuery,
  slug,
  toCsv,
} from "../lib/analysis.js";
import {
  adminLevel,
  categoryOf,
  featureTitle,
  fieldLabel,
} from "../lib/layerCatalog.js";
import { getFeature, indexOfFeature } from "../lib/featureRef.js";
import { formatArea, formatDistance, formatLatLng } from "../lib/geo.js";
import { toast } from "../lib/toast.js";
import { Icon, ICONS, MiniBars } from "./MiniCharts.jsx";
import "./analysisTools.css";

const nf = (n, d = 0) =>
  n.toLocaleString("id-ID", { maximumFractionDigits: d });
const TOOLS = [
  {
    key: "buffer",
    label: "Buffer",
    hint: "Objek dalam radius tertentu",
    icon: ICONS.target,
  },
  {
    key: "nearest",
    label: "Terdekat",
    hint: "Objek terdekat dari sebuah lokasi",
    icon: ICONS.nearby,
  },
  {
    key: "count",
    label: "Per wilayah",
    hint: "Hitung objek di tiap wilayah",
    icon: ICONS.region,
  },
  {
    key: "overlap",
    label: "Tumpang-tindih",
    hint: "Irisan dua layer",
    icon: ICONS.layers,
  },
  {
    key: "measure",
    label: "Ukur",
    hint: "Jarak dan luas di peta",
    icon: ICONS.measure,
  },
];
// Ramp sekuensial satu hue (teal), terang = lebih banyak; terbaca di peta dasar gelap
const RAMP = ["#1f4450", "#2a6372", "#358698", "#53abbc", "#8fd2dd"];

function readyLayers(spatial) {
  return spatial.layers.filter((l) => spatial.states[l.id]?.status === "ready");
}
const featuresOf = (spatial, id) =>
  spatial.filters
    ? spatial.filters.featuresOf(id)
    : (spatial.states[id]?.data.geojson.features ?? []);

/* ---------- Asal analisis (klik peta atau objek terpilih) ---------- */
function OriginPicker({ origin, setOrigin }) {
  const ctx = useStrata();
  const sel = ctx.selection ? getFeature(ctx.spatial, ctx.selection) : null;
  const selLayer = sel
    ? ctx.spatial.layers.find((l) => l.id === ctx.selection.layerId)
    : null;
  const pickMap = async () => {
    const p = await ctx.requestPick("Klik peta untuk menaruh titik asal");
    if (p)
      setOrigin({
        geometry: { type: "Point", coordinates: [p.lng, p.lat] },
        label: `titik ${formatLatLng([p.lng, p.lat])}`,
      });
  };
  return (
    <div className="at-origin">
      <span className="at-label">Titik asal</span>
      {origin ? (
        <div className="at-origin-val">
          <Icon d={ICONS.target} size={14} />
          <span>{origin.label}</span>
          <button
            type="button"
            className="at-x"
            onClick={() => setOrigin(null)}
            aria-label="Hapus titik asal"
          >
            <Icon d={ICONS.close} size={12} />
          </button>
        </div>
      ) : (
        <p className="at-hint">
          Pilih titik di peta atau gunakan objek yang sedang dipilih.
        </p>
      )}
      <div className="at-row">
        <button
          type="button"
          className={ctx.pick ? "on" : ""}
          onClick={pickMap}
        >
          {ctx.pick ? "Menunggu klik di peta…" : "Klik di peta"}
        </button>
        <button
          type="button"
          disabled={!sel}
          title={sel ? "" : "Pilih objek di peta terlebih dahulu"}
          onClick={() =>
            setOrigin({
              geometry: sel.geometry,
              feature: sel,
              label: `${featureTitle(sel.properties, categoryOf(selLayer), selLayer.label)} (${selLayer.label})`,
            })
          }
        >
          Objek terpilih
        </button>
      </div>
    </div>
  );
}

function LayerChecks({ layers, value, onChange }) {
  return (
    <div className="at-checks" role="group" aria-label="Layer target">
      {layers.map((l) => (
        <label key={l.id}>
          <input
            type="checkbox"
            checked={value.includes(l.id)}
            onChange={() =>
              onChange(
                value.includes(l.id)
                  ? value.filter((x) => x !== l.id)
                  : [...value, l.id],
              )
            }
          />
          <i style={{ background: l.color }} />
          <span>{l.label}</span>
        </label>
      ))}
    </div>
  );
}

function Explain({ observation, calculation, interpretation }) {
  return (
    <dl className="at-explain">
      <div>
        <dt>Observasi</dt>
        <dd>{observation}</dd>
      </div>
      <div>
        <dt>Perhitungan</dt>
        <dd>{calculation}</dd>
      </div>
      <div>
        <dt>Interpretasi</dt>
        <dd>{interpretation}</dd>
      </div>
    </dl>
  );
}

/* ---------- Hasil ---------- */
function ResultBuffer({ r }) {
  const ctx = useStrata();
  const active = r.groups.filter((g) => g.items.length);
  const exportCsv = () =>
    download(
      `buffer-${nf(r.radius / 1000, 1)}km.csv`,
      toCsv(
        r.groups.flatMap((g) =>
          g.items.map((i) => ({ layer: g.layer.label, ...i })),
        ),
        [
          { label: "Layer", get: (x) => x.layer },
          { label: "Objek", get: (x) => x.title },
          { label: "Jarak (m)", get: (x) => Math.round(x.distance) },
        ],
      ),
    );
  return (
    <div className="at-result">
      <p className="at-sentence">
        Dalam radius <b>{formatDistance(r.radius)}</b> dari {r.origin.label}{" "}
        terdapat <b>{nf(r.total)} objek</b> dari {active.length} layer.
      </p>
      {r.zoneArea && (
        <p className="at-sub">Luas zona buffer {formatArea(r.zoneArea)}.</p>
      )}
      {r.groups.map((g) => (
        <details
          key={g.layer.id}
          className="at-group"
          open={g.items.length > 0 && g.items.length <= 8}
        >
          <summary>
            <i style={{ background: g.layer.color }} />
            <span>{g.layer.label}</span>
            <b>{nf(g.items.length)}</b>
          </summary>
          {g.breakdown && g.breakdown.rows.length > 1 && (
            <MiniBars
              rows={g.breakdown.rows}
              color={g.layer.color}
              label={`${g.layer.label} per ${fieldLabel(g.breakdown.field)}`}
            />
          )}
          <ol className="at-list">
            {g.items.slice(0, 12).map((i) => (
              <li
                key={indexOfFeature(
                  ctx.spatial.states[g.layer.id].data.geojson.features,
                  i.feature,
                )}
              >
                <button
                  type="button"
                  onClick={() =>
                    ctx.inspect({
                      layerId: g.layer.id,
                      index: indexOfFeature(
                        ctx.spatial.states[g.layer.id].data.geojson.features,
                        i.feature,
                      ),
                    })
                  }
                >
                  <span>{i.title}</span>
                  <b>
                    {i.distance === 0 ? "di dalam" : formatDistance(i.distance)}
                  </b>
                </button>
              </li>
            ))}
            {g.items.length > 12 && (
              <li className="at-more">
                +{nf(g.items.length - 12)} objek lain (lihat CSV)
              </li>
            )}
          </ol>
        </details>
      ))}
      <Explain
        observation={`${nf(r.total)} objek berjarak paling jauh ${formatDistance(r.radius)} dari asal.`}
        calculation={`Jarak terpendek geodesik dari ${r.origin.geometry.type === "Point" ? "titik asal" : "tepi objek asal"} ke tepi tiap objek (haversine; proyeksi lokal untuk jarak ke ruas). Objek yang menyentuh zona ikut terhitung. ${r.approx ? "Geometri sangat besar ditipiskan (maks. 400 simpul), jadi jarak bisa sedikit lebih besar dari sebenarnya." : ""}`}
        interpretation="Menunjukkan keberadaan objek di sekitar lokasi, bukan pengaruh, dampak, atau aksesibilitas. Hanya layer yang dimuat dan filter aktif yang dihitung."
      />
      <div className="at-row">
        <button type="button" onClick={exportCsv}>
          <Icon d={ICONS.download} size={14} /> CSV
        </button>
        <button
          type="button"
          onClick={() =>
            download(
              "buffer.geojson",
              JSON.stringify(r.graphics),
              "application/geo+json",
            )
          }
        >
          <Icon d={ICONS.download} size={14} /> GeoJSON
        </button>
      </div>
    </div>
  );
}

function ResultNearest({ r }) {
  const ctx = useStrata();
  const all = ctx.spatial.states[r.layer.id]?.data.geojson.features ?? [];
  return (
    <div className="at-result">
      <p className="at-sentence">
        {r.items.length ? (
          <>
            {r.layer.label} terdekat dari {r.origin.label} adalah{" "}
            <b>{r.items[0].title}</b>, sekitar{" "}
            <b>{formatDistance(r.items[0].distance)}</b>.
          </>
        ) : (
          "Tidak ada objek pada layer target."
        )}
      </p>
      <ol className="at-list ranked">
        {r.items.map((i, k) => (
          <li key={k}>
            <button
              type="button"
              onClick={() =>
                ctx.inspect({
                  layerId: r.layer.id,
                  index: indexOfFeature(all, i.feature),
                })
              }
            >
              <em>{k + 1}</em>
              <span>{i.title}</span>
              <b>
                {i.distance === 0
                  ? "bersinggungan"
                  : formatDistance(i.distance)}
              </b>
            </button>
          </li>
        ))}
      </ol>
      <Explain
        observation={`${nf(r.items.length)} objek terdekat dari ${nf(r.searched)} objek ${r.layer.label}.`}
        calculation={`Kandidat diurutkan menurut batas bawah jarak bbox, lalu jarak tepat dihitung (geodesik, ke tepi objek). ${r.approx ? "Geometri sangat besar ditipiskan (maks. 400 simpul)." : ""}`}
        interpretation="Jarak garis lurus, bukan jarak tempuh lewat jalan atau rute laut."
      />
      <div className="at-row">
        <button
          type="button"
          onClick={() =>
            download(
              `terdekat-${slug(r.layer.label)}.csv`,
              toCsv(
                r.items.map((i, k) => ({ ...i, rank: k + 1 })),
                [
                  { label: "Peringkat", get: (x) => x.rank },
                  { label: "Objek", get: (x) => x.title },
                  { label: "Jarak (m)", get: (x) => Math.round(x.distance) },
                ],
              ),
            )
          }
        >
          <Icon d={ICONS.download} size={14} /> CSV
        </button>
      </div>
    </div>
  );
}

function ResultCount({ r }) {
  const ctx = useStrata();
  const all = ctx.spatial.states[r.regionLayer.id]?.data.geojson.features ?? [];
  const top = r.rows[0];
  const withAny = r.rows.filter((x) => x.count > 0).length;
  const isLine = r.targetLayer.geometry === "line";
  return (
    <div className="at-result">
      <p className="at-sentence">
        {top && top.count > 0 ? (
          <>
            <b>{top.title}</b> memuat {r.targetLayer.label.toLowerCase()}{" "}
            terbanyak ({nf(top.count)} {isLine ? "garis" : "objek"}
            {isLine ? `, ${formatDistance(top.length)}` : ""}). {nf(withAny)}{" "}
            dari {nf(r.rows.length)} wilayah memuat setidaknya satu objek.
          </>
        ) : (
          "Tidak ada objek target di dalam wilayah mana pun."
        )}
      </p>
      {r.legend && (
        <ul className="at-legend" aria-label="Legenda kelas">
          {r.legend.map((l) => (
            <li key={l.label}>
              <i style={{ background: l.color }} />
              {l.label}
            </li>
          ))}
        </ul>
      )}
      <div className="at-table-wrap">
        <table className="at-table">
          <thead>
            <tr>
              <th scope="col">Wilayah</th>
              <th scope="col">{isLine ? "Garis" : "Objek"}</th>
              <th scope="col">{isLine ? "Panjang" : "Per 100 km²"}</th>
            </tr>
          </thead>
          <tbody>
            {r.rows.map((row) => (
              <tr
                key={row.index}
                onClick={() =>
                  ctx.inspect(
                    {
                      layerId: r.regionLayer.id,
                      index: indexOfFeature(all, row.feature),
                    },
                    { fit: true },
                  )
                }
                tabIndex={0}
                onKeyDown={(e) =>
                  e.key === "Enter" &&
                  ctx.inspect(
                    {
                      layerId: r.regionLayer.id,
                      index: indexOfFeature(all, row.feature),
                    },
                    { fit: true },
                  )
                }
              >
                <td>{row.title}</td>
                <td>{nf(row.count)}</td>
                <td>
                  {isLine
                    ? formatDistance(row.length)
                    : nf(row.density * 100, row.density * 100 < 1 ? 2 : 1)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Explain
        observation={
          isLine
            ? `${nf(r.totalTargets)} garis ${r.targetLayer.label} dihitung per wilayah ${r.regionLayer.label}.`
            : `${nf(r.assigned)} dari ${nf(r.totalTargets)} objek berada di dalam salah satu wilayah; ${nf(r.outside)} di luar semua wilayah.`
        }
        calculation={
          isLine
            ? "Garis dihitung di setiap wilayah yang dilaluinya; panjang di dalam wilayah diukur dengan sampling tiap 100 m."
            : "Point-in-polygon pada titik representatif tiap objek (titik interior untuk poligon). Kepadatan = jumlah objek / luas geodesik wilayah."
        }
        interpretation="Jumlah objek per wilayah, bukan ukuran layanan atau kebutuhan. Wilayah yang lebih luas wajar memuat lebih banyak objek, karena itu kepadatan ikut ditampilkan."
      />
      <div className="at-row">
        <button
          type="button"
          onClick={() =>
            download(
              `per-wilayah-${slug(r.targetLayer.label)}.csv`,
              toCsv(r.rows, [
                { label: "Wilayah", get: (x) => x.title },
                { label: "Jumlah", get: (x) => x.count },
                {
                  label: "Luas wilayah (km2)",
                  get: (x) => (x.area / 1e6).toFixed(3),
                },
                {
                  label: isLine ? "Panjang di dalam (m)" : "Objek per km2",
                  get: (x) =>
                    isLine ? Math.round(x.length) : x.density.toFixed(4),
                },
              ]),
            )
          }
        >
          <Icon d={ICONS.download} size={14} /> CSV
        </button>
      </div>
    </div>
  );
}

function ResultOverlap({ r }) {
  const totalM2 = r.pairs
    .filter((p) => p.unit === "m2")
    .reduce((s, p) => s + (p.measure ?? 0), 0);
  const totalM = r.pairs
    .filter((p) => p.unit === "m")
    .reduce((s, p) => s + (p.measure ?? 0), 0);
  return (
    <div className="at-result">
      <p className="at-sentence">
        {r.pairs.length ? (
          <>
            Ditemukan <b>{nf(r.pairs.length)} pasangan</b> objek{" "}
            {r.layerA.label} dan {r.layerB.label} yang beririsan
            {totalM2 > 0
              ? `, dengan luas irisan sekitar ${formatArea(totalM2)}`
              : ""}
            {totalM > 0
              ? `, dengan panjang garis di dalam poligon ${formatDistance(totalM)}`
              : ""}
            .
          </>
        ) : (
          <>
            Tidak ada objek {r.layerA.label} yang beririsan dengan{" "}
            {r.layerB.label}.
          </>
        )}
      </p>
      {r.pairs.length > 0 && (
        <div className="at-table-wrap">
          <table className="at-table pairs">
            <thead>
              <tr>
                <th scope="col">{r.layerA.label}</th>
                <th scope="col">{r.layerB.label}</th>
                <th scope="col">Irisan</th>
              </tr>
            </thead>
            <tbody>
              {r.pairs.slice(0, 60).map((p, i) => (
                <tr key={i}>
                  <td>{p.titleA}</td>
                  <td>{p.titleB}</td>
                  <td>
                    {p.unit === "m2"
                      ? `≈ ${formatArea(p.measure)}`
                      : p.unit === "m"
                        ? formatDistance(p.measure)
                        : "ya"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Explain
        observation={`${nf(r.pairs.length)} pasangan beririsan dari ${nf(r.checked)} pasangan yang bbox-nya bersinggungan.${r.truncated ? " Daftar dipotong pada 400 pasangan." : ""}`}
        calculation={`Uji irisan geometri (titik di dalam poligon atau ruas yang berpotongan). Luas irisan poligon diperkirakan dengan sampling grid ${r.pairs[0]?.grid ? `${r.pairs[0].grid} x ${r.pairs[0].grid}` : "hingga 140 x 140"} di area irisan${r.pairs[0]?.cellM ? ` (sel sekitar ${formatDistance(r.pairs[0].cellM)})` : ""}; grid lebih kasar dipakai untuk geometri yang sangat rumit; panjang garis di dalam poligon dengan sampling 100 m.`}
        interpretation="Menunjukkan tumpang-tindih ruang saja. Irisan tidak dengan sendirinya berarti konflik pemanfaatan, dampak, atau risiko."
      />
      <div className="at-row">
        <button
          type="button"
          onClick={() =>
            download(
              `irisan-${slug(r.layerA.label)}-${slug(r.layerB.label)}.csv`,
              toCsv(r.pairs, [
                { label: r.layerA.label, get: (x) => x.titleA },
                { label: r.layerB.label, get: (x) => x.titleB },
                {
                  label: "Ukuran irisan",
                  get: (x) => (x.measure == null ? "" : Math.round(x.measure)),
                },
                {
                  label: "Satuan",
                  get: (x) =>
                    x.unit === "m2" ? "m2 (perkiraan)" : (x.unit ?? ""),
                },
              ]),
            )
          }
        >
          <Icon d={ICONS.download} size={14} /> CSV
        </button>
      </div>
    </div>
  );
}

/* ---------- Panel utama ---------- */
export default function AnalysisTools() {
  const ctx = useStrata();
  const spatial = ctx.spatial;
  const [tool, setTool] = useState("buffer");
  const [origin, setOrigin] = useState(null);
  const [radius, setRadius] = useState(5);
  const ready = readyLayers(spatial);
  const visibleReady = ready.filter((l) => spatial.visible[l.id]);
  const [targets, setTargets] = useState(null); // null = layer yang tampil
  const [target, setTarget] = useState("");
  const [k, setK] = useState(5);
  const [regionId, setRegionId] = useState("");
  const [countTarget, setCountTarget] = useState("");
  const [layerA, setLayerA] = useState("");
  const [layerB, setLayerB] = useState("");
  const [busy, setBusy] = useState(false);
  const result = ctx.analysis;

  // Permintaan dari panel detail: "Buffer dari sini" / "Objek terdekat"
  useEffect(() => {
    const on = (e) => {
      const { tool: t, origin: ref } = e.detail ?? {};
      const f = getFeature(spatial, ref);
      const l = spatial.layers.find((x) => x.id === ref?.layerId);
      if (t) setTool(t);
      if (f && l)
        setOrigin({
          geometry: f.geometry,
          feature: f,
          label: `${featureTitle(f.properties, categoryOf(l), l.label)} (${l.label})`,
        });
    };
    window.addEventListener("strata:analysis", on);
    return () => window.removeEventListener("strata:analysis", on);
  }, [spatial]);

  const polyLayers = ready.filter((l) => l.geometry === "polygon");
  // Bawaan: layer tematik yang tampil (batas administrasi & referensi tidak dihitung kecuali dipilih)
  const targetIds =
    targets ??
    visibleReady
      .filter((l) => !adminLevel(l) && categoryOf(l) !== "reference")
      .map((l) => l.id);

  const run = (fn) => {
    setBusy(true);
    // beri kesempatan UI menampilkan status sebelum hitungan berat
    setTimeout(() => {
      try {
        const r = fn();
        ctx.setAnalysis(r);
      } catch (err) {
        console.error("Analisis gagal:", err);
        toast(
          "Analisis tidak dapat dilakukan. Detail teknis ada di konsol.",
          "error",
        );
      } finally {
        setBusy(false);
      }
    }, 30);
  };

  const runBuffer = () =>
    run(() =>
      bufferQuery({
        origin,
        radius: radius * 1000,
        targets: targetIds
          .map((id) => ({
            layer: spatial.layers.find((l) => l.id === id),
            features: featuresOf(spatial, id),
          }))
          .filter((t) => t.layer),
      }),
    );
  const runNearest = () => {
    const layer = spatial.layers.find((l) => l.id === target);
    run(() =>
      nearestQuery({ origin, layer, features: featuresOf(spatial, target), k }),
    );
  };
  const runCount = () => {
    const regionLayer = spatial.layers.find((l) => l.id === regionId);
    const targetLayer = spatial.layers.find((l) => l.id === countTarget);
    run(() => {
      const r = countByRegion({
        regionLayer,
        regions: featuresOf(spatial, regionId),
        targetLayer,
        targets: featuresOf(spatial, countTarget),
      });
      // Choropleth: kelas kuantil atas jumlah > 0; wilayah tanpa objek diberi garis saja
      const vals = r.rows
        .map((x) => x.count)
        .filter((v) => v > 0)
        .sort((a, b) => a - b);
      const breaks = vals.length
        ? [0.2, 0.4, 0.6, 0.8].map(
            (q) => vals[Math.min(vals.length - 1, Math.floor(q * vals.length))],
          )
        : [];
      const classOf = (v) => (v <= 0 ? -1 : breaks.filter((b) => v > b).length);
      r.legend = vals.length
        ? [
            { color: "transparent", label: "0 objek" },
            ...RAMP.map((c, i) => {
              const lo = i === 0 ? vals[0] : breaks[i - 1] + 1;
              const hi = i < 4 ? breaks[i] : vals[vals.length - 1];
              return lo <= hi
                ? {
                    color: c,
                    label: lo === hi ? nf(lo) : `${nf(lo)} sampai ${nf(hi)}`,
                  }
                : null;
            }).filter(Boolean),
          ]
        : null;
      r.graphics = {
        type: "FeatureCollection",
        features: r.rows.map((row) => ({
          type: "Feature",
          properties: {
            role: "choropleth",
            fill:
              classOf(row.count) < 0 ? "transparent" : RAMP[classOf(row.count)],
            count: nf(row.count),
          },
          geometry: row.feature.geometry,
        })),
      };
      return r;
    });
  };
  const runOverlap = () => {
    const a = spatial.layers.find((l) => l.id === layerA);
    const b = spatial.layers.find((l) => l.id === layerB);
    run(() =>
      overlapQuery({
        layerA: a,
        featuresA: featuresOf(spatial, layerA),
        layerB: b,
        featuresB: featuresOf(spatial, layerB),
      }),
    );
  };

  const clear = () => {
    ctx.setAnalysis(null);
    ctx.resolvePick(null);
  };

  const noData = ready.length === 0;

  return (
    <section className="sb-section at" aria-label="Alat analisis spasial">
      <h3 className="sb-title">Analisis spasial</h3>
      <div className="at-tools" role="tablist" aria-label="Pilih alat">
        {TOOLS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tool === t.key}
            className={tool === t.key ? "on" : ""}
            onClick={() => setTool(t.key)}
            title={t.hint}
          >
            <Icon d={t.icon} size={15} />
            <span>{t.label}</span>
          </button>
        ))}
      </div>

      {noData && tool !== "measure" && (
        <p className="at-hint warn">
          Belum ada layer data yang dimuat. Nyalakan layer di tab Layer, lalu
          kembali ke sini.
        </p>
      )}

      {tool === "buffer" && !noData && (
        <div className="at-form">
          <OriginPicker origin={origin} setOrigin={setOrigin} />
          <label className="at-field">
            <span className="at-label">Radius</span>
            <input
              type="range"
              min="0.5"
              max="50"
              step="0.5"
              value={radius}
              onChange={(e) => setRadius(Number(e.target.value))}
            />
            <span className="at-num">
              <input
                type="number"
                min="0.1"
                max="200"
                step="0.1"
                value={radius}
                onChange={(e) =>
                  setRadius(Math.max(0.1, Number(e.target.value) || 0.1))
                }
                aria-label="Radius dalam km"
              />
              km
            </span>
          </label>
          <span className="at-label">Layer yang dihitung</span>
          <LayerChecks layers={ready} value={targetIds} onChange={setTargets} />
          <button
            type="button"
            className="at-run"
            disabled={!origin || !targetIds.length || busy}
            onClick={runBuffer}
          >
            {busy ? "Menghitung…" : "Jalankan buffer"}
          </button>
        </div>
      )}

      {tool === "nearest" && !noData && (
        <div className="at-form">
          <OriginPicker origin={origin} setOrigin={setOrigin} />
          <label className="at-field col">
            <span className="at-label">Cari objek terdekat pada layer</span>
            <select value={target} onChange={(e) => setTarget(e.target.value)}>
              <option value="">Pilih layer…</option>
              {ready.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.label}
                </option>
              ))}
            </select>
          </label>
          <label className="at-field col">
            <span className="at-label">Jumlah hasil</span>
            <select value={k} onChange={(e) => setK(Number(e.target.value))}>
              {[1, 3, 5, 10].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="at-run"
            disabled={!origin || !target || busy}
            onClick={runNearest}
          >
            {busy ? "Menghitung…" : "Cari terdekat"}
          </button>
        </div>
      )}

      {tool === "count" && !noData && (
        <div className="at-form">
          <label className="at-field col">
            <span className="at-label">Wilayah (poligon)</span>
            <select
              value={regionId}
              onChange={(e) => setRegionId(e.target.value)}
            >
              <option value="">Pilih layer wilayah…</option>
              {polyLayers.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.label}
                </option>
              ))}
            </select>
          </label>
          <label className="at-field col">
            <span className="at-label">Objek yang dihitung</span>
            <select
              value={countTarget}
              onChange={(e) => setCountTarget(e.target.value)}
            >
              <option value="">Pilih layer…</option>
              {ready
                .filter((l) => l.id !== regionId)
                .map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.label}
                  </option>
                ))}
            </select>
          </label>
          {!polyLayers.length && (
            <p className="at-hint">
              Muat layer batas wilayah (mis. kecamatan) terlebih dahulu.
            </p>
          )}
          <button
            type="button"
            className="at-run"
            disabled={!regionId || !countTarget || busy}
            onClick={runCount}
          >
            {busy ? "Menghitung…" : "Hitung per wilayah"}
          </button>
        </div>
      )}

      {tool === "overlap" && !noData && (
        <div className="at-form">
          {[
            ["Layer A", layerA, setLayerA],
            ["Layer B", layerB, setLayerB],
          ].map(([label, val, set]) => (
            <label key={label} className="at-field col">
              <span className="at-label">{label}</span>
              <select value={val} onChange={(e) => set(e.target.value)}>
                <option value="">Pilih layer…</option>
                {ready.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.label}
                  </option>
                ))}
              </select>
            </label>
          ))}
          <button
            type="button"
            className="at-run"
            disabled={!layerA || !layerB || layerA === layerB || busy}
            onClick={runOverlap}
          >
            {busy ? "Menghitung…" : "Cari irisan"}
          </button>
        </div>
      )}

      {tool === "measure" && (
        <div className="at-form">
          <p className="at-hint">
            Ukur langsung di peta. Hasil memakai jarak dan luas geodesik.
          </p>
          <div className="at-row">
            <button
              type="button"
              onClick={() =>
                window.dispatchEvent(
                  new CustomEvent("strata:measure", {
                    detail: { mode: "distance" },
                  }),
                )
              }
            >
              <Icon d={ICONS.measure} size={14} /> Ukur jarak
            </button>
            <button
              type="button"
              onClick={() =>
                window.dispatchEvent(
                  new CustomEvent("strata:measure", {
                    detail: { mode: "area" },
                  }),
                )
              }
            >
              <Icon d={ICONS.region} size={14} /> Ukur luas
            </button>
          </div>
          <p className="at-hint">
            Pintasan: M untuk jarak, A untuk luas, Backspace menghapus titik
            terakhir, Esc selesai.
          </p>
        </div>
      )}

      {result && (
        <div className="at-out" aria-live="polite">
          <div className="at-out-h">
            <span>Hasil</span>
            <button type="button" onClick={clear}>
              Bersihkan
            </button>
          </div>
          {result.type === "buffer" && <ResultBuffer r={result} />}
          {result.type === "nearest" && <ResultNearest r={result} />}
          {result.type === "count" && <ResultCount r={result} />}
          {result.type === "overlap" && <ResultOverlap r={result} />}
        </div>
      )}
    </section>
  );
}
