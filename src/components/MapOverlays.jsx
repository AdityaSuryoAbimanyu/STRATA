/* ==========================================================================
   Komponen kecil di dalam MapContainer:
   MapCommands   menjalankan perintah `strata:map` + melaporkan pandangan peta
   SelectionLayer sorotan objek terpilih / baris tabel yang disorot
   AnalysisLayer  grafis hasil analisis (zona buffer, garis jarak, objek hasil)
   MapPicker      menunggu satu klik peta untuk alat analisis
   MapLabels      label tergantung skala dengan penghindaran tabrakan
   ========================================================================== */
import { useEffect, useRef, useState } from "react";
import * as L from "leaflet";
import { useMap, useMapEvents } from "react-leaflet";
import { useStrata } from "../state/StrataContext.jsx";
import {
  getFeature,
  repPoint,
  bboxOfFeature,
  areaOfFeature,
} from "../lib/featureRef.js";
import { categoryOf, featureTitle, adminLevel } from "../lib/layerCatalog.js";
import { formatDistance, representativePoint } from "../lib/geo.js";

const HOME = { center: [-10.69, 123.14], zoom: 9 };

export function MapCommands({ onViewChange }) {
  const map = useMap();
  const ctx = useStrata();
  useEffect(() => {
    const run = (e) => {
      const c = e.detail ?? {};
      if (c.type === "fitBbox" && c.bbox) {
        const [w, s, east, n] = c.bbox;
        if (w === east && s === n)
          map.flyTo([s, w], Math.max(map.getZoom(), c.maxZoom ?? 13), {
            duration: 0.7,
          });
        else
          map.flyToBounds(
            [
              [s, w],
              [n, east],
            ],
            {
              padding: c.padding ?? [56, 56],
              maxZoom: c.maxZoom ?? 14,
              duration: 0.75,
            },
          );
      } else if (c.type === "fly" && c.center)
        map.flyTo(c.center, c.zoom ?? map.getZoom(), { duration: 0.75 });
      else if (c.type === "home")
        map.flyTo(HOME.center, HOME.zoom, { duration: 0.8 });
      else if (c.type === "invalidate")
        setTimeout(() => map.invalidateSize(), 60);
    };
    window.addEventListener("strata:map", run);
    // Ukuran peta berubah saat panel detail/tabel/sidebar dibuka: beri tahu Leaflet
    // agar ubin dan koordinat klik tetap tepat (Leaflet hanya memantau resize jendela).
    let frame = 0;
    const ro =
      typeof ResizeObserver === "function"
        ? new ResizeObserver(() => {
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(() =>
              map.invalidateSize({ debounceMoveend: true }),
            );
          })
        : null;
    ro?.observe(map.getContainer());
    return () => {
      window.removeEventListener("strata:map", run);
      ro?.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [map]);
  useMapEvents({
    moveend: () => {
      const c = map.getCenter();
      const view = { center: [c.lat, c.lng], zoom: map.getZoom() };
      if (ctx) ctx.viewRef.current = view;
      onViewChange?.(view);
      window.dispatchEvent(new Event("strata:view"));
    },
  });
  return null;
}

/* ---------- Sorotan ---------- */
function drawHighlight(group, feature, { strong }) {
  const g = feature.geometry;
  const isPoint = /Point/.test(g.type);
  if (isPoint) {
    const pts = g.type === "Point" ? [g.coordinates] : g.coordinates;
    pts.forEach(([lng, lat]) => {
      L.circleMarker([lat, lng], {
        pane: "selection-pane",
        radius: strong ? 12 : 10,
        color: "#0b1210",
        weight: 5,
        opacity: 0.55,
        fill: false,
        interactive: false,
      }).addTo(group);
      L.circleMarker([lat, lng], {
        pane: "selection-pane",
        radius: strong ? 12 : 10,
        color: strong ? "#f6c37a" : "#e8eeea",
        weight: 2.5,
        fill: false,
        interactive: false,
        className: strong ? "ix-pulse" : "",
      }).addTo(group);
    });
    return;
  }
  // halo gelap + garis terang: terbaca di peta dasar gelap maupun terang
  L.geoJSON(feature, {
    pane: "selection-pane",
    interactive: false,
    style: {
      color: "#0b1210",
      weight: strong ? 7 : 6,
      opacity: 0.5,
      fill: false,
    },
  }).addTo(group);
  L.geoJSON(feature, {
    pane: "selection-pane",
    interactive: false,
    style: {
      color: strong ? "#f6c37a" : "#e8eeea",
      weight: strong ? 2.75 : 2,
      opacity: 1,
      fillColor: "#f6c37a",
      fillOpacity: strong ? 0.1 : 0.04,
      dashArray: strong ? null : "4 4",
    },
  }).addTo(group);
}

export function SelectionLayer() {
  const map = useMap();
  const ctx = useStrata();
  const group = useRef(null);
  const feature = ctx ? getFeature(ctx.spatial, ctx.selection) : null;
  const hovered = ctx ? getFeature(ctx.spatial, ctx.hovered) : null;
  useEffect(() => {
    group.current = L.layerGroup().addTo(map);
    return () => group.current.remove();
  }, [map]);
  useEffect(() => {
    const g = group.current;
    if (!g) return;
    g.clearLayers();
    if (hovered && hovered !== feature)
      drawHighlight(g, hovered, { strong: false });
    if (feature) drawHighlight(g, feature, { strong: true });
  }, [feature, hovered]);
  return null;
}

/* ---------- Grafis analisis ---------- */
export function AnalysisLayer() {
  const map = useMap();
  const ctx = useStrata();
  const graphics = ctx?.analysis?.graphics ?? null;
  useEffect(() => {
    if (!graphics) return undefined;
    const group = L.layerGroup().addTo(map);
    const style = (f) => {
      const r = f.properties?.role;
      if (r === "zone")
        return {
          color: "#e0a458",
          weight: 1.5,
          dashArray: "6 5",
          fillColor: "#e0a458",
          fillOpacity: 0.07,
        };
      if (r === "origin")
        return {
          color: "#f3f6f4",
          weight: 2.5,
          fillColor: "#f3f6f4",
          fillOpacity: 0.12,
        };
      if (r === "link")
        return {
          color: "#f3f6f4",
          weight: 1.5,
          dashArray: "3 5",
          opacity: 0.9,
        };
      if (r === "choropleth")
        return {
          color: "#0b1210",
          weight: 0.8,
          fillColor: f.properties.fill,
          fillOpacity: 0.78,
        };
      return {
        color: f.properties?.color ?? "#e0a458",
        weight: r === "hit2" ? 1.5 : 2.5,
        fillColor: f.properties?.color ?? "#e0a458",
        fillOpacity: r === "hit2" ? 0.08 : 0.22,
      };
    };
    L.geoJSON(graphics, {
      pane: "analysis-pane",
      interactive: false,
      style,
      pointToLayer: (f, latlng) =>
        L.circleMarker(latlng, {
          pane: "analysis-pane",
          radius: f.properties?.role === "origin" ? 7 : 6,
          color: "#0b1210",
          weight: 2,
          fillColor:
            f.properties?.role === "origin"
              ? "#f3f6f4"
              : (f.properties?.color ?? "#e0a458"),
          fillOpacity: 1,
          interactive: false,
        }),
      onEachFeature: (f, layer) => {
        const p = f.properties ?? {};
        if (p.role === "link" && Number.isFinite(p.label))
          layer.bindTooltip(`${p.rank}. ${formatDistance(p.label)}`, {
            permanent: true,
            direction: "center",
            className: "ix-dist-label",
            interactive: false,
          });
      },
    }).addTo(group);
    // Hasil "per wilayah": angka tampil permanen di titik interior tiap wilayah. Lapisan analisis
    // sengaja tidak interaktif (klik tetap sampai ke objek di bawahnya), jadi tooltip hover tidak dipakai.
    graphics.features.forEach((f) => {
      const p = f.properties ?? {};
      if (p.role !== "choropleth" || p.count == null) return;
      const rp = representativePoint(f.geometry);
      if (!rp) return;
      L.marker([rp[1], rp[0]], {
        pane: "labels-pane",
        interactive: false,
        keyboard: false,
        icon: L.divIcon({
          className: "map-label lbl-count",
          html: `<span>${esc(String(p.count))}</span>`,
          iconSize: null,
          iconAnchor: [0, 0],
        }),
      }).addTo(group);
    });
    return () => group.remove();
  }, [graphics, map]);
  return null;
}

/* ---------- Pemilih titik ---------- */
export function MapPicker() {
  const map = useMap();
  const ctx = useStrata();
  const active = Boolean(ctx?.pick);
  const resolvePick = ctx?.resolvePick;
  useEffect(() => {
    const el = map.getContainer();
    el.classList.toggle("is-picking", active);
    if (!active) return undefined;
    const onClick = (e) =>
      resolvePick({ lat: e.latlng.lat, lng: e.latlng.lng });
    const onKey = (e) => {
      if (
        e.key !== "Escape" ||
        e.defaultPrevented ||
        document.querySelector('[aria-modal="true"]')
      )
        return;
      e.preventDefault();
      resolvePick(null);
    };
    map.on("click", onClick);
    window.addEventListener("keydown", onKey);
    return () => {
      el.classList.remove("is-picking");
      map.off("click", onClick);
      window.removeEventListener("keydown", onKey);
    };
  }, [active, map, resolvePick]);
  return null;
}

/* ---------- Label tergantung skala ---------- */
// Zoom minimum label per jenis layer (kartografi: umum di skala kecil, rinci di skala besar)
function labelMinZoom(layer) {
  const lvl = adminLevel(layer);
  if (lvl?.level === 1) return 8;
  if (lvl?.level === 2) return 10;
  if (lvl?.level === 3) return 12;
  const cat = categoryOf(layer);
  if (/pulau/i.test(layer.id)) return 9;
  if (layer.geometry === "point") return 11;
  if (layer.geometry === "line") return 10;
  if (cat === "education" || cat === "social" || cat === "language") return 10;
  return 11;
}
const MAX_LABELS = 140;
const esc = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );

export function MapLabels() {
  const map = useMap();
  const ctx = useStrata();
  const [tick, setTick] = useState(0);
  useMapEvents({ moveend: () => setTick((t) => t + 1) });
  const spatial = ctx?.spatial;
  const presenting = ctx?.presenting;
  const spatialRef = useRef(spatial);
  spatialRef.current = spatial;

  useEffect(() => {
    const spatial = spatialRef.current;
    if (!spatial) return undefined;
    const group = L.layerGroup().addTo(map);
    const zoom = map.getZoom();
    const view = map.getBounds().pad(0.05);
    const size = map.getSize();
    const cands = [];
    spatial.layers.forEach((layer) => {
      if (
        !spatial.visible[layer.id] ||
        spatial.states[layer.id]?.status !== "ready"
      )
        return;
      if (zoom < labelMinZoom(layer)) return;
      const cat = categoryOf(layer);
      const lvl = adminLevel(layer);
      const feats = spatial.filters
        ? spatial.filters.featuresOf(layer.id)
        : spatial.states[layer.id].data.geojson.features;
      feats.forEach((f) => {
        const b = bboxOfFeature(f);
        if (
          !b ||
          !view.intersects([
            [b[1], b[0]],
            [b[3], b[2]],
          ])
        )
          return;
        const text = featureTitle(f.properties, cat, null);
        if (!text) return;
        const p = repPoint(f);
        if (!p || !view.contains([p[1], p[0]])) return;
        const weight =
          layer.geometry === "polygon"
            ? areaOfFeature(f) / 1e6 + (lvl ? (4 - lvl.level) * 1e4 : 0)
            : layer.geometry === "line"
              ? 50
              : 10;
        cands.push({
          text,
          p,
          weight,
          cls:
            layer.geometry === "polygon"
              ? lvl
                ? `lbl-admin lbl-l${lvl.level}`
                : "lbl-area"
              : layer.geometry === "line"
                ? "lbl-line"
                : "lbl-point",
          point: layer.geometry === "point",
        });
      });
    });
    cands.sort((a, b) => b.weight - a.weight);
    // Penghindaran tabrakan sederhana di ruang piksel
    const placed = [];
    const seen = new Set();
    let n = 0;
    for (const c of cands) {
      if (n >= MAX_LABELS) break;
      const key = `${c.text}|${Math.round(c.p[0] * 50)}|${Math.round(c.p[1] * 50)}`;
      if (seen.has(key)) continue; // label sama dari layer kecamatan & tematik
      const pt = map.latLngToContainerPoint([c.p[1], c.p[0]]);
      const w = Math.min(180, c.text.length * 6.6 + 10);
      const h = 16;
      const box = c.point
        ? [pt.x + 8, pt.y - h / 2, pt.x + 8 + w, pt.y + h / 2]
        : [pt.x - w / 2, pt.y - h / 2, pt.x + w / 2, pt.y + h / 2];
      if (box[0] < 0 || box[1] < 0 || box[2] > size.x || box[3] > size.y)
        continue;
      if (
        placed.some(
          (q) =>
            box[0] < q[2] + 4 &&
            box[2] + 4 > q[0] &&
            box[1] < q[3] + 2 &&
            box[3] + 2 > q[1],
        )
      )
        continue;
      placed.push(box);
      seen.add(key);
      n++;
      L.marker([c.p[1], c.p[0]], {
        pane: "labels-pane",
        interactive: false,
        keyboard: false,
        icon: L.divIcon({
          className: `map-label ${c.cls}`,
          html: `<span>${esc(c.text)}</span>`,
          iconSize: null,
          iconAnchor: [0, 0],
        }),
      }).addTo(group);
    }
    return () => group.remove();
    // dihitung ulang hanya saat peta bergerak, layer tampil/dimuat, atau filter berubah
  }, [
    map,
    tick,
    presenting,
    spatial?.visible,
    spatial?.states,
    spatial?.filters?.specs,
  ]);
  return null;
}

/* ---------- Spanduk mode pilih titik (di luar MapContainer) ---------- */
export function PickBanner() {
  const ctx = useStrata();
  if (!ctx?.pick) return null;
  return (
    <div className="ix-pickbar" role="status">
      <span>{ctx.pick.label}. Esc untuk batal.</span>
      <button type="button" onClick={() => ctx.resolvePick(null)}>
        Batal
      </button>
    </div>
  );
}
