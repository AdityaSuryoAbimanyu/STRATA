import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import * as L from "leaflet";
import proj4 from "proj4";
import { useMap, useMapEvents } from "react-leaflet";
import { toast } from "../lib/toast.js";
import {
  areaOf,
  formatArea,
  formatDistance,
  haversine,
  perimeterOf,
  toDMS,
} from "../lib/geo.js";
import { useStrata } from "../state/StrataContext.jsx";
import { upsertClause } from "../lib/filters.js";
import { isTypingTarget, modalOpen } from "../lib/keys.js";
import "./maptools.css";

const HOME = { center: [-10.69, 123.14], zoom: 9 };
const UTM = "EPSG:32751";
const num = (n, d = 0) =>
  n.toLocaleString("id-ID", {
    maximumFractionDigits: d,
    minimumFractionDigits: d,
  });
const FORMATS = ["dd", "dms", "utm"];
const FORMAT_LABEL = { dd: "Derajat", dms: "DMS", utm: "UTM 51S" };

// Skala peta (1:N) di lintang pusat; 96 dpi
function scaleDenominator(map) {
  const lat = map.getCenter().lat;
  const mpp =
    (40075016.686 * Math.cos((lat * Math.PI) / 180)) / 2 ** (map.getZoom() + 8);
  const raw = mpp * (96 / 0.0254);
  const p = 10 ** Math.floor(Math.log10(raw));
  return Math.round(raw / (p / 10)) * (p / 10);
}

const toLL = (p) => [p.lng, p.lat];

// Alat bantu peta: ukur jarak & luas (geodesik), koordinat kursor (derajat/DMS/UTM 51S),
// lokasi saya, beranda, layar penuh, dan bilah status di bawah peta.
// Pintasan: M = ukur jarak, A = ukur luas, Backspace = hapus titik terakhir, Esc = selesai.
export default function MapTools() {
  const map = useMap();
  const ctx = useStrata();
  const panel = useRef(null);
  const group = useRef(null);
  const [cursor, setCursor] = useState(null);
  const [zoom, setZoom] = useState(map.getZoom());
  const [scale, setScale] = useState(() => scaleDenominator(map));
  const [mode, setMode] = useState(null); // null | 'distance' | 'area'
  const [points, setPoints] = useState([]);
  const [full, setFull] = useState(false);
  const [format, setFormat] = useState("dd");
  const [slot, setSlot] = useState(null);
  const [locating, setLocating] = useState(false);
  const measuring = Boolean(mode);

  useEffect(() => setSlot(document.getElementById("mv-status")), []);

  useMapEvents({
    mousemove: (e) => setCursor(e.latlng),
    mouseout: () => setCursor(null),
    zoomend: () => {
      setZoom(map.getZoom());
      setScale(scaleDenominator(map));
    },
    moveend: () => setScale(scaleDenominator(map)),
    click: (e) => {
      if (measuring) setPoints((p) => [...p, e.latlng]);
    },
  });

  useEffect(() => {
    if (panel.current) {
      L.DomEvent.disableClickPropagation(panel.current);
      L.DomEvent.disableScrollPropagation(panel.current);
    }
    group.current = L.layerGroup().addTo(map);
    return () => {
      group.current.remove();
    };
  }, [map]);

  // Tandai peta agar handler lain (popup lahan, klik objek) meneruskan klik ke alat ukur
  useEffect(() => {
    const el = map.getContainer();
    el.classList.toggle("is-measuring", measuring);
    if (measuring) map.closePopup();
    return () => el.classList.remove("is-measuring");
  }, [map, measuring]);

  const start = useCallback((m) => {
    setMode((cur) => (cur === m ? null : m));
    setPoints([]);
  }, []);

  // Permintaan dari tab Analisis
  useEffect(() => {
    const on = (e) => start(e.detail?.mode === "area" ? "area" : "distance");
    window.addEventListener("strata:measure", on);
    return () => window.removeEventListener("strata:measure", on);
  }, [start]);

  // Gambar hasil ukur
  useEffect(() => {
    const g = group.current;
    g.clearLayers();
    if (!points.length) return;
    const style = {
      color: "#e0a458",
      weight: 2.5,
      dashArray: "6 5",
      interactive: false,
    };
    if (mode === "area" && points.length > 2)
      L.polygon(points, {
        ...style,
        fillColor: "#e0a458",
        fillOpacity: 0.12,
      }).addTo(g);
    else if (points.length > 1) L.polyline(points, style).addTo(g);
    points.forEach((p) =>
      L.circleMarker(p, {
        radius: 4.5,
        color: "#0b1210",
        weight: 2,
        fillColor: "#e0a458",
        fillOpacity: 1,
        interactive: false,
      }).addTo(g),
    );
    const last = points[points.length - 1];
    let html = "";
    if (mode === "distance" && points.length > 1) {
      const total = points
        .slice(1)
        .reduce((s, q, k) => s + haversine(toLL(points[k]), toLL(q)), 0);
      const seg = haversine(toLL(points[points.length - 2]), toLL(last));
      html = `<b>${formatDistance(total)}</b>${points.length > 2 ? `<span>+${formatDistance(seg)}</span>` : ""}`;
    } else if (mode === "area" && points.length > 2) {
      const ring = [...points.map(toLL), toLL(points[0])];
      const g2 = { type: "Polygon", coordinates: [ring] };
      html = `<b>${formatArea(areaOf(g2))}</b><span>keliling ${formatDistance(perimeterOf(g2))}</span>`;
    }
    if (html)
      L.marker(last, {
        interactive: false,
        icon: L.divIcon({ className: "mt-label", html, iconAnchor: [-8, 10] }),
      }).addTo(g);
  }, [points, mode]);

  useEffect(() => {
    const onKey = (e) => {
      if (isTypingTarget(e.target) || e.ctrlKey || e.metaKey || e.altKey)
        return;
      if (modalOpen()) return;
      if (e.key === "m" || e.key === "M") start("distance");
      else if (e.key === "a" || e.key === "A") start("area");
      else if (e.key === "Escape" && measuring && !e.defaultPrevented) {
        e.preventDefault();
        setMode(null);
      } else if (e.key === "Backspace" && measuring)
        setPoints((p) => p.slice(0, -1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [measuring, start]);

  useEffect(() => {
    const onChange = () => {
      setFull(Boolean(document.fullscreenElement));
      setTimeout(() => map.invalidateSize(), 150);
    };
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, [map]);

  const utm = cursor ? proj4("EPSG:4326", UTM, [cursor.lng, cursor.lat]) : null;
  const coordText = !cursor
    ? ""
    : format === "dms"
      ? `${toDMS(cursor.lat, "LU", "LS")}  ${toDMS(cursor.lng, "BT", "BB")}`
      : format === "utm"
        ? `${num(utm[0])} E  ${num(utm[1])} N`
        : `${cursor.lat.toFixed(5)}, ${cursor.lng.toFixed(5)}`;

  const copy = async () => {
    if (!coordText) return;
    try {
      await navigator.clipboard.writeText(coordText);
      toast(`Koordinat disalin: ${coordText}`, "success");
    } catch {
      toast("Peramban memblokir akses papan klip", "error");
    }
  };
  const toggleFull = () => {
    const wrap =
      map.getContainer().closest(".map-wrap") ??
      map.getContainer().parentElement;
    if (document.fullscreenElement) document.exitFullscreen();
    else wrap.requestFullscreen?.();
  };
  const locate = () => {
    if (!navigator.geolocation) {
      toast("Peramban ini tidak mendukung lokasi", "error");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const ll = [pos.coords.latitude, pos.coords.longitude];
        L.circle(ll, {
          radius: pos.coords.accuracy,
          color: "#7fd1d9",
          weight: 1,
          fillOpacity: 0.08,
          interactive: false,
        }).addTo(group.current);
        L.circleMarker(ll, {
          radius: 6,
          color: "#0b1210",
          weight: 2,
          fillColor: "#7fd1d9",
          fillOpacity: 1,
          interactive: false,
        }).addTo(group.current);
        map.flyTo(ll, Math.max(map.getZoom(), 13), { duration: 0.8 });
      },
      () => {
        setLocating(false);
        toast(
          "Lokasi tidak dapat dibaca (izin ditolak atau sinyal lemah)",
          "error",
        );
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  // Select by area: area yang digambar menjadi filter "di dalam" untuk semua layer yang tampil
  const selectInArea = () => {
    const sp = ctx.spatial;
    const geometry = {
      type: "Polygon",
      coordinates: [[...points.map(toLL), toLL(points[0])]],
    };
    const ids = sp.layers
      .filter((l) => sp.visible[l.id] && sp.states[l.id]?.status === "ready")
      .map((l) => l.id);
    if (!ids.length) {
      toast("Nyalakan layer data terlebih dahulu", "info");
      return;
    }
    ids.forEach((id) =>
      sp.filters.set(
        id,
        upsertClause(sp.filters.specOf(id), {
          op: "within",
          label: `area gambar (${formatArea(areaOf(geometry))})`,
          geometry,
        }),
      ),
    );
    setMode(null);
    toast(
      `Filter area diterapkan ke ${ids.length} layer. Hapus lewat manajer layer.`,
      "success",
    );
  };

  const activeLayers = ctx?.spatial
    ? ctx.spatial.layers.filter((l) => ctx.spatial.visible[l.id]).length
    : 0;
  const loadingLayers = ctx?.spatial
    ? ctx.spatial.layers.filter(
        (l) => ctx.spatial.states[l.id]?.status === "loading",
      )
    : [];

  const svg = (d) => (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={d} />
    </svg>
  );

  const status = (
    <div className="mt-statusbar" role="group" aria-label="Informasi peta">
      <span
        className="mt-sb-item mt-sb-crs"
        title="Data ditampilkan dalam WGS 84; peta memakai proyeksi Web Mercator"
      >
        WGS 84, tampilan Web Mercator
      </span>
      <span className="mt-sb-item" aria-live="polite">
        {loadingLayers.length
          ? `Memuat data ${loadingLayers[0].label.toLowerCase()}${loadingLayers.length > 1 ? ` dan ${loadingLayers.length - 1} lainnya` : ""}…`
          : `${activeLayers} layer data tampil`}
      </span>
      <span className="mt-sb-spacer" />
      <button
        type="button"
        className="mt-sb-fmt"
        onClick={() =>
          setFormat((f) => FORMATS[(FORMATS.indexOf(f) + 1) % FORMATS.length])
        }
        title="Ganti format koordinat"
      >
        {FORMAT_LABEL[format]}
      </button>
      <button
        type="button"
        className="mt-coord"
        onClick={copy}
        disabled={!cursor}
        title="Salin koordinat kursor"
      >
        {cursor ? coordText : "Arahkan kursor ke peta"}
      </button>
      <span
        className="mt-sb-item mono"
        title="Skala perkiraan pada lintang pusat peta (96 dpi)"
      >
        1 : {num(scale)}
      </span>
      <span className="mt-zoom">Zoom {zoom}</span>
    </div>
  );

  return (
    <>
      <div
        className="mt-stack"
        ref={panel}
        role="toolbar"
        aria-label="Alat peta"
      >
        <button
          type="button"
          className={mode === "distance" ? "active" : ""}
          aria-pressed={mode === "distance"}
          title="Ukur jarak (M)"
          aria-label="Ukur jarak"
          onClick={() => start("distance")}
        >
          {svg(
            "M2 11.5L11.5 2 14 4.5 4.5 14zM5 8l1.5 1.5M7.5 5.5L9 7M10 3.5L11 4.5",
          )}
        </button>
        <button
          type="button"
          className={mode === "area" ? "active" : ""}
          aria-pressed={mode === "area"}
          title="Ukur luas (A)"
          aria-label="Ukur luas"
          onClick={() => start("area")}
        >
          {svg("M3 3.5 12.5 2 14 11 5 14zM3 3.5 5 14")}
        </button>
        <button
          type="button"
          title="Kembali ke Pulau Rote"
          aria-label="Kembali ke Pulau Rote"
          onClick={() => map.flyTo(HOME.center, HOME.zoom, { duration: 0.8 })}
        >
          {svg("M2 8l6-5.5L14 8M3.5 7v6.5h3V10h3v3.5h3V7")}
        </button>
        <button
          type="button"
          title="Lokasi saya"
          aria-label="Lokasi saya"
          aria-busy={locating}
          onClick={locate}
        >
          {svg(
            "M8 14.5a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM8 10a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM8 1.5V4M8 12v2.5M1.5 8H4M12 8h2.5",
          )}
        </button>
        <button
          type="button"
          title={full ? "Keluar layar penuh" : "Layar penuh"}
          aria-label="Layar penuh"
          aria-pressed={full}
          onClick={toggleFull}
        >
          {svg("M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4")}
        </button>
      </div>

      {measuring && (
        <div className="mt-measure" role="status">
          <div>
            <strong>
              {mode === "distance"
                ? points.length > 1
                  ? formatDistance(
                      points
                        .slice(1)
                        .reduce(
                          (s, q, k) => s + haversine(toLL(points[k]), toLL(q)),
                          0,
                        ),
                    )
                  : "Ukur jarak"
                : points.length > 2
                  ? formatArea(
                      areaOf({
                        type: "Polygon",
                        coordinates: [[...points.map(toLL), toLL(points[0])]],
                      }),
                    )
                  : "Ukur luas"}
            </strong>
            <small>
              {points.length
                ? `${points.length} titik. Backspace menghapus titik terakhir`
                : mode === "area"
                  ? "Klik minimal 3 titik untuk membentuk area"
                  : "Klik peta untuk menaruh titik"}
            </small>
          </div>
          {mode === "area" && points.length > 2 && ctx?.spatial?.filters && (
            <button
              type="button"
              onClick={selectInArea}
              title="Saring semua layer yang tampil ke objek di dalam area ini"
            >
              Pilih objek di area
            </button>
          )}
          <button
            type="button"
            onClick={() => setPoints([])}
            disabled={!points.length}
          >
            Hapus
          </button>
          <button type="button" onClick={() => setMode(null)}>
            Selesai
          </button>
        </div>
      )}

      {slot ? createPortal(status, slot) : null}
    </>
  );
}
