import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as L from "leaflet";
import { GeoJSON, useMap } from "react-leaflet";
import {
  CATEGORY,
  adminFromProperties,
  categoryOf,
  colorOnTheme,
  featureTitle,
  formatValue,
  keyAttributes,
  subtypeField,
} from "../lib/layerCatalog.js";
import { isEducationLayer } from "../lib/educationCharts.js";
import { indexOfFeature, repPoint } from "../lib/featureRef.js";
import { locatePoint } from "../lib/adminLookup.js";
import { useStrata } from "../state/StrataContext.jsx";
import { BASEMAPS, DEFAULT_BASEMAP } from "../config/appConfig.js";

// Urutan tumpukan: raster lahan 350 < poligon 380 < blok kerja 400 < garis 405 < titik 410
// < analisis 450 < seleksi 455 < sumur 460 < label 470
const PANES = {
  polygon: ["shape-polygon", 380],
  line: ["shape-line", 405],
  point: ["shape-point", 410],
  analysis: ["analysis-pane", 450],
  selection: ["selection-pane", 455],
  wells: ["wells-pane", 460],
  labels: ["labels-pane", 470],
};
const paneFor = (geometry) => (PANES[geometry] ?? PANES.polygon)[0];

// Dipasang paling awal di dalam MapContainer agar pane sudah ada sebelum layer dibuat
export function MapPanes() {
  const map = useMap();
  Object.values(PANES).forEach(([name, zIndex]) => {
    const pane = map.getPane(name) ?? map.createPane(name);
    pane.style.zIndex = String(zIndex);
    if (name === "labels-pane") pane.style.pointerEvents = "none";
  });
  return null;
}

// Mode alat aktif (ukur / pilih titik): klik di atas objek diteruskan sebagai klik peta biasa
export const toolActive = (map) =>
  map?.getContainer().classList.contains("is-measuring") ||
  map?.getContainer().classList.contains("is-picking");

/* ---------- Gaya tergantung skala ---------- */
const pointRadius = (zoom) =>
  zoom <= 8 ? 3.5 : zoom <= 10 ? 4.5 : zoom <= 13 ? 5.5 : 7;
const lineWeight = (zoom) => (zoom <= 8 ? 1.4 : zoom <= 11 ? 2 : 3);

function styleFor(feature, color, opacity, zoom, ls = {}, classified = false) {
  const type = feature.geometry?.type ?? "";
  if (/Polygon/.test(type)) {
    // Layer yang diwarnai per atribut selalu memakai isian tematik penuh
    const fill = classified ? 0.5 : (ls.fill ?? 0.28);
    return {
      color,
      weight: (ls.weight ?? 1.1) + (zoom >= 12 ? 0.5 : 0),
      opacity,
      fillColor: color,
      fillOpacity: opacity * fill,
      dashArray: ls.dash ?? null,
      bubblingMouseEvents: false,
    };
  }
  if (/Line/.test(type)) {
    return {
      color,
      weight: Math.max(ls.weight ?? 0, lineWeight(zoom)),
      opacity,
      dashArray: ls.dash ?? null,
      lineCap: "round",
      lineJoin: "round",
      bubblingMouseEvents: false,
    };
  }
  return {
    color: "#0b1210",
    weight: 1.5,
    opacity,
    fillColor: color,
    fillOpacity: opacity,
    radius: pointRadius(zoom),
    bubblingMouseEvents: false,
  };
}

function hoverStyleFor(feature, opacity, zoom) {
  const type = feature.geometry?.type ?? "";
  if (/Polygon/.test(type))
    return { weight: 2.6, fillOpacity: Math.min(0.6, opacity * 0.45) };
  if (/Line/.test(type)) return { weight: lineWeight(zoom) + 2.5 };
  return { radius: pointRadius(zoom) + 2.5 };
}

/* ---------- Popup ringkas (Quicklook objek) ---------- */
// Dibangun dengan DOM API (bukan string HTML) agar nilai atribut tidak pernah ditafsirkan sebagai markup
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}
function buildPopup({ layer, feature, color, location, onDetail, onZoom }) {
  const p = feature.properties ?? {};
  const category = categoryOf(layer);
  const root = el("div", "sp-popup");

  const head = el("div", "sp-popup-head");
  const swatch = el("span", "sp-popup-swatch");
  swatch.style.background = color;
  const text = el("div");
  text.append(el("strong", null, featureTitle(p, category, layer.label)));
  const sub = subtypeField(p);
  const meta = el("small");
  meta.append(el("span", "sp-popup-cat", CATEGORY[category]?.label ?? "Data"));
  if (sub) meta.append(el("span", null, String(p[sub])));
  text.append(meta);
  head.append(swatch, text);
  root.append(head);

  const keys = keyAttributes(p, category, 5);
  if (keys.length) {
    const dl = el("dl", "sp-popup-keys");
    keys.forEach((k) => {
      const row = el("div");
      row.append(
        el("dt", null, k.label),
        el("dd", null, formatValue(k.value, k.unit)),
      );
      dl.append(row);
    });
    root.append(dl);
  } else if (!Object.keys(p).length) {
    root.append(el("p", "sp-popup-note", "Objek ini tidak memiliki atribut."));
  }

  if (location) root.append(el("p", "sp-popup-loc", location));
  root.append(el("p", "sp-popup-src", `Sumber: layer ${layer.label}`));

  const actions = el("div", "sp-popup-actions");
  const detail = el("button", "sp-popup-primary", "Lihat detail");
  detail.type = "button";
  detail.addEventListener("click", onDetail);
  const zoom = el("button", null, "Zoom");
  zoom.type = "button";
  zoom.addEventListener("click", onZoom);
  actions.append(detail, zoom);
  root.append(actions);
  return root;
}

function locationText(spatial, feature) {
  const fromProps = adminFromProperties(feature.properties);
  const parts = [];
  if (fromProps.WADMKD) parts.push(`Desa ${fromProps.WADMKD}`);
  if (fromProps.WADMKC) parts.push(`Kec. ${fromProps.WADMKC}`);
  if (fromProps.WADMKK) parts.push(`Kab. ${fromProps.WADMKK}`);
  if (parts.length) return `Lokasi: ${parts.join(", ")}`;
  const found = locatePoint(spatial, repPoint(feature));
  if (!found.length) return null;
  return `Lokasi: ${found
    .map((x) =>
      x.level === "Kecamatan"
        ? `Kec. ${x.name}`
        : x.level === "Kabupaten"
          ? `Kab. ${x.name}`
          : x.name,
    )
    .join(", ")} (dari batas wilayah)`;
}

// Kunci unik per array fitur hasil filter: GeoJSON react-leaflet hanya membaca data saat dibuat
const versions = new WeakMap();
let versionSeq = 0;
const versionOf = (arr) => {
  if (!versions.has(arr)) versions.set(arr, ++versionSeq);
  return versions.get(arr);
};

const ShapeLayer = memo(function ShapeLayer({
  layer,
  features,
  allFeatures,
  opacity,
  classification,
  theme,
  ctxRef,
}) {
  const map = useMap();
  const pane = paneFor(layer.geometry);
  const geoRef = useRef(null);
  // Canvas jauh lebih ringan daripada SVG untuk ribuan objek.
  // Dibuat di dalam effect (bukan useMemo) supaya aman di React StrictMode: pada mode
  // pengembangan effect dijalankan dua kali, dan renderer yang sudah di-remove()
  // tidak lagi menggambar apa pun (layer tampak kosong).
  const [renderer, setRenderer] = useState(null);
  useEffect(() => {
    const r = L.canvas({ pane, padding: 0.4 });
    setRenderer(r);
    return () => {
      r.remove();
    };
  }, [pane]);
  const data = useMemo(
    () => ({ type: "FeatureCollection", features }),
    [features],
  );

  // Warna per objek: dari klasifikasi atribut bila dipilih, jika tidak satu warna layer
  const baseColor = colorOnTheme(layer, theme);
  const colorFor = useCallback(
    (feature) => classification?.colorOf(feature) ?? baseColor,
    [classification, baseColor],
  );

  const ls = layer.style ?? {};
  const classified = Boolean(classification);
  const restyle = useCallback(
    (feature, zoom) =>
      styleFor(feature, colorFor(feature), opacity, zoom, ls, classified),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [colorFor, opacity, layer.style, classified],
  );
  const config = useRef({ restyle, opacity, colorFor });
  config.current = { restyle, opacity, colorFor };

  const style = useCallback(
    (feature) => restyle(feature, map.getZoom()),
    [restyle, map],
  );

  // Ukuran titik dan tebal garis mengikuti zoom
  useEffect(() => {
    const onZoom = () =>
      geoRef.current?.eachLayer((l) =>
        l.setStyle(config.current.restyle(l.feature, map.getZoom())),
      );
    map.on("zoomend", onZoom);
    return () => map.off("zoomend", onZoom);
  }, [map]);

  const pointToLayer = useCallback(
    (feature, latlng) => L.circleMarker(latlng, { renderer, pane }),
    [renderer, pane],
  );

  const onEachFeature = useCallback(
    (feature, leafletLayer) => {
      const properties = feature.properties ?? {};
      const title = featureTitle(properties, categoryOf(layer), null);
      if (title) {
        // Teks lewat DOM (bukan string HTML): nilai atribut tidak pernah ditafsirkan sebagai markup
        leafletLayer.bindTooltip(el("span", null, title), {
          sticky: true,
          direction: "top",
          className: "site-map-tooltip",
          opacity: 1,
        });
      }
      leafletLayer.on({
        click: (event) => {
          L.DomEvent.stopPropagation(event); // cegah popup penggunaan lahan ikut terbuka
          if (toolActive(map)) {
            // Saat mengukur/memilih titik: perlakukan seperti klik peta biasa
            map.fire("click", {
              latlng: event.latlng,
              layerPoint: event.layerPoint,
              containerPoint: event.containerPoint,
              originalEvent: event.originalEvent,
            });
            return;
          }
          // Memberi tahu komponen lain (mis. EducationOnMap) bahwa objek layer ini diklik
          window.dispatchEvent(
            new CustomEvent("strata:feature-click", {
              detail: { layerId: layer.id, feature },
            }),
          );
          if (isEducationLayer(layer)) return; // kartu kecamatan pendidikan punya popup sendiri
          const { colorFor: cf } = config.current;
          const c = ctxRef.current;
          const ref = {
            layerId: layer.id,
            index: indexOfFeature(allFeatures, feature),
          };
          c?.select(ref);
          const content = buildPopup({
            layer,
            feature,
            color: cf(feature),
            location: c ? locationText(c.spatial, feature) : null,
            onDetail: () => {
              map.closePopup();
              c?.inspect(ref);
            },
            onZoom: () => {
              map.closePopup();
              c?.select(ref, { fit: true });
            },
          });
          L.popup({
            maxWidth: 300,
            minWidth: 220,
            className: "sp-popup-wrap",
            autoPanPadding: [40, 40],
          })
            .setLatLng(event.latlng)
            .setContent(content)
            .openOn(map);
        },
        mouseover: (event) => {
          if (toolActive(map)) return;
          event.target.setStyle(
            hoverStyleFor(feature, config.current.opacity, map.getZoom()),
          );
          event.target.bringToFront?.();
        },
        mouseout: (event) =>
          event.target.setStyle(config.current.restyle(feature, map.getZoom())),
      });
    },
    [layer, map, allFeatures],
  );

  if (!renderer) return null;
  return (
    <GeoJSON
      key={`${versionOf(features)}-${versionOf(renderer)}`}
      ref={geoRef}
      data={data}
      style={style}
      pointToLayer={pointToLayer}
      onEachFeature={onEachFeature}
      renderer={renderer}
      pane={pane}
    />
  );
});

export default function SpatialLayers({ spatial }) {
  const ctx = useStrata();
  // Ref stabil: ShapeLayer (memo) tidak perlu dirender ulang setiap kali state bersama berubah
  const ctxRef = useRef(ctx);
  ctxRef.current = ctx;
  if (!spatial) return null;
  const { layers, visible, states, opacityOf, styling, filters } = spatial;
  const theme =
    (BASEMAPS[ctx?.basemap] ?? BASEMAPS[DEFAULT_BASEMAP])?.theme ?? "dark";
  const loading = layers.filter(
    (l) => visible[l.id] && states[l.id]?.status === "loading",
  );

  return (
    <>
      {layers.map((layer) => {
        const state = states[layer.id];
        if (!visible[layer.id] || state?.status !== "ready") return null;
        const all = state.data.geojson.features;
        return (
          <ShapeLayer
            key={layer.id}
            layer={layer}
            features={filters ? filters.featuresOf(layer.id) : all}
            allFeatures={all}
            opacity={opacityOf(layer.id)}
            classification={styling?.classOf(layer.id) ?? null}
            theme={theme}
            ctxRef={ctxRef}
          />
        );
      })}
      {loading.length > 0 && (
        <div className="mv-toast sp-loading" role="status">
          {loading.length === 1
            ? `Memuat data ${loading[0].label.toLowerCase()}…`
            : `Memuat ${loading.length} layer data spasial…`}
        </div>
      )}
    </>
  );
}

// Terbang ke layer saat tombol "Zoom ke layer" ditekan (menunggu data siap bila belum dimuat)
export function SpatialFocus({ spatial }) {
  const map = useMap();
  const focus = spatial?.focus;
  const state = focus ? spatial.states[focus.id] : null;
  const bounds = state?.status === "ready" ? state.data.bounds : null;

  useEffect(() => {
    if (bounds)
      map.flyToBounds(bounds, {
        padding: [48, 48],
        maxZoom: 15,
        duration: 0.8,
      });
    // hanya dijalankan ulang untuk permintaan baru atau saat data baru siap
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus?.nonce, Boolean(bounds)]);

  return null;
}
