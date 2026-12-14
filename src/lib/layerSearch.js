/* ==========================================================================
   Pencarian layer spasial (fungsi murni, teruji di layerSearch.test.js)
   Dipakai kolom "Cari layer" di sidebar dan katalog Quicklook:
   Enter langsung zoom ke hasil teratas.
   - Tidak peka huruf besar/kecil, aksen, garis bawah, dan tanda hubung
     ("pulau js" cocok dengan "Pulau_JS_Namori")
   - Semua kata harus ditemukan, pada nama layer atau nama berkasnya
   - Urutan: sama persis > diawali kata kunci > awal kata > memuat > hanya cocok di nama berkas
   ========================================================================== */

export const normalize = (text) =>
  String(text ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[_\-./\\]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

export const tokensOf = (query) => normalize(query).split(" ").filter(Boolean);

// Skor kecil = lebih relevan; null = tidak cocok
export function scoreLayer(layer, tokens) {
  if (!tokens.length) return 0;
  const label = normalize(layer.label);
  // Ekstensi dibuang agar "js" tidak cocok dengan ".geojson" atau "shp" dengan semua shapefile
  const base = String(layer.name ?? "").replace(/\.[a-z0-9]+$/i, "");
  const file = normalize(`${layer.dir ?? ""} ${base}`);
  if (!tokens.every((t) => label.includes(t) || file.includes(t))) return null;

  const phrase = tokens.join(" ");
  if (label === phrase) return 0;
  if (label.startsWith(phrase)) return 1;
  if (tokens.every((t) => label.includes(t))) {
    const words = label.split(" ");
    const atWordStart = tokens.every((t) => words.some((w) => w.startsWith(t)));
    return atWordStart ? 2 : 3;
  }
  return 4;
}

// Mengembalikan layer yang cocok, terurut dari yang paling relevan
export function searchLayers(layers, query) {
  const tokens = tokensOf(query);
  if (!tokens.length) return [];
  return layers
    .map((layer, index) => ({ layer, index, score: scoreLayer(layer, tokens) }))
    .filter((r) => r.score !== null)
    .sort(
      (a, b) =>
        a.score - b.score ||
        a.layer.label.length - b.layer.label.length ||
        a.index - b.index,
    )
    .map((r) => r.layer);
}
