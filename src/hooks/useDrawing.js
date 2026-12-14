/* =====================================================================
   ALAT GAMBAR DAN UKUR (garis, poligon, titik)
   Dipakai di dalam MapContainer: const draw = useDrawing(useMap());

   Daftar isi
     1. Konstanta
     2. Fungsi bantu (metrik, label)
     3. Hook: state, aksi, efek peta, efek keyboard, hasil turunan
   Perhitungan geodesi ada di lib/geo.js.
   ===================================================================== */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as L from "leaflet";
import { ACCENT, INK } from "../config/appConfig.js";
import {
  centroid,
  fmtArea,
  fmtCoord,
  fmtDistance,
  geodesicArea,
  pathLength,
} from "../lib/geo.js";

/* ---------- 1. KONSTANTA ---------- */
const MIN_POINTS = { line: 2, area: 3, point: 1 };
export const MODE_LABEL = {
  line: "Ukur jarak",
  area: "Ukur luas",
  point: "Tempatkan titik",
};
export const SHAPE_LABEL = { line: "Garis", area: "Poligon", point: "Titik" };
const STROKE = { color: ACCENT, weight: 2.5, interactive: false };

/* ---------- 2. FUNGSI BANTU ---------- */
const typing = (el) =>
  /input|textarea|select/i.test(el?.tagName ?? "") ||
  Boolean(el?.isContentEditable);
const dialogOpen = () => Boolean(document.querySelector('[aria-modal="true"]'));
const plain = ({ lat, lng }) => ({ lat, lng });

export function metricsOf(type, points) {
  if (type === "line") return { length: pathLength(points) };
  if (type === "area")
    return {
      area: geodesicArea(points),
      perimeter: pathLength([...points, points[0]]),
    };
  return {};
}

// Ringkasan satu baris untuk daftar gambar
export function summaryOf(shape) {
  if (shape.type === "line") return fmtDistance(shape.metrics.length);
  if (shape.type === "area") return fmtArea(shape.metrics.area);
  return fmtCoord(shape.points[0]);
}

// Hanya berisi angka hasil hitung, tidak ada teks dari pengguna
function labelHtml(type, points) {
  if (type === "line") {
    if (points.length < 2) return "";
    const segment = pathLength(points.slice(-2));
    return `<b>${fmtDistance(pathLength(points))}</b>${points.length > 2 ? `<span>+${fmtDistance(segment)}</span>` : ""}`;
  }
  if (type === "area") {
    if (points.length < 3) return "";
    return `<b>${fmtArea(geodesicArea(points))}</b><span>${fmtDistance(pathLength([...points, points[0]]))}</span>`;
  }
  return `<b>${fmtCoord(points[0])}</b>`;
}

/* ---------- 3. HOOK ---------- */
export default function useDrawing(map) {
  const [mode, setMode] = useState(null); // null | 'line' | 'area' | 'point'
  const [draft, setDraft] = useState([]); // titik gambar yang sedang dibuat
  const [shapes, setShapes] = useState([]); // gambar yang sudah selesai

  const modeRef = useRef(null);
  const draftRef = useRef([]);
  const counter = useRef(0);
  const drawn = useRef(null); // grup lapisan: gambar selesai dan draf
  const ghost = useRef(null); // garis bantu dari titik terakhir ke kursor
  modeRef.current = mode;

  /* ----- 3a. aksi ----- */
  const updateDraft = useCallback((next) => {
    draftRef.current = next;
    setDraft(next);
  }, []);

  const commit = useCallback(
    (type, points) => {
      if (points.length < MIN_POINTS[type]) return false;
      counter.current += 1;
      setShapes((prev) => [
        ...prev,
        {
          id: `g${counter.current}`,
          type,
          points,
          metrics: metricsOf(type, points),
        },
      ]);
      updateDraft([]);
      return true;
    },
    [updateDraft],
  );

  const toggle = useCallback(
    (next) => {
      updateDraft([]);
      setMode((current) => (current === next ? null : next));
    },
    [updateDraft],
  );

  const exit = useCallback(() => {
    updateDraft([]);
    setMode(null);
  }, [updateDraft]);

  const finish = useCallback(() => {
    if (modeRef.current && modeRef.current !== "point")
      commit(modeRef.current, draftRef.current);
  }, [commit]);

  const undo = useCallback(
    () => updateDraft(draftRef.current.slice(0, -1)),
    [updateDraft],
  );
  const remove = useCallback(
    (id) => setShapes((prev) => prev.filter((s) => s.id !== id)),
    [],
  );
  const clearAll = useCallback(() => {
    setShapes([]);
    updateDraft([]);
  }, [updateDraft]);
  const addPoint = useCallback(
    (latlng) => commit("point", [plain(latlng)]),
    [commit],
  );
  const seed = useCallback(
    (latlng) => {
      updateDraft([plain(latlng)]);
      setMode("line");
    },
    [updateDraft],
  );

  /* ----- 3b. lapisan peta ----- */
  useEffect(() => {
    drawn.current = L.layerGroup().addTo(map);
    ghost.current = L.polyline([], {
      ...STROKE,
      dashArray: "2 6",
      opacity: 0.8,
    }).addTo(map);
    return () => {
      drawn.current.remove();
      ghost.current.remove();
    };
  }, [map]);

  // Gambar ulang semua bentuk setiap ada perubahan
  useEffect(() => {
    const group = drawn.current;
    group.clearLayers();

    const paint = (type, points, isDraft) => {
      const stroke = isDraft ? { ...STROKE, dashArray: "6 5" } : STROKE;
      if (type === "area" && points.length > 2)
        L.polygon(points, {
          ...stroke,
          fillColor: ACCENT,
          fillOpacity: 0.16,
        }).addTo(group);
      else if (type !== "point" && points.length > 1)
        L.polyline(points, stroke).addTo(group);
      points.forEach((p) =>
        L.circleMarker(p, {
          radius: type === "point" ? 6 : 4.5,
          color: INK,
          weight: 2,
          fillColor: ACCENT,
          fillOpacity: 1,
          interactive: false,
        }).addTo(group),
      );

      const html = labelHtml(type, points);
      const anchor =
        type === "area" && points.length > 2
          ? centroid(points)
          : points[points.length - 1];
      if (html && anchor) {
        L.marker(anchor, {
          interactive: false,
          keyboard: false,
          icon: L.divIcon({
            className: "mt-tag-wrap",
            html: `<span class="mt-tag ${type === "area" ? "center" : "end"}">${html}</span>`,
            iconSize: [0, 0],
          }),
        }).addTo(group);
      }
    };

    shapes.forEach((shape) => paint(shape.type, shape.points, false));
    if (mode && mode !== "point" && draft.length) paint(mode, draft, true);
  }, [shapes, draft, mode]);

  /* ----- 3c. peristiwa peta saat mode gambar aktif ----- */
  useEffect(() => {
    if (!mode) {
      ghost.current?.setLatLngs([]);
      return undefined;
    }
    const container = map.getContainer();
    container.classList.add("is-measuring"); // dibaca MapView dan LandUseLayer agar tidak ikut bereaksi
    map.doubleClickZoom.disable();

    const onClick = (e) => {
      if (mode === "point") commit("point", [plain(e.latlng)]);
      else updateDraft([...draftRef.current, plain(e.latlng)]);
    };
    // Klik kedua dari klik ganda menambah titik kembar; buang sebelum menyelesaikan
    const onDblClick = () => {
      if (mode !== "point") commit(mode, draftRef.current.slice(0, -1));
    };
    const onMove = (e) => {
      const points = draftRef.current;
      ghost.current?.setLatLngs(
        mode !== "point" && points.length
          ? [points[points.length - 1], e.latlng]
          : [],
      );
    };

    map.on("click", onClick);
    map.on("dblclick", onDblClick);
    map.on("mousemove", onMove);
    return () => {
      map.off("click", onClick);
      map.off("dblclick", onDblClick);
      map.off("mousemove", onMove);
      container.classList.remove("is-measuring");
      map.doubleClickZoom.enable();
      ghost.current?.setLatLngs([]);
    };
  }, [map, mode, commit, updateDraft]);

  /* ----- 3d. keyboard ----- */
  useEffect(() => {
    const onKey = (e) => {
      if (
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        typing(e.target) ||
        dialogOpen()
      )
        return;
      const key = e.key?.toLowerCase();
      if (key === "m") {
        toggle("line");
        return;
      }
      if (key === "a") {
        toggle("area");
        return;
      }
      if (key === "p") {
        toggle("point");
        return;
      }

      const active = modeRef.current;
      if (!active) return;
      if (key === "escape") {
        if (draftRef.current.length) updateDraft([]);
        else setMode(null);
      } else if (key === "enter" && active !== "point") {
        commit(active, draftRef.current);
      } else if (key === "backspace") {
        e.preventDefault();
        updateDraft(draftRef.current.slice(0, -1));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggle, commit, updateDraft]);

  /* ----- 3e. hasil turunan ----- */
  const stats = useMemo(() => {
    if (!mode || mode === "point" || draft.length === 0) return null;
    if (mode === "line") return { length: pathLength(draft) };
    return {
      area: geodesicArea(draft),
      perimeter: pathLength(draft.length > 2 ? [...draft, draft[0]] : draft),
    };
  }, [mode, draft]);

  return {
    mode,
    draft,
    shapes,
    stats,
    minPoints: mode ? MIN_POINTS[mode] : 0,
    toggle,
    exit,
    finish,
    undo,
    remove,
    clearAll,
    addPoint,
    seed,
  };
}
