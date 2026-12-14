/* =====================================================================
   RASTER PENGGUNAAN LAHAN: dibaca dan didekode sekali, lalu dipakai ulang
   loadLandUse() -> { url (PNG data URI), bounds (Leaflet), valueAt(latlng) -> kelas | null }
   ===================================================================== */
import * as L from "leaflet";
import proj4 from "proj4";
import UTIF from "utif";
import { LANDUSE } from "../config/appConfig.js";
import { LANDUSE_CLASSES } from "../data/constants.js";

let landUsePromise = null;

async function decodeLandUse() {
  const response = await fetch(LANDUSE.url);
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
      if (!color || value === LANDUSE.noDataValue) continue;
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
  ].map((point) => proj4(LANDUSE.crs, "EPSG:4326", point));

  return {
    url: canvas.toDataURL("image/png"),
    bounds: L.latLngBounds(corners.map(([lng, lat]) => [lat, lng])),
    valueAt(latlng) {
      const [easting, northing] = proj4("EPSG:4326", LANDUSE.crs, [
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

export function loadLandUse() {
  landUsePromise ??= decodeLandUse().catch((error) => {
    landUsePromise = null; // izinkan percobaan ulang
    throw error;
  });
  return landUsePromise;
}
