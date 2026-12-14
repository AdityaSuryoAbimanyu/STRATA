/* ==========================================================================
   State bersama Strata: seleksi fitur, alat analisis, peta dasar, tabel atribut,
   mode presentasi/cerita. Disediakan sekali di App, dibaca lewat useStrata()
   oleh komponen mana pun (termasuk anak MapContainer) tanpa prop drilling.

   Perintah peta (fit/fly/home) dikirim lewat event `strata:map` sehingga
   komponen di luar MapContainer tidak perlu memegang instance Leaflet.
   ========================================================================== */
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
} from "react";
import { bboxOfFeature, getFeature } from "../lib/featureRef.js";

const StrataContext = createContext(null);
export const useStrata = () => useContext(StrataContext);

export function mapCommand(cmd) {
  window.dispatchEvent(new CustomEvent("strata:map", { detail: cmd }));
}
export const fitBbox = (bbox, opts = {}) =>
  bbox && mapCommand({ type: "fitBbox", bbox, ...opts });

export function StrataProvider({ value, children }) {
  return (
    <StrataContext.Provider value={value}>{children}</StrataContext.Provider>
  );
}

export function useStrataState({ spatial, initial = {}, onOpenDialog }) {
  const [selection, setSelection] = useState(initial.selection ?? null); // { layerId, index }
  const [inspecting, setInspecting] = useState(Boolean(initial.selection)); // panel detail terbuka
  const [hovered, setHovered] = useState(null); // ref dari baris tabel yang disorot
  const [basemap, setBasemap] = useState(initial.basemap ?? "gelap");
  const [tableLayer, setTableLayer] = useState(null);
  const [presenting, setPresenting] = useState(false);
  const [story, setStory] = useState(false);
  const [sideTab, setSideTab] = useState("layers"); // layers | analyze | insights
  const [analysis, setAnalysis] = useState(null); // hasil analisis aktif (punya .graphics)
  const [pick, setPick] = useState(null); // { label, resolve } menunggu klik peta
  const viewRef = useRef(initial.view ?? null);

  const spatialRef = useRef(spatial);
  spatialRef.current = spatial;
  const select = useCallback((ref, { fit = false } = {}) => {
    setSelection(ref);
    if (ref && fit) {
      const f = getFeature(spatialRef.current, ref);
      if (f) fitBbox(bboxOfFeature(f), { maxZoom: 14 });
    }
  }, []);
  // Buka panel detail untuk sebuah objek (sekaligus memilihnya)
  const inspect = useCallback(
    (ref, opts) => {
      select(ref, opts);
      setInspecting(Boolean(ref));
    },
    [select],
  );
  const clearSelection = useCallback(() => {
    setSelection(null);
    setInspecting(false);
  }, []);

  // Minta satu klik di peta (mis. titik asal buffer). Mengembalikan Promise {lat,lng} atau null bila batal.
  const requestPick = useCallback(
    (label) =>
      new Promise((resolve) => {
        setPick((prev) => {
          prev?.resolve(null);
          return { label, resolve };
        });
      }),
    [],
  );
  const resolvePick = useCallback((latlng) => {
    setPick((prev) => {
      prev?.resolve(latlng);
      return null;
    });
  }, []);

  const openTable = useCallback((id) => setTableLayer(id), []);
  const closeTable = useCallback(() => setTableLayer(null), []);

  return useMemo(
    () => ({
      spatial,
      selection,
      select,
      inspect,
      inspecting,
      setInspecting,
      clearSelection,
      hovered,
      setHovered,
      basemap,
      setBasemap,
      tableLayer,
      openTable,
      closeTable,
      presenting,
      setPresenting,
      story,
      setStory,
      sideTab,
      setSideTab,
      analysis,
      setAnalysis,
      pick,
      requestPick,
      resolvePick,
      viewRef,
      openDialog: onOpenDialog,
    }),
    [
      spatial,
      selection,
      select,
      inspect,
      inspecting,
      clearSelection,
      hovered,
      basemap,
      tableLayer,
      openTable,
      closeTable,
      presenting,
      story,
      sideTab,
      analysis,
      pick,
      requestPick,
      resolvePick,
      onOpenDialog,
    ],
  );
}
