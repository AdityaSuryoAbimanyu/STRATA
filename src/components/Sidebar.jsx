/* ==========================================================================
   Sidebar dengan pengungkapan bertahap: tab Layer | Analisis | Wawasan.
   Props tetap sama dengan versi lama.
   ========================================================================== */
import { useMemo } from "react";
import { STATUS_COLORS } from "../data/constants.js";
import SpatialPanel from "./SpatialPanel.jsx";
import AnalysisTools from "./AnalysisTools.jsx";
import { useStrata } from "../state/StrataContext.jsx";
import { Icon, ICONS, InsightList } from "./MiniCharts.jsx";
import { layerInsights, layerStats } from "../lib/insights.js";
import "./panels.css";
import "./legend.css";

const TABS = [
  ["layers", "Layer", ICONS.layers],
  ["analyze", "Analisis", ICONS.target],
  ["insights", "Wawasan", ICONS.spark],
];

function Insights({ spatial, wells, blocks, onOpenAll3d }) {
  const ctx = useStrata();
  const activeCount = wells.filter((w) => w.status === "active").length;
  const dryCount = wells.length - activeCount;
  const dummyBlockCount = blocks.filter(
    (feature) => feature.properties.is_dummy,
  ).length;
  const activePct = wells.length ? (activeCount / wells.length) * 100 : 0;
  const shown = spatial.layers.filter(
    (l) => spatial.visible[l.id] && spatial.states[l.id]?.status === "ready",
  );
  const perLayer = useMemo(
    () =>
      shown.slice(0, 6).map((l) => {
        const feats = spatial.filters
          ? spatial.filters.featuresOf(l.id)
          : spatial.states[l.id].data.geojson.features;
        const st = layerStats(l, feats);
        return {
          layer: l,
          items: layerInsights(l, feats, st, {
            total: spatial.states[l.id].data.count,
          }).slice(1, 3),
        };
      }),
    [shown.map((l) => l.id).join(","), spatial.states, spatial.filters], // eslint-disable-line react-hooks/exhaustive-deps
  );

  return (
    <>
      <section className="sb-section">
        <h3 className="sb-title">Status sumur</h3>
        <div className="sb-hero">
          <strong>{activeCount}</strong>
          <span>dari {wells.length} sumur produktif</span>
        </div>
        <div
          className="sb-bar"
          role="img"
          aria-label={`${activeCount} produktif, ${dryCount} kering`}
        >
          <span
            style={{ width: `${activePct}%`, background: STATUS_COLORS.active }}
          />
          <span
            style={{
              width: `${100 - activePct}%`,
              background: STATUS_COLORS.dry,
            }}
          />
        </div>
        <div className="sb-key">
          <span>
            <i style={{ background: STATUS_COLORS.active }} />
            Produktif {activeCount}
          </span>
          <span>
            <i style={{ background: STATUS_COLORS.dry }} />
            Kering {dryCount}
          </span>
        </div>
        <dl className="sb-facts">
          <div>
            <dt>Blok kerja</dt>
            <dd>{blocks.length - dummyBlockCount}</dd>
          </div>
          <div>
            <dt>Blok dummy</dt>
            <dd>{dummyBlockCount}</dd>
          </div>
        </dl>
        <button
          className="sb-cta"
          onClick={onOpenAll3d}
          disabled={wells.length === 0}
        >
          Buka semua sumur di 3D
        </button>
      </section>

      <section className="sb-section">
        <h3 className="sb-title">Wawasan layer yang tampil</h3>
        {perLayer.length === 0 ? (
          <p className="sb-copy">
            Nyalakan layer di tab Layer. Wawasan dihitung otomatis dari data
            yang tampil dan filter yang aktif.
          </p>
        ) : (
          perLayer.map(({ layer, items }) => (
            <div key={layer.id} className="sb-ins">
              <div className="sb-ins-h">
                <i style={{ background: layer.color }} />
                {layer.label}
              </div>
              <InsightList items={items} compact />
            </div>
          ))
        )}
        <button
          type="button"
          className="sb-link"
          onClick={() => ctx?.openDialog?.("quicklook")}
        >
          Buka ringkasan lengkap
        </button>
      </section>
    </>
  );
}

export default function Sidebar({
  layers,
  onToggle,
  spatial,
  wells,
  blocks,
  onOpenAll3d,
  mobileOpen,
  onMobileClose,
}) {
  const ctx = useStrata();
  const tab = ctx?.sideTab ?? "layers";
  const analysisActive = Boolean(ctx?.analysis);
  return (
    <aside
      className={`sidebar${mobileOpen ? " mobile-open" : ""}`}
      aria-label="Panel layer, analisis, dan wawasan"
    >
      <button className="sidebar-mobile-close" onClick={onMobileClose}>
        Tutup
      </button>
      <div className="sb-tabs" role="tablist" aria-label="Bagian sidebar">
        {TABS.map(([k, label, icon]) => (
          <button
            key={k}
            type="button"
            role="tab"
            id={`sbt-${k}`}
            aria-controls={`sbp-${k}`}
            aria-selected={tab === k}
            className={tab === k ? "on" : ""}
            onClick={() => ctx?.setSideTab(k)}
          >
            <Icon d={icon} size={15} />
            {label}
            {k === "analyze" && analysisActive && (
              <i className="sb-dot" aria-label="ada hasil analisis" />
            )}
          </button>
        ))}
      </div>
      {/* Semua panel tetap terpasang (isian alat analisis tidak hilang saat berpindah tab) */}
      <div
        className="sb-panel"
        role="tabpanel"
        id="sbp-layers"
        aria-labelledby="sbt-layers"
        hidden={tab !== "layers"}
      >
        {spatial && (
          <SpatialPanel spatial={spatial} core={{ layers, onToggle }} />
        )}
      </div>
      <div
        className="sb-panel"
        role="tabpanel"
        id="sbp-analyze"
        aria-labelledby="sbt-analyze"
        hidden={tab !== "analyze"}
      >
        {ctx && <AnalysisTools />}
      </div>
      <div
        className="sb-panel"
        role="tabpanel"
        id="sbp-insights"
        aria-labelledby="sbt-insights"
        hidden={tab !== "insights"}
      >
        {tab === "insights" && (
          <Insights
            spatial={spatial}
            wells={wells}
            blocks={blocks}
            onOpenAll3d={onOpenAll3d}
          />
        )}
      </div>
    </aside>
  );
}
