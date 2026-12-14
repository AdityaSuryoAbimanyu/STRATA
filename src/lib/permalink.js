/* =====================================================================
   HELPER PERMALINK (Membaca & Membentuk Hash State URL Peta)
   ===================================================================== */

/**
 * Membaca URL hash (#lat=-10.5&lng=123.4&zoom=8 atau #8/-10.5/123.4)
 * @param {string} [hash] - Hash string opsional
 * @returns {Object} State tampilan peta yang di-parse
 */
export function parseHash(
  hash = typeof window !== "undefined" ? window.location.hash : "",
) {
  const clean = (hash || "").replace(/^#\/?/, "").trim();
  if (!clean) return {};

  const state = {};

  // Parse format URLSearchParams (#lat=-10.5&lng=123.4&zoom=8)
  if (clean.includes("=") || clean.includes("&")) {
    const params = new URLSearchParams(clean);
    if (params.has("lat")) state.lat = parseFloat(params.get("lat"));
    if (params.has("lng")) state.lng = parseFloat(params.get("lng"));
    if (params.has("zoom") || params.has("z"))
      state.zoom = parseFloat(params.get("zoom") || params.get("z"));
    if (params.has("basemap") || params.has("b"))
      state.basemap = params.get("basemap") || params.get("b");
    if (params.has("layers") || params.has("l")) {
      const l = params.get("layers") || params.get("l");
      state.layers = l ? l.split(",") : [];
    }
    if (params.has("well") || params.has("w"))
      state.wellId = params.get("well") || params.get("w");
    return state;
  }

  // Parse format posisional (#zoom/lat/lng/basemap)
  const parts = clean.split("/");
  if (parts.length >= 3) {
    const zoom = parseFloat(parts[0]);
    const lat = parseFloat(parts[1]);
    const lng = parseFloat(parts[2]);

    if (Number.isFinite(zoom)) state.zoom = zoom;
    if (Number.isFinite(lat)) state.lat = lat;
    if (Number.isFinite(lng)) state.lng = lng;
    if (parts[3]) state.basemap = parts[3];
  }

  return state;
}

/**
 * Membentuk string URL hash baru dari state peta
 * @param {Object} state - Object berisi { lat, lng, zoom, basemap, layers, wellId }
 * @returns {string} String hash berawalan '#'
 */
export function buildHash(state = {}) {
  const { lat, lng, zoom, basemap, layers, wellId } = state;
  const params = new URLSearchParams();

  if (Number.isFinite(lat)) params.set("lat", lat.toFixed(5));
  if (Number.isFinite(lng)) params.set("lng", lng.toFixed(5));
  if (Number.isFinite(zoom)) params.set("zoom", String(Math.round(zoom)));
  if (basemap) params.set("basemap", basemap);
  if (Array.isArray(layers) && layers.length > 0)
    params.set("layers", layers.join(","));
  if (wellId) params.set("well", wellId);

  const str = params.toString();
  return str ? `#${str}` : "";
}
