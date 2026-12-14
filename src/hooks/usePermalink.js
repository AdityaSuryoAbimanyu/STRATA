/* =====================================================================
   TAUTAN TAMPILAN
   - initial : isi hash saat aplikasi dibuka (dibaca sekali)
   - report  : laporkan perubahan keadaan; hash ditulis dengan jeda singkat
   - shareUrl: URL lengkap keadaan saat ini (untuk tombol "Bagikan")
   Logika format ada di lib/permalink.js.
   ===================================================================== */
import { useCallback, useEffect, useRef, useState } from "react";
import { BASEMAPS } from "../config/appConfig.js";
import { buildHash, parseHash } from "../lib/permalink.js";

const WRITE_DELAY = 250;
const BASEMAP_KEYS = Object.keys(BASEMAPS);

export default function usePermalink({ layerKeys }) {
  const [initial] = useState(() =>
    parseHash(window.location.hash, { layerKeys, basemapKeys: BASEMAP_KEYS }),
  );
  const state = useRef({ initialNav: initial.nav ?? null });
  const timer = useRef(null);

  // Tujuan navigasi dari keadaan terbaru. Sebelum peta melapor, pakai tujuan dari hash awal.
  const compose = useCallback(() => {
    const s = state.current;
    let nav = null;
    if (!s.context) nav = s.initialNav;
    else if (s.wellId) nav = { type: "well", id: s.wellId };
    else if (s.context.siteId) nav = { type: "site", id: s.context.siteId };
    else if (s.context.blockId) nav = { type: "block", id: s.context.blockId };
    return buildHash({
      view: s.view,
      basemap: s.basemap,
      layers: s.layers,
      nav,
    });
  }, []);

  const write = useCallback(() => {
    const { pathname, search } = window.location;
    window.history.replaceState(null, "", `${pathname}${search}${compose()}`);
  }, [compose]);

  const report = useCallback(
    (partial) => {
      Object.assign(state.current, partial);
      clearTimeout(timer.current);
      timer.current = setTimeout(write, WRITE_DELAY);
    },
    [write],
  );

  const shareUrl = useCallback(() => {
    clearTimeout(timer.current);
    write();
    return window.location.href;
  }, [write]);

  useEffect(() => () => clearTimeout(timer.current), []);

  return { initial, report, shareUrl };
}
