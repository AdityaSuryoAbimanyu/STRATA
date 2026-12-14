/* ==========================================================================
   Konfigurasi aplikasi Strata. Ubah teks, sumber data, dan tombol di SINI,
   tanpa menyentuh komponen.
   ========================================================================== */

/* ---------- 1. Identitas ---------- */
export const APP_TITLE = "Strata";
export const APP_SUBTITLE = "Geospatial intelligence Pulau Rote";
export const DOCUMENT_TITLE = `${APP_TITLE} | Geospatial intelligence Pulau Rote`;
// Nama wilayah studi yang tampil di Ringkasan, cerita, dan mode presentasi
export const STUDY_AREA = "Pulau Rote dan sekitarnya";

/* ---------- 2. Sumber data inti ----------
   Ganti dengan endpoint API/PostGIS bila data sudah datang dari backend. */
export const DATA_FILES = {
wells: `${import.meta.env.BASE_URL}data/wells.geojson`,
blocks: `${import.meta.env.BASE_URL}data/block.geojson`,
sites: `${import.meta.env.BASE_URL}data/sites.geojson`,
};

/* ---------- 3. Layer peta bawaan (nyala/mati saat pertama dibuka) ---------- */
export const DEFAULT_LAYERS = { block: true, wells: true, landuse: false };

/* ---------- 3b. Layer data spasial (shapefile/GeoJSON tambahan) saat pertama dibuka ----------
   false = semua mati dan baru diunduh saat dinyalakan (halaman terbuka cepat dan ringan).
   true  = semua langsung dimuat. */
export const SPATIAL_LAYERS_ON_START = false;

/* ---------- 3c. Peta dasar ----------
   Semua penyedia di bawah gratis tanpa token; atribusi wajib tetap tampil.
   theme menentukan warna halo label agar tetap terbaca di atas peta dasar. */
export const BASEMAPS = {
  gelap: {
    label: "Gelap",
    hint: "CARTO Dark Matter: data tematik paling menonjol",
    url: "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png",
    attribution: "&copy; OpenStreetMap contributors &copy; CARTO",
    subdomains: "abcd",
    theme: "dark",
  },
  terang: {
    label: "Terang",
    hint: "CARTO Positron: latar netral untuk cetak",
    url: "https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png",
    attribution: "&copy; OpenStreetMap contributors &copy; CARTO",
    subdomains: "abcd",
    theme: "light",
  },
  jalan: {
    label: "Jalan",
    hint: "OpenStreetMap standar: jalan dan nama tempat",
    url: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
    attribution: "&copy; OpenStreetMap contributors",
    theme: "light",
  },
  topo: {
    label: "Topografi",
    hint: "OpenTopoMap: kontur dan relief",
    url: "https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png",
    attribution:
      "Data peta &copy; OpenStreetMap contributors, SRTM | Gaya &copy; OpenTopoMap (CC-BY-SA)",
    maxNativeZoom: 17,
    theme: "light",
  },
  satelit: {
    label: "Satelit",
    hint: "Esri World Imagery",
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    attribution: "Tiles &copy; Esri",
    theme: "dark",
  },
};
export const DEFAULT_BASEMAP = "gelap";

/* ---------- 4. Tombol toolbar di topbar ----------
   Menambah dialog baru: tambahkan entri di sini, lalu daftarkan di `dialogs` pada App.jsx. */
// Menu "Analitik" di header memakai daftar ini (key = nama dialog di App.jsx)
export const TOOLBAR_ACTIONS = [
  {
    key: "analysis",
    label: "Analisis pendidikan",
    hint: "Indeks prioritas, Moran's I, ketimpangan",
    className: "an-trigger",
  },
  {
    key: "education",
    label: "Dasbor pendidikan",
    hint: "Sekolah, guru, murid per kecamatan",
    className: "edu-trigger",
  },
  {
    key: "analytics",
    label: "Analitik sumur",
    hint: "Formasi dan kedalaman semua sumur",
    className: "an-trigger",
  },
  {
    key: "explorer",
    label: "Penjelajah data",
    hint: "Profil kolom dan grafik setiap dataset",
    className: "dx-trigger",
  },
];
