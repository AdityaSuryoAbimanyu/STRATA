/* ==========================================================================
   Metadata dataset yang TIDAK tersimpan di shapefile: sumber, tahun, keterbatasan.
   Isi kolom yang Anda ketahui. Nilai null ditampilkan apa adanya sebagai
   "Belum dicantumkan" supaya pembaca tahu informasinya memang belum ada,
   bukan disembunyikan. Jangan isi dengan tebakan.

   Kunci = id layer di public/data/manifest.json. Entri manifest juga boleh
   membawa kolom yang sama (source, year, updated, limitations, methodology);
   nilai di manifest dipakai bila entri di sini null.
   ========================================================================== */

export const LAYER_META = {
  "pendidikan-namori": {
    source: null,
    year: null,
    limitations:
      "Angka sekolah, guru, dan murid dicatat per kecamatan. Poligon kecamatan tidak menunjukkan lokasi sekolah, jadi jarak ke sekolah tidak dapat dihitung dari data ini.",
  },
  "kecamatan-data-sosial-asessment": {
    source: null,
    year: null,
    limitations:
      "Nilai berlaku untuk seluruh poligon kecamatan (data agregat).",
  },
  "kecamatan-kesehatan": {
    source: null,
    year: null,
    limitations:
      "Nilai berlaku untuk seluruh poligon kecamatan (data agregat).",
  },
  "bahasa-namori": {
    source: null,
    year: null,
    limitations:
      "Poligon menunjukkan wilayah sebaran bahasa yang tercatat, bukan jumlah penutur atau dominasi bahasa.",
  },
  "jangkauan-nelayan-kecil-4-nmi": {
    source: null,
    year: null,
    limitations:
      "Zona jangkauan (batas jarak dari pantai), bukan jejak pelayaran aktual.",
  },
  "jangkauan-nelayan-kecil-12-nmi": {
    source: null,
    year: null,
    limitations:
      "Zona jangkauan (batas jarak dari pantai), bukan jejak pelayaran aktual.",
  },
  "jelajah-nelayan-semi-modern-namori": {
    source: null,
    year: null,
    limitations:
      "Jumlah garis sedikit. Perlakukan sebagai rute indikatif kecuali sumber data menyatakan berasal dari lintasan GPS.",
  },
  "perkiraan-lokasi-keramba": {
    source: null,
    year: null,
    limitations: "Sesuai namanya, lokasi keramba bersifat perkiraan.",
  },
  "wilayah-studi-namori": {
    source: null,
    year: null,
    limitations: null,
  },
};

// Metadata data inti (sumur, blok, site) untuk dialog Tentang data
export const CORE_META = {
  wells: {
    label: "Sumur",
    file: "wells.geojson",
    limitations:
      "Kedalaman formasi diperlakukan sebagai batas bawah formasi. Aplikasi tidak menghitung cadangan atau potensi migas.",
  },
  blocks: {
    label: "Blok kerja",
    file: "block.geojson",
    limitations:
      "Blok bertanda is_dummy adalah data contoh, bukan wilayah kerja nyata.",
  },
  sites: { label: "Site", file: "sites.geojson", limitations: null },
  landuse: {
    label: "Penggunaan lahan",
    file: "landuse/Landuse_Rote.tif",
    limitations:
      "Raster 5 kelas dalam UTM 51S; kelas 15 berarti tidak ada data.",
  },
};
