// Jalankan: node --test src/lib/*.test.js
import test from "node:test";
import assert from "node:assert/strict";
import {
  buildQuicklook,
  boundsFromBbox,
  geometryPaths,
  layerBounds,
  makeProjector,
  median,
  padBounds,
  quicklookToMarkdown,
  summarizeInventory,
  unionBounds,
} from "./quicklook.js";
import { wellSegments } from "./wells.js";
import { escapeHtml, quicklookReport, richHtml } from "./report.js";

const wells = [
  {
    id: "A-1",
    name: "Alfa-1",
    status: "active",
    depth: 2000,
    spudDate: "2019-03-01",
    tops: [
      ["Talang Akar", 1200],
      ["Baturaja", 1700],
    ],
    log: [1, 2, 3],
  },
  {
    id: "B-1",
    name: "Beta-1",
    status: "dry",
    depth: 3000,
    spudDate: "2021-07-10",
    tops: [
      ["Talang Akar", 1500],
      ["Gumai", 2600],
    ],
    log: [],
  },
  {
    id: "C-1",
    name: "Gama-1",
    status: "active",
    depth: 1000,
    spudDate: "2021-01-01",
    tops: [],
    log: [1, 2],
  },
];
const blocks = [
  { properties: { id: "blk1", name: "Blok 1" } },
  { properties: { id: "blk2", name: "Blok Dummy", is_dummy: true } },
];
const sites = [
  {
    properties: {
      id: "s1",
      name: "Site 1",
      block_id: "blk1",
      well_ids: ["A-1", "B-1"],
    },
  },
  {
    properties: {
      id: "s2",
      name: "Site 2",
      block_id: "blk2",
      well_ids: ["C-1"],
    },
  },
];
const layers = [
  { id: "l1", label: "L1", geometry: "polygon", size: 2048, missing: [] },
  { id: "l2", label: "L2", geometry: "point", size: 1024, missing: ["prj"] },
];

test("wellSegments: naik monoton, TD menutup kolom", () => {
  const s = wellSegments(wells[0]);
  assert.deepEqual(
    s.map((x) => x.name),
    ["Talang Akar", "Baturaja", "TD"],
  );
  assert.equal(s.at(-1).to, 2000);
  assert.deepEqual(wellSegments({ depth: 500, tops: [] }), [
    { name: "TD", from: 0, to: 500 },
  ]);
});

test("median", () => {
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([1, 2, 3, 4]), 2.5);
  assert.equal(median([]), 0);
});

test("buildQuicklook: angka dan temuan sesuai data", () => {
  const q = buildQuicklook({
    wells,
    blocks,
    sites,
    layers,
    states: { l1: { status: "ready", data: {} } },
  });
  assert.equal(q.counts.wells, 3);
  assert.equal(q.counts.active, 2);
  assert.equal(q.counts.dummyBlocks, 1);
  assert.equal(q.counts.dummyWells, 1);
  assert.equal(q.depth.max, 3000);
  assert.equal(q.depth.deepest.id, "B-1");
  assert.deepEqual(q.years, { min: 2019, max: 2021 });
  assert.equal(q.topSite.name, "Site 1");
  assert.equal(q.gaps.noLog, 1);
  assert.equal(q.gaps.noTops, 1);
  assert.equal(q.inventory.loaded, 1);
  assert.equal(q.inventory.missingPrj, 1);
  const text = q.insights.map((i) => i.text).join("\n");
  assert.match(text, /2 dari 3 sumur berstatus produktif \(67%\)/);
  assert.match(text, /Sumur terdalam Beta-1/);
  assert.match(text, /Data contoh: 1 blok dan 1 site/);
  assert.match(text, /1 layer tanpa berkas \.prj/);
  assert.ok(q.insights.some((i) => i.tone === "warn"));
  assert.equal(q.kpis.length, 6);
});

test("buildQuicklook: data kosong tidak melempar galat", () => {
  const q = buildQuicklook({ wells: [], blocks: [], sites: [] });
  assert.equal(q.counts.wells, 0);
  assert.equal(q.depth, null);
  assert.deepEqual(q.formations, []);
  assert.ok(Array.isArray(q.insights));
});

test("summarizeInventory menghitung geometri dan CRS asumsi", () => {
  const inv = summarizeInventory(layers, {
    l2: { status: "ready", data: { assumedCrs: true } },
  });
  assert.equal(inv.byGeometry.polygon, 1);
  assert.equal(inv.byGeometry.point, 1);
  assert.equal(inv.sizeBytes, 3072);
  assert.equal(inv.assumedCrs, 1);
});

test("boundsFromBbox: derajat langsung, terproyeksi lewat fungsi, dan input rusak", () => {
  assert.deepEqual(boundsFromBbox([122, -11, 124, -9]), [
    [-11, 122],
    [-9, 124],
  ]);
  const forward = (x, y) => [x / 1e5 + 118, y / 1e6 - 18.8];
  const b = boundsFromBbox([500000, 8700000, 600000, 8800000], forward);
  assert.ok(b[0][0] < b[1][0] && b[0][1] < b[1][1]);
  assert.equal(boundsFromBbox([500000, 8700000, 600000, 8800000]), null);
  assert.equal(boundsFromBbox(null), null);
  assert.equal(boundsFromBbox([1, 2, NaN, 4]), null);
});

test("layerBounds memakai batas data bila sudah dimuat", () => {
  const layer = { bbox: [1, 1, 2, 2] };
  assert.deepEqual(
    layerBounds(layer, {
      status: "ready",
      data: {
        bounds: [
          [5, 5],
          [6, 6],
        ],
      },
    }),
    [
      [5, 5],
      [6, 6],
    ],
  );
  assert.deepEqual(layerBounds(layer, undefined), [
    [1, 1],
    [2, 2],
  ]);
});

test("unionBounds dan padBounds", () => {
  assert.deepEqual(
    unionBounds([
      [
        [0, 0],
        [1, 1],
      ],
      null,
      [
        [-1, 2],
        [3, 4],
      ],
    ]),
    [
      [-1, 0],
      [3, 4],
    ],
  );
  assert.equal(unionBounds([null]), null);
  const p = padBounds(
    [
      [0, 0],
      [10, 10],
    ],
    0.1,
  );
  assert.deepEqual(p, [
    [-1, -1],
    [11, 11],
  ]);
});

test("makeProjector memuat kotak ke dalam bingkai dan menjaga arah utara-atas", () => {
  const p = makeProjector(
    [
      [-11, 122],
      [-9, 124],
    ],
    200,
    120,
    6,
  );
  assert.ok(p.x(122) >= 6 - 1e-6 && p.x(124) <= 194 + 1e-6);
  assert.ok(p.y(-9) < p.y(-11)); // utara di atas
  assert.ok(p.y(-9) >= 6 - 1e-6 && p.y(-11) <= 114 + 1e-6);
});

test("geometryPaths: poligon, garis, titik, dan pembatasan jumlah", () => {
  const project = makeProjector(
    [
      [0, 0],
      [10, 10],
    ],
    100,
    100,
    0,
  );
  const poly = {
    geometry: {
      type: "Polygon",
      coordinates: [
        [
          [0, 0],
          [10, 0],
          [10, 10],
          [0, 0],
        ],
      ],
    },
  };
  const line = {
    geometry: {
      type: "LineString",
      coordinates: [
        [0, 0],
        [5, 5],
      ],
    },
  };
  const pt = { geometry: { type: "Point", coordinates: [5, 5] } };
  const out = geometryPaths([poly, line, pt], project);
  assert.match(out.d, /^M/);
  assert.ok(out.d.includes("Z"));
  assert.ok(!out.d.includes("5 5") || out.d.includes("Z")); // garis tidak ikut terisi sebagai poligon
  assert.match(out.lines, /^M/);
  assert.ok(!out.lines.includes("Z"));
  assert.equal(out.dots.length, 1);
  assert.equal(out.sampled, false);

  const many = Array.from({ length: 1000 }, () => pt);
  const capped = geometryPaths(many, project, { maxFeatures: 100 });
  assert.ok(capped.dots.length <= 100);
  assert.equal(capped.sampled, true);

  const big = {
    geometry: {
      type: "LineString",
      coordinates: Array.from({ length: 500 }, (_, i) => [i / 50, i / 50]),
    },
  };
  const simplified = geometryPaths([big], project, { maxVertices: 20 });
  assert.ok(simplified.lines.split("L").length <= 24);
  assert.deepEqual(geometryPaths([{ geometry: null }], project), {
    d: "",
    lines: "",
    dots: [],
    sampled: false,
  });
});

test("quicklookToMarkdown dan laporan HTML aman dari markup", () => {
  const q = buildQuicklook({ wells, blocks, sites, layers });
  const md = quicklookToMarkdown(q, { title: "Uji", date: "1 Jan 2026" });
  assert.match(md, /^# Uji/);
  assert.match(md, /## Temuan/);
  const evil = buildQuicklook({
    wells: [{ ...wells[0], name: "<img src=x onerror=alert(1)>" }],
    blocks: [],
    sites: [],
  });
  evil.insights.push({ tone: "info", text: "<script>alert(1)</script>" });
  const html = quicklookReport(evil, { title: "<b>T</b>" });
  assert.ok(!html.includes("<script>alert"));
  assert.ok(!html.includes("<img src=x"));
  assert.ok(html.includes("&lt;b&gt;T&lt;/b&gt;"));
  assert.equal(escapeHtml('a&b"c'), "a&amp;b&quot;c");
  assert.equal(richHtml("**x** <i>"), "<strong>x</strong> &lt;i&gt;");
});
