/* ==========================================================================
   Quicklook: ringkasan 10 detik untuk pembaca awam.
   Angka kunci, peta ringkas, pengamatan penting (dengan cara hitung), dan
   inventaris data. Tidak ada angka yang ditebak: data yang belum dimuat
   ditandai jelas dan bisa dimuat dengan satu tombol.
   ========================================================================== */
import { useEffect, useMemo } from "react";
import { useStrata } from "../state/StrataContext.jsx";
import { quicklookFacts, quicklookLayerIds } from "../lib/quicklook.js";
import { CATEGORIES, categoryOf } from "../lib/layerCatalog.js";
import { formatBytes, GEOMETRY_LABEL } from "../lib/spatialData.js";
import { STUDY_AREA } from "../config/appConfig.js";
import { InsightList, Icon, ICONS } from "./MiniCharts.jsx";
import MiniMap from "./MiniMap.jsx";
import "./quicklook.css";

const nf = (n) => n.toLocaleString("id-ID");

export default function Quicklook({
  spatial,
  wells,
  blocks,
  sites,
  onClose,
  onOpenDialog,
}) {
  const ctx = useStrata();
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const facts = useMemo(
    () => quicklookFacts({ spatial, wells, blocks, sites }),
    [spatial.states, spatial.layers, wells, blocks, sites],
  ); // eslint-disable-line react-hooks/exhaustive-deps
  const ids = quicklookLayerIds(spatial);
  const pending = ids.filter((id) => spatial.states[id]?.status !== "ready");
  const loading = ids.filter((id) => spatial.states[id]?.status === "loading");
  const pendingBytes = pending.reduce(
    (s, id) => s + (spatial.layers.find((l) => l.id === id)?.size ?? 0),
    0,
  );

  const base = facts.layers.kec.ready
    ? facts.layers.kec
    : facts.layers.pulau.ready
      ? facts.layers.pulau
      : null;
  const points = [
    ...(facts.layers.port.ready
      ? facts.layers.port.features.map((f) => ({
          coord: f.geometry.coordinates,
          color: facts.layers.port.layer.color,
          label: f.properties?.NAMOBJ ?? "Pelabuhan",
        }))
      : []),
    ...(facts.layers.air.ready
      ? facts.layers.air.features.map((f) => ({
          coord: f.geometry.coordinates,
          color: facts.layers.air.layer.color,
          label: f.properties?.NAMOBJ ?? "Bandara",
        }))
      : []),
  ].filter((p) => Array.isArray(p.coord) && typeof p.coord[0] === "number");

  const inventory = CATEGORIES.map((c) => ({
    ...c,
    layers: spatial.layers.filter((l) => categoryOf(l) === c.key),
  })).filter((c) => c.layers.length);
  const loadedTotal = spatial.layers.filter(
    (l) => spatial.states[l.id]?.status === "ready",
  ).length;
  const shownTotal = spatial.layers.filter((l) => spatial.visible[l.id]).length;
  const features = spatial.layers.reduce(
    (s, l) => s + (spatial.states[l.id]?.data?.count ?? 0),
    0,
  );

  const pickRegion = (layerId, index) => {
    onClose();
    spatial.show(layerId);
    setTimeout(() => ctx?.inspect({ layerId, index }, { fit: true }), 60);
  };

  return (
    <div
      className="modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Ringkasan cepat"
    >
      <div className="modal qk-modal">
        <div className="modal-head">
          <div>
            <h3>Ringkasan cepat</h3>
            <div className="qk-sub">
              {STUDY_AREA}. {spatial.layers.length} dataset tersedia,{" "}
              {loadedTotal} dimuat, {shownTotal} tampil di peta
              {features ? `, ${nf(features)} objek dimuat` : ""}.
            </div>
          </div>
          <button type="button" onClick={onClose}>
            Tutup
          </button>
        </div>

        <div className="qk-body">
          {pending.length > 0 && (
            <div className="qk-banner" role="status">
              <span>
                {loading.length
                  ? `Memuat ${loading.length} dataset ringkasan…`
                  : `${pending.length} dataset ringkasan belum dimuat (${formatBytes(pendingBytes)}). Angka yang bergantung padanya ditandai "belum dimuat".`}
              </span>
              {!loading.length && (
                <button type="button" onClick={() => spatial.preload(pending)}>
                  Muat data ringkasan
                </button>
              )}
            </div>
          )}

          <div className="qk-grid">
            <div className="qk-cards" role="list">
              {facts.cards.map((c) => (
                <div
                  key={c.key}
                  role="listitem"
                  className={`qk-card${c.missing ? " missing" : ""}`}
                >
                  <small>{c.label}</small>
                  {c.missing ? (
                    <>
                      <strong className="qk-na">belum dimuat</strong>
                      {c.missing.length > 0 && (
                        <button
                          type="button"
                          className="qk-load"
                          onClick={() => spatial.preload(c.missing)}
                        >
                          Muat
                        </button>
                      )}
                    </>
                  ) : (
                    <>
                      <strong>{c.value}</strong>
                      {c.sub && <span>{c.sub}</span>}
                    </>
                  )}
                </div>
              ))}
            </div>

            <figure className="qk-figure">
              <MiniMap
                base={base}
                blocks={blocks}
                wells={wells}
                points={points}
                onPick={base ? pickRegion : undefined}
                label="Peta ringkas: batas wilayah, blok kerja, sumur, pelabuhan, bandara"
              />
              <figcaption>
                <span>
                  <i className="sw land" />{" "}
                  {base
                    ? base === facts.layers.kec
                      ? "Kecamatan"
                      : "Pulau"
                    : "Wilayah"}
                </span>
                <span>
                  <i className="sw block" /> Blok kerja
                </span>
                <span>
                  <i className="sw well" /> Sumur
                </span>
                {points.length > 0 && (
                  <span>
                    <i className="sw pt" /> Pelabuhan & bandara
                  </span>
                )}
                {base && (
                  <span className="qk-tip">
                    Klik wilayah untuk membuka profilnya di peta
                  </span>
                )}
              </figcaption>
            </figure>
          </div>

          <section className="qk-section">
            <h4>Pengamatan penting</h4>
            {facts.insights.length ? (
              <InsightList items={facts.insights} />
            ) : (
              <p className="qk-empty">
                Belum cukup data untuk pengamatan. Muat data ringkasan di atas.
              </p>
            )}
            <p className="qk-note">
              Setiap pengamatan dihitung langsung dari data yang dimuat. Buka
              "Cara hitung" untuk melihat rumus dan batas tafsirnya.
            </p>
          </section>

          <section className="qk-section">
            <h4>Data yang tersedia</h4>
            <div className="qk-inv">
              {inventory.map((c) => (
                <div key={c.key} className="qk-inv-g">
                  <div className="qk-inv-h">
                    <Icon d={c.icon} size={14} />
                    <span>{c.label}</span>
                  </div>
                  <ul>
                    {c.layers.map((l) => {
                      const st = spatial.states[l.id];
                      return (
                        <li key={l.id}>
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              spatial.zoomTo(l.id);
                            }}
                            title="Tampilkan dan zoom ke layer"
                          >
                            <i style={{ background: l.color }} />
                            <span>{l.label}</span>
                            <em>
                              {st?.status === "ready"
                                ? `${nf(st.data.count)} objek`
                                : st?.status === "loading"
                                  ? "memuat…"
                                  : st?.status === "error"
                                    ? "gagal"
                                    : `${GEOMETRY_LABEL[l.geometry] ?? ""}, ${formatBytes(l.size)}`}
                            </em>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>
          </section>

          <div className="qk-next">
            <span>Langkah berikutnya</span>
            <button
              type="button"
              onClick={() => {
                onClose();
                ctx?.setStory(true);
              }}
            >
              <Icon d={ICONS.play} size={14} /> Jelajahi Rote (cerita 7 langkah)
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                ctx?.setSideTab("analyze");
              }}
            >
              <Icon d={ICONS.target} size={14} /> Buka alat analisis
            </button>
            <button type="button" onClick={() => onOpenDialog?.("about")}>
              <Icon d={ICONS.book} size={14} /> Tentang data dan metode
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
