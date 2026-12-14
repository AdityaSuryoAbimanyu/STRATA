import { useEffect, useState } from "react";
import * as L from "leaflet";
import { Popup, useMap } from "react-leaflet";
import { LANDUSE } from "../config/appConfig.js";
import { LANDUSE_CLASSES } from "../data/constants.js";
import { loadLandUse } from "../lib/landuse.js";

// Lapisan raster penggunaan lahan; klik peta membuka popup kelas lahan di titik itu
export default function LandUseLayer({ enabled }) {
  const map = useMap();
  const [selection, setSelection] = useState(null);
  const [status, setStatus] = useState("idle"); // idle | loading | ready | error

  useEffect(() => {
    if (!enabled) {
      setSelection(null);
      setStatus("idle");
      return undefined;
    }

    let cancelled = false;
    let overlay;
    let clickHandler;
    setStatus("loading");

    loadLandUse()
      .then((raster) => {
        if (cancelled) return;
        if (!map.getPane("landusePane")) map.createPane("landusePane");
        map.getPane("landusePane").style.zIndex = "350";
        overlay = L.imageOverlay(raster.url, raster.bounds, {
          opacity: LANDUSE.opacity,
          pane: "landusePane",
          className: "landuse-overlay",
        }).addTo(map);
        clickHandler = (event) => {
          if (map.getContainer().classList.contains("is-measuring")) return;
          const target = event.originalEvent.target;
          if (
            target.closest?.(
              ".site-area, .work-block-area, .dummy-block-area, .well-point, .leaflet-marker-icon",
            )
          )
            return;
          setSelection({
            position: event.latlng,
            value: raster.valueAt(event.latlng),
          });
        };
        map.on("click", clickHandler);
        setStatus("ready");
      })
      .catch((error) => {
        if (cancelled) return;
        console.error("Gagal memuat raster penggunaan lahan:", error);
        setStatus("error");
      });

    return () => {
      cancelled = true;
      if (clickHandler) map.off("click", clickHandler);
      if (overlay) map.removeLayer(overlay);
    };
  }, [enabled, map]);

  if (status === "loading")
    return (
      <div className="mv-toast" role="status">
        Memuat penggunaan lahan…
      </div>
    );
  if (status === "error")
    return (
      <div className="landuse-map-error" role="alert">
        Raster penggunaan lahan gagal dimuat.
      </div>
    );
  if (!selection) return null;

  const classification = LANDUSE_CLASSES[selection.value];
  return (
    <Popup position={selection.position}>
      {classification ? (
        <div className="landuse-popup">
          <span
            className="landuse-popup-swatch"
            style={{ background: classification.color }}
          />
          <div>
            <strong>{classification.name}</strong>
            <span>Klasifikasi {selection.value}</span>
          </div>
        </div>
      ) : (
        <strong>
          {selection.value === LANDUSE.noDataValue
            ? "Tidak ada data"
            : "Di luar cakupan raster"}
        </strong>
      )}
    </Popup>
  );
}
