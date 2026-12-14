import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import * as L from "leaflet";
import proj4 from "proj4";
import UTIF from "utif";
import {
  MapContainer,
  TileLayer,
  Polygon,
  CircleMarker,
  Tooltip,
  Popup,
  ScaleControl,
  ZoomControl,
  useMap,
  useMapEvents,
} from "react-leaflet";
import { LANDUSE_CLASSES, STATUS_COLORS } from "../data/constants.js";
import SpatialLayers, {
  MapPanes,
  SpatialFocus,
  toolActive,
} from "./SpatialLayers.jsx";
import {
  AnalysisLayer,
  MapCommands,
  MapLabels,
  MapPicker,
  SelectionLayer,
} from "./MapOverlays.jsx";
import { BASEMAPS, DEFAULT_BASEMAP } from "../config/appConfig.js";
import { useStrata } from "../state/StrataContext.jsx";
import "./map-ui.css";
import MapTools from "./MapTools.jsx";
import MapLegend from "./MapLegend.jsx";
import EducationOnMap from "./EducationOnMap.jsx";
import ErrorBoundary from "./ErrorBoundary.jsx";

const CENTER = [-10.69, 123.14];
const LANDUSE_URL = "/data/landuse/Landuse_Rote.tif";
const LANDUSE_CRS = "EPSG:32751";
const NO_DATA_VALUE = 15;
const ACCENT = "#e0a458";
const SITE_COLORS = ["#4c9c83", "#d39a4d", "#5a8fb5", "#b46b63"];
const LABEL_ZOOM = 14; // mulai zoom ini, id sumur ditampilkan permanen di samping titik
const pickColor = (i) =>
  SITE_COLORS[
    ((i % SITE_COLORS.length) + SITE_COLORS.length) % SITE_COLORS.length
  ];

// Blok/site boleh Polygon atau MultiPolygon (termasuk lubang); Leaflet menerima array bertingkat
const toLatLngs = (feature) => {
  const g = feature.geometry;
  if (g?.type === "MultiPolygon")
    return L.GeoJSON.coordsToLatLngs(g.coordinates, 2);
  if (g?.type === "Polygon") return L.GeoJSON.coordsToLatLngs(g.coordinates, 1);
  return [];
};

/* ------------------------------------------------------------------ *
 *  Raster penggunaan lahan: didekode sekali, lalu dipakai ulang
 * ------------------------------------------------------------------ */
let landUsePromise = null;

async function decodeLandUse() {
  const response = await fetch(LANDUSE_URL);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const buffer = await response.arrayBuffer();
  const image = UTIF.decode(buffer)[0];
  if (!image) throw new Error("GeoTIFF tidak memiliki image directory.");
  UTIF.decodeImage(buffer, image);

  const { width, height } = image;
  const rowBytes = Math.ceil(width / 2);
  const classAt = (row, column) => {
    const packed = image.data[row * rowBytes + (column >> 1)];
    return column % 2 === 0 ? packed >> 4 : packed & 15;
  };

  const palette = Object.fromEntries(
    Object.entries(LANDUSE_CLASSES).map(([value, { color }]) => {
      const hex = color.slice(1);
      return [
        value,
        [0, 2, 4].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)),
      ];
    }),
  );

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas raster tidak dapat dibuat.");
  const pixels = context.createImageData(width, height);
  for (let row = 0; row < height; row++) {
    for (let column = 0; column < width; column++) {
      const value = classAt(row, column);
      const color = palette[value];
      if (!color || value === NO_DATA_VALUE) continue;
      const offset = (row * width + column) * 4;
      pixels.data[offset] = color[0];
      pixels.data[offset + 1] = color[1];
      pixels.data[offset + 2] = color[2];
      pixels.data[offset + 3] = 235;
    }
  }
  context.putImageData(pixels, 0, 0);

  const scale = image.t33550;
  const tiePoint = image.t33922;
  if (!scale || !tiePoint)
    throw new Error("Informasi georeferensi TIFF tidak lengkap.");
  const xmin = tiePoint[3] - tiePoint[0] * scale[0];
  const ymax = tiePoint[4] + tiePoint[1] * scale[1];
  const xmax = xmin + width * scale[0];
  const ymin = ymax - height * scale[1];
  const corners = [
    [xmin, ymin],
    [xmin, ymax],
    [xmax, ymin],
    [xmax, ymax],
  ].map((point) => proj4(LANDUSE_CRS, "EPSG:4326", point));

  return {
    url: canvas.toDataURL("image/png"),
    bounds: L.latLngBounds(corners.map(([lng, lat]) => [lat, lng])),
    valueAt(latlng) {
      const [easting, northing] = proj4("EPSG:4326", LANDUSE_CRS, [
        latlng.lng,
        latlng.lat,
      ]);
      const column = Math.floor((easting - xmin) / scale[0]);
      const row = Math.floor((ymax - northing) / scale[1]);
      const inside = column >= 0 && column < width && row >= 0 && row < height;
      return inside ? classAt(row, column) : null;
    },
  };
}

function loadLandUse() {
  landUsePromise ??= decodeLandUse().catch((error) => {
    landUsePromise = null; // izinkan percobaan ulang
    throw error;
  });
  return landUsePromise;
}

function MapViewport({ bounds, maxZoom, skipFirst }) {
  const map = useMap();
  // Tautan berbagi membawa pandangan sendiri: batas awal dilewati sampai level peta berubah.
  // (Dibandingkan per objek, bukan "jalankan sekali", agar aman di React StrictMode.)
  const skip = useRef(skipFirst ? bounds : null);
  useEffect(() => {
    if (skip.current && bounds === skip.current) return;
    skip.current = null;
    if (bounds?.isValid())
      map.flyToBounds(bounds, { padding: [48, 48], maxZoom, duration: 0.75 });
  }, [bounds, map, maxZoom]);
  return null;
}

// Melaporkan zoom peta ke induk (dipakai untuk menampilkan label sumur pada zoom dekat)
function ZoomTracker({ onZoom }) {
  const map = useMap();
  useMapEvents({ zoomend: () => onZoom(map.getZoom()) });
  useEffect(() => {
    onZoom(map.getZoom());
  }, [map, onZoom]);
  return null;
}

// Menggeser peta bila sumur yang dipilih berada di dekat atau di luar tepi layar
function WellFocus({ well }) {
  const map = useMap();
  useEffect(() => {
    if (!well) return;
    const point = L.latLng(well.lat, well.lng);
    if (!map.getBounds().pad(-0.18).contains(point))
      map.panTo(point, { animate: true, duration: 0.6 });
    // hanya saat sumur yang dipilih berganti
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [well?.id, map]);
  return null;
}

function LandUseLayer({ enabled }) {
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
          opacity: 0.9,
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
          {selection.value === NO_DATA_VALUE
            ? "Tidak ada data"
            : "Di luar cakupan raster"}
        </strong>
      )}
    </Popup>
  );
}

/* ------------------------------------------------------------------ *
 *  Peta
 * ------------------------------------------------------------------ */
export default function MapView({
  wells,
  blocks,
  sites,
  layers,
  spatial,
  selectedId,
  onSelectWell,
  onWellScopeChange,
  nav,
  overlays,
  children,
}) {
  const [mapLevel, setMapLevel] = useState("blocks");
  const [selectedBlockId, setSelectedBlockId] = useState(null);
  const [selectedSiteId, setSelectedSiteId] = useState(null);
  const ctx = useStrata();
  const [localBasemap, setLocalBasemap] = useState(DEFAULT_BASEMAP);
  const basemap = ctx?.basemap ?? localBasemap;
  const setBasemap = ctx?.setBasemap ?? setLocalBasemap;
  const initialView = useRef(ctx?.viewRef.current ?? null).current;
  const [zoom, setZoom] = useState(initialView?.zoom ?? 9);

  const selectedBlock =
    blocks.find((f) => f.properties.id === selectedBlockId) ?? null;
  const selectedSite =
    sites.find((s) => s.properties.id === selectedSiteId) ?? null;

  const blockShapes = useMemo(
    () =>
      blocks.map((feature, index) => ({
        feature,
        index,
        positions: toLatLngs(feature),
        siteCount: sites.filter(
          (s) => s.properties.block_id === feature.properties.id,
        ).length,
      })),
    [blocks, sites],
  );

  const siteShapes = useMemo(
    () =>
      sites
        .filter((s) => s.properties.block_id === selectedBlockId)
        .map((feature, index) => ({
          feature,
          index,
          positions: toLatLngs(feature),
        })),
    [sites, selectedBlockId],
  );

  const siteWells = useMemo(
    () =>
      selectedSite
        ? wells.filter((w) => selectedSite.properties.well_ids.includes(w.id))
        : [],
    [wells, selectedSite],
  );

  const blocksBounds = useMemo(
    () =>
      blocks.length
        ? L.geoJSON({ type: "FeatureCollection", features: blocks }).getBounds()
        : null,
    [blocks],
  );
  const selectedBlockBounds = useMemo(
    () => (selectedBlock ? L.geoJSON(selectedBlock).getBounds() : null),
    [selectedBlock],
  );
  const siteBounds = useMemo(
    () => (selectedSite ? L.geoJSON(selectedSite).getBounds() : null),
    [selectedSite],
  );
  const viewportBounds =
    mapLevel === "blocks"
      ? blocksBounds
      : mapLevel === "sites"
        ? selectedBlockBounds
        : siteBounds;
  const focusWell =
    mapLevel === "wells"
      ? (siteWells.find((w) => w.id === selectedId) ?? null)
      : null;

  function enterSites(workBlock) {
    setSelectedBlockId(workBlock.properties.id);
    setMapLevel("sites");
    setSelectedSiteId(null);
    onSelectWell(null);
    onWellScopeChange(null);
  }

  function enterWells(site) {
    setSelectedSiteId(site.properties.id);
    setMapLevel("wells");
    onSelectWell(null);
    onWellScopeChange({
      id: site.properties.id,
      name: site.properties.name,
      wells: wells.filter((w) => site.properties.well_ids.includes(w.id)),
    });
  }

  function returnToBlocks() {
    setSelectedBlockId(null);
    setSelectedSiteId(null);
    setMapLevel("blocks");
    onSelectWell(null);
    onWellScopeChange(null);
  }

  function returnToSites() {
    setMapLevel("sites");
    onSelectWell(null);
    onWellScopeChange(null);
  }

  useEffect(() => {
    if (!nav) return;
    if (nav.type === "block") {
      const block = blocks.find((b) => b.properties.id === nav.id);
      if (block) enterSites(block);
      return;
    }
    const site =
      nav.type === "site"
        ? sites.find((s) => s.properties.id === nav.id)
        : sites.find((s) => s.properties.well_ids.includes(nav.id));
    if (!site) return;
    setSelectedBlockId(site.properties.block_id);
    enterWells(site);
    if (nav.type === "well") onSelectWell(nav.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nav?.nonce]);

  // Esc = mundur satu langkah: batalkan pilihan sumur, lalu naik satu level.
  // Dilewati bila ada dialog terbuka, popup terbuka, sedang mengukur, atau fokus ada di kolom isian.
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (/input|textarea|select/i.test(e.target?.tagName ?? "")) return;
      if (
        document.querySelector(
          '[aria-modal="true"], .leaflet-popup, .leaflet-container.is-measuring, .leaflet-container.is-picking, .st-card, .pr-title',
        )
      )
        return;
      if (selectedId) onSelectWell(null);
      else if (mapLevel === "wells") returnToSites();
      else if (mapLevel === "sites") returnToBlocks();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapLevel, selectedId]);

  const crumbs = [{ key: "blocks", label: "Pulau Rote", go: returnToBlocks }];
  if (mapLevel !== "blocks")
    crumbs.push({
      key: "sites",
      label: selectedBlock?.properties?.name ?? "Blok kerja",
      go: returnToSites,
    });
  if (mapLevel === "wells")
    crumbs.push({
      key: "wells",
      label: selectedSite?.properties?.name ?? "Sumur",
    });
  const hint = {
    blocks: "Pilih blok untuk melihat wilayah site",
    sites: "Pilih wilayah site",
    wells: `${siteWells.length} sumur`,
  }[mapLevel];
  const isDummy =
    selectedBlock?.properties?.is_dummy || selectedSite?.properties?.is_dummy;
  const base = BASEMAPS[basemap] ?? BASEMAPS[DEFAULT_BASEMAP];
  const labelsOn = zoom >= LABEL_ZOOM;

  return (
    <div className={`map-wrap basemap-${base.theme ?? "dark"}`}>
      {/* Panggung peta: semua kontrol mengambang diposisikan relatif terhadap area ini,
          sehingga tabel atribut dan bilah status di bawahnya tidak ditimpa */}
      <div className="map-stage">
        <div className="mv-top">
          <nav className="mv-trail" aria-label="Navigasi peta">
            <ol>
              {crumbs.map((crumb, i) => (
                <li key={crumb.key}>
                  {i === crumbs.length - 1 ? (
                    <strong aria-current="page">{crumb.label}</strong>
                  ) : (
                    <button
                      type="button"
                      className="mv-crumb"
                      title={`Kembali ke ${crumb.label}`}
                      onClick={crumb.go}
                    >
                      {crumb.label}
                    </button>
                  )}
                </li>
              ))}
            </ol>
            {isDummy && <span className="mv-badge">Data dummy</span>}
            <span className="mv-hint" aria-live="polite">
              {hint}
              {mapLevel !== "blocks" && (
                <kbd title="Tekan Esc untuk mundur satu langkah">Esc</kbd>
              )}
            </span>
          </nav>

          <div className="mv-basemaps" role="group" aria-label="Peta dasar">
            {Object.entries(BASEMAPS).map(([key, item]) => (
              <button
                key={key}
                type="button"
                className={basemap === key ? "active" : ""}
                aria-pressed={basemap === key}
                title={item.hint}
                onClick={() => setBasemap(key)}
              >
                <i className={`mv-bm-sw bm-${key}`} aria-hidden="true" />
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <MapLegend
          layers={layers}
          wells={wells}
          blocks={blocks}
          spatial={spatial}
        />

        <MapContainer
          center={initialView?.center ?? CENTER}
          zoom={initialView?.zoom ?? 9}
          className="map"
          zoomControl={false}
        >
          <MapPanes />
          <MapCommands />
          <MapViewport
            bounds={viewportBounds}
            maxZoom={
              mapLevel === "blocks" ? 10 : mapLevel === "sites" ? 13 : 15
            }
            skipFirst={Boolean(initialView)}
          />
          <ZoomTracker onZoom={setZoom} />
          <WellFocus well={focusWell} />
          <TileLayer
            key={basemap}
            attribution={base.attribution}
            url={base.url}
            subdomains={base.subdomains ?? "abc"}
            maxNativeZoom={base.maxNativeZoom ?? 19}
            maxZoom={19}
          />
          <ZoomControl position="bottomright" />
          <ScaleControl position="bottomleft" imperial={false} />
          <MapTools />

          <LandUseLayer enabled={layers.landuse} />
          <SpatialLayers spatial={spatial} />
          <SpatialFocus spatial={spatial} />
          <AnalysisLayer />
          <SelectionLayer />
          <MapLabels />
          <MapPicker />
          <ErrorBoundary name="Visualisasi pendidikan" inline>
            <EducationOnMap spatial={spatial} />
          </ErrorBoundary>

          {layers.block &&
            mapLevel === "blocks" &&
            blockShapes.map(({ feature, index, positions, siteCount }) => {
              const dummy = feature.properties.is_dummy;
              const color = dummy ? pickColor(index - 1) : ACCENT;
              const rest = {
                weight: dummy ? 2 : 3,
                fillOpacity: dummy ? 0.24 : 0.16,
              };
              return (
                <Polygon
                  key={feature.properties.id}
                  positions={positions}
                  eventHandlers={{
                    click: (e) =>
                      !toolActive(e.target._map) && enterSites(feature),
                    mouseover: (e) =>
                      e.target.setStyle({ weight: 4, fillOpacity: 0.36 }),
                    mouseout: (e) => e.target.setStyle(rest),
                  }}
                  pathOptions={{
                    color,
                    fillColor: color,
                    ...rest,
                    dashArray: dummy ? "6 4" : null,
                    className: dummy ? "dummy-block-area" : "work-block-area",
                  }}
                >
                  <Tooltip
                    direction="center"
                    permanent
                    className="site-map-tooltip"
                  >
                    <strong>{feature.properties.name}</strong>
                    <span>
                      {siteCount} site{dummy ? ", data dummy" : ""}
                    </span>
                  </Tooltip>
                </Polygon>
              );
            })}

          {layers.block &&
            mapLevel === "sites" &&
            siteShapes.map(({ feature, index, positions }) => (
              <Polygon
                key={feature.properties.id}
                positions={positions}
                eventHandlers={{
                  click: (e) =>
                    !toolActive(e.target._map) && enterWells(feature),
                  mouseover: (e) =>
                    e.target.setStyle({ weight: 3, fillOpacity: 0.5 }),
                  mouseout: (e) =>
                    e.target.setStyle({ weight: 2, fillOpacity: 0.3 }),
                }}
                pathOptions={{
                  color: pickColor(index),
                  weight: 2,
                  fillColor: pickColor(index),
                  fillOpacity: 0.3,
                  className: "site-area",
                }}
              >
                <Tooltip
                  direction="center"
                  permanent
                  className="site-map-tooltip"
                >
                  <strong>{feature.properties.name}</strong>
                  <span>
                    {feature.properties.well_ids.length} sumur
                    {feature.properties.is_dummy ? ", data dummy" : ""}
                  </span>
                </Tooltip>
              </Polygon>
            ))}

          {layers.block && mapLevel === "wells" && selectedSite && (
            <Polygon
              positions={toLatLngs(selectedSite)}
              interactive={false}
              pathOptions={{
                color: ACCENT,
                weight: 3,
                fillColor: ACCENT,
                fillOpacity: 0.08,
              }}
            />
          )}

          {layers.wells &&
            mapLevel === "wells" &&
            siteWells.map((w) => {
              const selected = selectedId === w.id;
              return (
                <Fragment key={w.id}>
                  {selected && (
                    <CircleMarker
                      center={[w.lat, w.lng]}
                      radius={15}
                      pane="wells-pane"
                      interactive={false}
                      pathOptions={{
                        color: ACCENT,
                        weight: 2,
                        fill: false,
                        className: "well-halo",
                      }}
                    />
                  )}
                  <CircleMarker
                    center={[w.lat, w.lng]}
                    radius={selected ? 9 : 7}
                    pane="wells-pane"
                    pathOptions={{
                      className: "well-point",
                      color: "#0b1210",
                      weight: selected ? 3 : 2,
                      fillColor: STATUS_COLORS[w.status],
                      fillOpacity: 1,
                    }}
                    eventHandlers={{
                      click: (e) =>
                        !toolActive(e.target._map) && onSelectWell(w.id),
                      mouseover: (e) => e.target.setRadius(selected ? 10 : 9),
                      mouseout: (e) => e.target.setRadius(selected ? 9 : 7),
                    }}
                  >
                    <Tooltip
                      key={labelsOn ? "label" : "hover"}
                      permanent={labelsOn}
                      direction={labelsOn ? "right" : "top"}
                      offset={labelsOn ? [10, 0] : [0, -8]}
                      className={`site-map-tooltip${labelsOn ? " well-label" : ""}`}
                    >
                      <strong>{w.id}</strong>
                      {!labelsOn && <span>{w.name}</span>}
                    </Tooltip>
                  </CircleMarker>
                </Fragment>
              );
            })}
        </MapContainer>
        {overlays}
      </div>
      {children}
      <div className="mv-status" id="mv-status" />
    </div>
  );
}
