/* Mode presentasi/cetak: panel disembunyikan (lewat kelas .presenting di .app),
   peta tetap interaktif, dan ditambah kartusi judul, panah utara, serta sumber.
   Legenda dan skala memakai komponen peta yang sudah ada. */
import { useEffect } from "react";
import { useStrata, mapCommand } from "../state/StrataContext.jsx";
import {
  APP_TITLE,
  BASEMAPS,
  DEFAULT_BASEMAP,
  STUDY_AREA,
} from "../config/appConfig.js";
import { Icon, ICONS } from "./MiniCharts.jsx";
import { describeFilter } from "../lib/filters.js";
import "./story.css";

export default function PresentationOverlay({ core }) {
  const ctx = useStrata();
  const on = Boolean(ctx?.presenting);
  const setPresenting = ctx?.setPresenting;

  useEffect(() => {
    if (!on) return undefined;
    mapCommand({ type: "invalidate" });
    const onKey = (e) => {
      if (
        e.key !== "Escape" ||
        e.defaultPrevented ||
        document.querySelector(
          '[aria-modal="true"], .is-measuring, .is-picking, .leaflet-popup',
        )
      )
        return;
      e.preventDefault();
      setPresenting(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      mapCommand({ type: "invalidate" });
    };
  }, [on, setPresenting]);

  if (!on) return null;
  const spatial = ctx.spatial;
  const shown = spatial.layers.filter((l) => spatial.visible[l.id]);
  const filtered = shown.filter((l) => spatial.filters?.isActive(l.id));
  const base = BASEMAPS[ctx.basemap] ?? BASEMAPS[DEFAULT_BASEMAP];
  const date = new Date().toLocaleDateString("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  const coreNames = [
    core?.block && "blok kerja dan site",
    core?.wells && "sumur",
    core?.landuse && "penggunaan lahan",
  ].filter(Boolean);

  return (
    <>
      <div className="pr-title">
        <strong>
          {APP_TITLE}: {STUDY_AREA}
        </strong>
        <span>
          {shown.length
            ? shown.map((l) => l.label).join(", ")
            : "Peta dasar dan data inti"}
        </span>
        <small>Dicetak {date}</small>
      </div>
      <div className="pr-north" aria-label="Arah utara" role="img">
        <svg width="34" height="44" viewBox="0 0 34 44" aria-hidden="true">
          <path d="M17 3 27 33 17 27 7 33z" className="pr-n-a" />
          <path d="M17 3 17 27 7 33z" className="pr-n-b" />
          <text x="17" y="43" textAnchor="middle">
            U
          </text>
        </svg>
      </div>
      <div className="pr-source">
        <span>
          Sumber data:{" "}
          {[
            ...(coreNames.length
              ? ["data inti Strata (" + coreNames.join(", ") + ")"]
              : []),
            ...shown.map((l) => `layer ${l.label}`),
          ].join("; ") || "data inti Strata"}
          .
        </span>
        {filtered.length > 0 && (
          <span>
            Filter aktif:{" "}
            {filtered
              .map(
                (l) =>
                  `${l.label} (${describeFilter(spatial.filters.specOf(l.id))})`,
              )
              .join("; ")}
            .
          </span>
        )}
        <span>
          Peta dasar: {base.attribution.replace(/&copy;/g, "©")}. Koordinat WGS
          84.
        </span>
      </div>
      <div className="pr-actions">
        <button type="button" onClick={() => window.print()}>
          <Icon d={ICONS.download} size={14} /> Cetak / PDF
        </button>
        <button type="button" onClick={() => ctx.setPresenting(false)}>
          Keluar (Esc)
        </button>
      </div>
    </>
  );
}
