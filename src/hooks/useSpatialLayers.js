import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { fetchCatalog, loadLayer } from "../lib/spatialData.js";
import { SPATIAL_LAYERS_ON_START } from "../config/appConfig.js";
import { toast } from "../lib/toast.js";
import { layerStyle } from "../lib/layerCatalog.js";

// Warna semantik per tema (lib/layerCatalog.js), bukan urutan berkas
const DEFAULT_OPACITY = 0.85;

export default function useSpatialLayers() {
  const [catalog, setCatalog] = useState([]);
  const [catalogState, setCatalogState] = useState({
    status: "loading",
    error: null,
  });
  const [visible, setVisible] = useState({});
  const [opacity, setOpacityMap] = useState({});
  const [states, setStates] = useState({}); // id -> { status: 'loading' | 'ready' | 'error', data, error }
  const [focus, setFocus] = useState(null); // { id, nonce }
  const [wanted, setWanted] = useState({}); // id -> true: dimuat tanpa ditampilkan (untuk ringkasan & analisis)
  const [attempt, setAttempt] = useState(0);
  const started = useRef(new Set());

  useEffect(() => {
    const controller = new AbortController();
    fetchCatalog(controller.signal)
      .then((list) => {
        setCatalog(list);
        setVisible(
          Object.fromEntries(
            list.map((layer) => [layer.id, SPATIAL_LAYERS_ON_START]),
          ),
        );
        setCatalogState({ status: "ready", error: null });
      })
      .catch((error) => {
        if (error.name === "AbortError") return;
        console.error("Gagal memuat daftar data spasial:", error);
        setCatalogState({ status: "error", error: error.message });
      });
    return () => controller.abort();
  }, []);

  const layers = useMemo(
    () =>
      catalog.map((entry, index) => {
        const style = layerStyle(entry, index);
        return { ...entry, color: entry.color ?? style.color, style };
      }),
    [catalog],
  );

  // Muat layer hanya saat dinyalakan atau diminta (preload); hasilnya di-cache sehingga menyalakan ulang langsung tampil
  useEffect(() => {
    layers.forEach((layer) => {
      if (
        !(visible[layer.id] || wanted[layer.id]) ||
        started.current.has(layer.id)
      )
        return;
      started.current.add(layer.id);
      setStates((prev) => ({ ...prev, [layer.id]: { status: "loading" } }));
      loadLayer(layer)
        .then((data) =>
          setStates((prev) => ({
            ...prev,
            [layer.id]: { status: "ready", data },
          })),
        )
        .catch((error) => {
          console.error(`Gagal memuat layer ${layer.label}:`, error);
          started.current.delete(layer.id);
          setStates((prev) => ({
            ...prev,
            [layer.id]: { status: "error", error: error.message },
          }));
          toast(`${layer.label} gagal dimuat`, "error");
        });
    });
  }, [layers, visible, wanted, attempt]);

  const show = useCallback(
    (id) => setVisible((prev) => (prev[id] ? prev : { ...prev, [id]: true })),
    [],
  );

  const toggle = useCallback(
    (id) => setVisible((prev) => ({ ...prev, [id]: !prev[id] })),
    [],
  );

  const setAll = useCallback(
    (on) => {
      setVisible(Object.fromEntries(layers.map((layer) => [layer.id, on])));
    },
    [layers],
  );

  const setOpacity = useCallback(
    (id, value) => setOpacityMap((prev) => ({ ...prev, [id]: value })),
    [],
  );
  const opacityOf = useCallback(
    (id) => opacity[id] ?? DEFAULT_OPACITY,
    [opacity],
  );

  const zoomTo = useCallback((id) => {
    setVisible((prev) => ({ ...prev, [id]: true }));
    setFocus({ id, nonce: Date.now() });
  }, []);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  // Muat data tanpa menampilkannya di peta (mis. untuk Quicklook, profil wilayah, analisis)
  const preload = useCallback(
    (ids) =>
      setWanted((prev) => {
        const list = (Array.isArray(ids) ? ids : [ids]).filter(
          (id) => !prev[id],
        );
        return list.length
          ? { ...prev, ...Object.fromEntries(list.map((id) => [id, true])) }
          : prev;
      }),
    [],
  );

  // Ganti visibilitas beberapa layer sekaligus: objek {id: bool} atau fungsi updater
  const setVisibleMap = useCallback(
    (next) =>
      setVisible((prev) =>
        typeof next === "function" ? next(prev) : { ...prev, ...next },
      ),
    [],
  );

  // Objek stabil: berubah hanya bila salah satu isinya berubah (mencegah render ulang berantai)
  return useMemo(
    () => ({
      layers,
      catalogState,
      visible,
      states,
      focus,
      opacityOf,
      toggle,
      show,
      setAll,
      setOpacity,
      zoomTo,
      retry,
      preload,
      setVisibleMap,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      layers,
      catalogState,
      visible,
      states,
      focus,
      opacityOf,
      toggle,
      show,
      setAll,
      setOpacity,
      zoomTo,
      retry,
      preload,
      setVisibleMap,
    ],
  );
}
