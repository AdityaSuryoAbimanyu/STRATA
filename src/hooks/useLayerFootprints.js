/* =====================================================================
   JEJAK (FOOTPRINT) LAYER SPASIAL UNTUK THUMBNAIL QUICKLOOK
   Mengembalikan:
     boundsOf(layer) -> [[selatan, barat], [utara, timur]] atau null
                        (dari data bila sudah dimuat, dari bbox manifest bila belum)
     refBounds       -> bingkai bersama untuk semua thumbnail (gabungan semua layer)
   Layer ber-bbox UTM dikonversi ke derajat dengan proj4 sesuai .prj layernya.
   ===================================================================== */
import { useCallback, useMemo, useRef } from "react";
import proj4 from "proj4";
import { FALLBACK_UTM_PROJ4 } from "../config/appConfig.js";
import { layerBounds, padBounds, unionBounds } from "../lib/quicklook.js";

export default function useLayerFootprints(spatial) {
  const converters = useRef(new Map());

  const forwardFor = useCallback((layer) => {
    // Pembuat konverter ditunda sampai benar-benar dibutuhkan (hanya untuk bbox terproyeksi)
    return (x, y) => {
      let conv = converters.current.get(layer.id);
      if (!conv) {
        try {
          conv = proj4(layer.wkt || FALLBACK_UTM_PROJ4, "EPSG:4326");
        } catch {
          conv = proj4(FALLBACK_UTM_PROJ4, "EPSG:4326");
        }
        converters.current.set(layer.id, conv);
      }
      return conv.forward([x, y]);
    };
  }, []);

  const { layers, states } = spatial;
  const boundsOf = useCallback(
    (layer) => layerBounds(layer, states[layer.id], forwardFor(layer)),
    [states, forwardFor],
  );

  const refBounds = useMemo(() => {
    const union = unionBounds(layers.map(boundsOf));
    return union ? padBounds(union, 0.06) : null;
  }, [layers, boundsOf]);

  return { boundsOf, refBounds };
}
