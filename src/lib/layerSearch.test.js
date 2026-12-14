import test from "node:test";
import assert from "node:assert/strict";
import {
  normalize,
  scoreLayer,
  searchLayers,
  tokensOf,
} from "./layerSearch.js";

const layers = [
  { id: "a", label: "Pendidikan Namori", name: "Pendidikan_Namori.shp" },
  { id: "b", label: "Pulau JS Namori", name: "Pulau_JS_Namori.shp" },
  {
    id: "c",
    label: "Puskesmas dan Rumah Sakit Namori",
    name: "Puskesmas_dan_Rumah_Sakit_Namori.shp",
  },
  { id: "d", label: "Wilayah Studi Namori", name: "Wilayah_Studi_Namori.shp" },
  {
    id: "e",
    label: "Perkiraan Lokasi Keramba",
    name: "Perkiraan_Lokasi_Keramba.shp",
  },
  { id: "f", label: "Pulau", name: "Pulau.geojson" },
];
const ids = (list) => list.map((l) => l.id);

test("normalize menyeragamkan huruf, aksen, dan pemisah", () => {
  assert.equal(normalize("  Pulau_JS-Namori.shp "), "pulau js namori shp");
  assert.equal(normalize("Sékolah"), "sekolah");
  assert.deepEqual(tokensOf("  RUMAH   sakit "), ["rumah", "sakit"]);
});

test("kueri kosong tidak menghasilkan apa pun", () => {
  assert.deepEqual(searchLayers(layers, "   "), []);
});

test("semua kata harus cocok, urutan kata bebas", () => {
  assert.deepEqual(ids(searchLayers(layers, "sakit rumah")), ["c"]);
  assert.deepEqual(searchLayers(layers, "rumah sekolah"), []);
});

test("sama persis menang, lalu diawali kata kunci", () => {
  assert.deepEqual(ids(searchLayers(layers, "pulau")), ["f", "b"]);
  assert.deepEqual(ids(searchLayers(layers, "pulau_js")), ["b"]);
});

test("awal kata lebih relevan daripada potongan di tengah kata", () => {
  assert.equal(scoreLayer(layers[0], ["nam"]), 2);
  assert.equal(scoreLayer(layers[4], ["ram"]), 3);
});

test("cocok lewat nama berkas tetap ditemukan tetapi di urutan terakhir", () => {
  const extra = [
    ...layers,
    { id: "g", label: "Batas desa", name: "admin_namori.shp" },
  ];
  const result = ids(searchLayers(extra, "namori"));
  assert.equal(result.at(-1), "g");
  assert.equal(result.length, 5);
});
