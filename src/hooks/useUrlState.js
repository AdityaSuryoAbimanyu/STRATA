import { useEffect, useRef } from "react";
import { buildHash, parseHash } from "../lib/urlState.js";

// Status awal dari URL dibaca SEKALI (sebelum state lain dibuat)
let initial = null;
export function readInitialUrlState() {
  if (initial) return initial;
  try {
    initial = parseHash(window.location.hash);
  } catch {
    initial = {};
  }
  return initial;
}

/* Menyinkronkan status peta ke hash URL (replaceState, tanpa menambah riwayat).
   Layer dari URL dinyalakan setelah katalog siap. */
export default function useUrlState({ spatial, ctx, core, setCore }) {
  const applied = useRef(false);
  const timer = useRef(null);
  const init = readInitialUrlState();

  // Terapkan layer & layer inti dari URL saat katalog sudah tersedia
  useEffect(() => {
    if (applied.current || spatial.catalogState.status === "loading") return;
    applied.current = true;
    // Katalog gagal: tautan tetap ditulis (pandangan, peta dasar, layer inti), tanpa layer data
    if (spatial.catalogState.status === "error") {
      if (init.core) setCore((prev) => ({ ...prev, ...init.core }));
      write();
      return;
    }
    const known = new Set(spatial.layers.map((l) => l.id));
    const ids = (init.layers ?? []).filter((id) => known.has(id));
    if (ids.length)
      spatial.setVisibleMap(Object.fromEntries(ids.map((id) => [id, true])));
    if (init.selection && known.has(init.selection.layerId))
      spatial.preload(init.selection.layerId);
    if (init.core) setCore((prev) => ({ ...prev, ...init.core }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spatial.catalogState.status]);

  // Tulis hash saat status berubah (debounce)
  function write() {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      if (!applied.current) return;
      const hash = buildHash({
        view: ctx.viewRef.current,
        basemap: ctx.basemap,
        layers: spatial.layers
          .filter((l) => spatial.visible[l.id])
          .map((l) => l.id),
        core,
        selection: ctx.selection,
      });
      if (hash !== window.location.hash) {
        try {
          window.history.replaceState(
            null,
            "",
            `${window.location.pathname}${window.location.search}${hash}`,
          );
        } catch {
          /* mis. dibuka dari file:// */
        }
      }
    }, 400);
  }
  useEffect(write, [ctx.basemap, spatial.visible, core, ctx.selection]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    window.addEventListener("strata:view", write);
    return () => window.removeEventListener("strata:view", write);
  });
}

// Tautan lengkap saat ini (hash sudah diperbarui oleh hook di atas)
export const currentShareUrl = () => window.location.href;
