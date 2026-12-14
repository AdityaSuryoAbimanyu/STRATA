import test from "node:test";
import assert from "node:assert/strict";
import {
  applyFilter,
  describeFilter,
  fieldProfile,
  upsertClause,
} from "../src/lib/filters.js";
import {
  layerInsights,
  layerStats,
  categoryBreakdown,
} from "../src/lib/insights.js";
import {
  bufferQuery,
  countByRegion,
  nearestQuery,
  regionProfile,
  toCsv,
} from "../src/lib/analysis.js";
import {
  categoryOf,
  crsLabel,
  featureTitle,
  fieldLabel,
  keyAttributes,
} from "../src/lib/layerCatalog.js";
import { haversine } from "../src/lib/geo.js";

const P = (props, x, y) => ({
  type: "Feature",
  properties: props,
  geometry: { type: "Point", coordinates: [x, y] },
});
const sq = (x0, y0, x1, y1) => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
  [x0, y0],
];
const POLY = (props, ring) => ({
  type: "Feature",
  properties: props,
  geometry: { type: "Polygon", coordinates: [ring] },
});

const ports = [
  P({ NAMOBJ: "A", JENIS: "Penyeberangan" }, 123.0, -10.7),
  P({ NAMOBJ: "B", JENIS: "Penyeberangan" }, 123.05, -10.7),
  P({ NAMOBJ: "C", JENIS: "Perikanan" }, 123.3, -10.6),
  P({ NAMOBJ: "D", JENIS: "Penyeberangan" }, 123.6, -10.2),
];
const portLayer = {
  id: "pelabuhan-namori",
  label: "Pelabuhan",
  geometry: "point",
  color: "#fff",
};
const kecLayer = {
  id: "kecamatan-js-namori",
  label: "Kecamatan",
  geometry: "polygon",
  color: "#aaa",
};
const kec = [
  POLY({ WADMKC: "Barat" }, sq(122.9, -10.8, 123.1, -10.6)),
  POLY({ WADMKC: "Timur" }, sq(123.1, -10.8, 123.4, -10.5)),
];

test("katalog: kategori, label kolom, judul, CRS", () => {
  assert.equal(categoryOf(portLayer), "infrastructure");
  assert.equal(categoryOf({ id: "bahasa-namori" }), "language");
  assert.equal(categoryOf({ id: "jangkauan-nelayan-kecil-4-nmi" }), "fishing");
  assert.equal(categoryOf({ id: "kecamatan-data-sosial-asessment" }), "social");
  assert.equal(categoryOf({ id: "desa-js-namori" }), "admin");
  assert.equal(fieldLabel("WADMKC"), "Kecamatan");
  assert.equal(fieldLabel("JML_RUMAH"), "Jumlah rumah");
  assert.equal(
    featureTitle({ WADMKC: "Lobalain", WADMKK: "Rote Ndao" }),
    "Lobalain",
  );
  assert.equal(
    featureTitle({ BAHASA: "Dhao", WADMKC: "Ndao Nuse" }, "language"),
    "Dhao",
  );
  assert.equal(
    crsLabel({ wkt: 'PROJCS["WGS_1984_UTM_Zone_51S",GEOGCS[...]]' }),
    "WGS 84 / UTM zona 51S",
  );
  assert.equal(
    crsLabel({ wkt: 'GEOGCS["GCS_WGS_1984",DATUM[]]' }),
    "WGS 84 (geografis)",
  );
  const keys = keyAttributes(
    { OBJECTID: 3, NAMOBJ: "x", JENIS: "y", KODE: "RTI", Shape_Leng: 2 },
    "infrastructure",
  ).map((k) => k.key);
  assert.deepEqual(keys, ["KODE"]);
});

test("filter: in, range, within; deskripsi", () => {
  let spec = upsertClause(null, {
    op: "in",
    field: "JENIS",
    values: ["Penyeberangan"],
  });
  assert.equal(applyFilter(ports, spec).length, 3);
  spec = upsertClause(spec, {
    op: "within",
    label: "Kecamatan Timur",
    geometry: kec[1].geometry,
  });
  assert.deepEqual(
    applyFilter(ports, spec).map((f) => f.properties.NAMOBJ),
    [],
  );
  spec = upsertClause(spec, {
    op: "in",
    field: "JENIS",
    values: ["Perikanan"],
  });
  assert.deepEqual(
    applyFilter(ports, spec).map((f) => f.properties.NAMOBJ),
    ["C"],
  );
  assert.match(describeFilter(spec), /Di dalam Kecamatan Timur/);
  const prof = fieldProfile(ports, "JENIS");
  assert.equal(prof.values[0].value, "Penyeberangan");
  const rows = [P({ V: 1 }, 0, 0), P({ V: 5 }, 0, 0), P({ V: 9 }, 0, 0)];
  assert.equal(
    applyFilter(rows, {
      clauses: [{ op: "range", field: "V", min: 2, max: 9 }],
    }).length,
    2,
  );
});

test("wawasan: kategori dominan dihitung dari data", () => {
  const st = layerStats(portLayer, ports);
  assert.equal(st.catField, "JENIS");
  const ins = layerInsights(portLayer, ports, st);
  const dom = ins.find((i) => i.id === "dominant");
  assert.ok(dom, "ada wawasan dominan");
  assert.match(dom.text, /3 dari 4 objek \(75%\)/);
  assert.equal(categoryBreakdown(ports, "JENIS").rows[0].count, 3);
});

test("buffer 10 km dari titik", () => {
  const r = bufferQuery({
    origin: {
      geometry: { type: "Point", coordinates: [123.0, -10.7] },
      label: "x",
    },
    radius: 10000,
    targets: [{ layer: portLayer, features: ports }],
  });
  const names = r.groups[0].items.map((i) => i.title);
  assert.deepEqual(names, ["A", "B"]);
  assert.ok(
    Math.abs(
      r.groups[0].items[1].distance - haversine([123, -10.7], [123.05, -10.7]),
    ) < 1,
  );
  assert.ok(Math.abs(r.zoneArea - Math.PI * 1e8) / (Math.PI * 1e8) < 0.005);
});

test("terdekat: urutan dan jarak benar", () => {
  const r = nearestQuery({
    origin: { geometry: { type: "Point", coordinates: [123.29, -10.61] } },
    layer: portLayer,
    features: ports,
    k: 2,
  });
  assert.deepEqual(
    r.items.map((i) => i.title),
    ["C", "B"],
  );
  const fromPoly = nearestQuery({
    origin: { geometry: kec[0].geometry, feature: kec[0] },
    layer: portLayer,
    features: ports,
    k: 1,
  });
  assert.equal(fromPoly.items[0].distance, 0); // A berada di dalam kecamatan Barat
});

test("hitung per wilayah dan profil wilayah", () => {
  const r = countByRegion({
    regionLayer: kecLayer,
    regions: kec,
    targetLayer: portLayer,
    targets: ports,
  });
  const byName = Object.fromEntries(r.rows.map((x) => [x.title, x.count]));
  assert.deepEqual(byName, { Barat: 2, Timur: 1 });
  assert.equal(r.outside, 1);
  const prof = regionProfile({
    region: kec[1],
    regionLayer: kecLayer,
    others: [{ layer: portLayer, features: ports }],
  });
  assert.equal(prof.groups[0].count, 1);
  assert.ok(prof.area > 0);
  assert.equal(
    toCsv([{ a: 'x,"y"' }], [{ label: "A", get: (r) => r.a }]),
    'A\n"x,""y"""',
  );
});

import { buildHash, parseHash } from "../src/lib/urlState.js";
test("tautan berbagi: hash bolak-balik dan input jahat ditolak", () => {
  const h = buildHash({
    view: { center: [-10.7, 123.1], zoom: 11 },
    basemap: "terang",
    layers: ["pelabuhan-namori", "kecamatan-js-namori"],
    core: { block: true, wells: false, landuse: true },
    selection: { layerId: "pelabuhan-namori", index: 3 },
  });
  const p = parseHash(h);
  assert.deepEqual(p.view, { center: [-10.7, 123.1], zoom: 11 });
  assert.equal(p.basemap, "terang");
  assert.deepEqual(p.layers, ["pelabuhan-namori", "kecamatan-js-namori"]);
  assert.deepEqual(p.core, { block: true, wells: false, landuse: true });
  assert.deepEqual(p.selection, { layerId: "pelabuhan-namori", index: 3 });
  const bad = parseHash("#@999,0,9z&b=<script>&l=ok,<img onerror=x>&sel=a:b");
  assert.equal(bad.view, undefined);
  assert.equal(bad.basemap, undefined);
  assert.deepEqual(bad.layers, ["ok"]);
  assert.equal(bad.selection, undefined);
});

import { isRecordedZero } from "../src/lib/insights.js";
test("nol tercatat vs sel kosong; asal poligon sangat besar tidak memicu RangeError", () => {
  assert.deepEqual(
    [0, "0", "0,0", null, "", undefined, "x", 3].map(isRecordedZero),
    [true, true, true, false, false, false, false, false],
  );
  const ring = Array.from({ length: 200001 }, (_, i) => [
    123 + Math.cos(i / 31831) * 0.1,
    -10.7 + Math.sin(i / 31831) * 0.1,
  ]);
  ring.push(ring[0]);
  const origin = { geometry: { type: "Polygon", coordinates: [ring] } };
  assert.doesNotThrow(() =>
    bufferQuery({
      origin,
      radius: 1000,
      targets: [{ layer: portLayer, features: ports }],
    }),
  );
});
