// Peta warna formasi, dipakai bersama oleh well log, penampang, dan viewer 3D.

export const FORMATION_COLORS = {
  "Talang Akar": "#d9a24f", // batupasir: oren
  Baturaja: "#c9c2a6", // batugamping: krem
  Gumai: "#5b84a8", // serpih: biru keabuan
  "Air Benakat": "#8a6a3c", // coklat tanah
  TD: "#4a5560", // total depth / dasar sumur
};

// Warna cadangan untuk formasi yang belum terdaftar di atas
export const FORMATION_FALLBACK_COLOR = "#6f7f8c";

export const STATUS_COLORS = {
  active: "#5fd0a8",
  dry: "#a8776a",
};

// Kelas 15 (tidak ada data) sengaja tidak terdaftar: raster memperlakukannya sebagai transparan.
export const LANDUSE_CLASSES = {
  1: { name: "Air", color: "#3188bd" },
  2: { name: "Hutan", color: "#39754c" },
  3: { name: "Lahan Kosong", color: "#d2a64a" },
  4: { name: "Lahan Terbangun", color: "#b9574d" },
  5: { name: "Sawah/Perkebunan", color: "#8da64f" },
};
