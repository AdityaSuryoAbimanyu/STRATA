// Jalankan: node --test tests/   (tanpa dependensi tambahan)
import test from "node:test";
import assert from "node:assert/strict";
import {
  areaOf,
  circleRing,
  cleanGeometry,
  destination,
  distanceToGeometry,
  geometriesIntersect,
  haversine,
  lengthInside,
  overlapArea,
  pointInGeometry,
  representativePoint,
  ringArea,
  formatArea,
  formatDistance,
  toDMS,
} from "../src/lib/geo.js";

const near = (a, b, rel, msg) =>
  assert.ok(Math.abs(a - b) <= Math.abs(b) * rel, `${msg}: ${a} vs ${b}`);
const sq = (x0, y0, x1, y1) => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
  [x0, y0],
];

test("haversine: 1 derajat lintang = 111,195 km", () => {
  near(haversine([123, -10], [123, -11]), 111195.08, 1e-6, "1° lintang");
  assert.equal(haversine([123, -10], [123, -10]), 0);
});

test("luas geodesik: kotak 1°x1° di ekuator ~ 12.364 km²", () => {
  near(
    areaOf({ type: "Polygon", coordinates: [sq(0, 0, 1, 1)] }),
    1.2364e10,
    2e-3,
    "kotak",
  );
});

test("luas: lubang dikurangkan, MultiPolygon dijumlahkan", () => {
  const outer = sq(123, -11, 123.2, -10.8),
    hole = sq(123.05, -10.95, 123.1, -10.9);
  const a = areaOf({ type: "Polygon", coordinates: [outer] });
  const h = ringArea(hole);
  near(
    areaOf({ type: "Polygon", coordinates: [outer, hole] }),
    a - h,
    1e-9,
    "lubang",
  );
  near(
    areaOf({
      type: "MultiPolygon",
      coordinates: [[outer], [sq(124, -11, 124.2, -10.8)]],
    }),
    a + areaOf({ type: "Polygon", coordinates: [sq(124, -11, 124.2, -10.8)] }),
    1e-9,
    "multi",
  );
});

test("lingkaran buffer 5 km: luas ~ pi r^2", () => {
  near(
    ringArea(circleRing([123.1, -10.7], 5000, 180)),
    Math.PI * 5000 ** 2,
    2e-3,
    "luas lingkaran",
  );
  near(
    haversine([123.1, -10.7], destination([123.1, -10.7], 77, 12345)),
    12345,
    1e-6,
    "destination",
  );
});

test("point in polygon menghormati lubang dan MultiPolygon", () => {
  const g = {
    type: "Polygon",
    coordinates: [sq(0, 0, 10, 10), sq(4, 4, 6, 6)],
  };
  assert.equal(pointInGeometry([1, 1], g), true);
  assert.equal(pointInGeometry([5, 5], g), false);
  assert.equal(pointInGeometry([11, 5], g), false);
  assert.equal(
    pointInGeometry([21, 1], {
      type: "MultiPolygon",
      coordinates: [[sq(0, 0, 1, 1)], [sq(20, 0, 22, 2)]],
    }),
    true,
  );
});

test("titik representatif poligon berbentuk U berada di dalam", () => {
  const u = [
    [0, 0],
    [10, 0],
    [10, 10],
    [8, 10],
    [8, 2],
    [2, 2],
    [2, 10],
    [0, 10],
    [0, 0],
  ];
  const g = { type: "Polygon", coordinates: [u] };
  const p = representativePoint(g);
  assert.ok(pointInGeometry(p, g), `di luar: ${p}`);
});

test("jarak titik ke garis dan ke poligon", () => {
  const line = {
    type: "LineString",
    coordinates: [
      [123, -10],
      [123.2, -10],
    ],
  };
  const r = distanceToGeometry([123.1, -10.1], line);
  near(r.meters, 11119.5, 3e-3, "tegak lurus 0,1°");
  const poly = { type: "Polygon", coordinates: [sq(123, -11, 123.2, -10.8)] };
  assert.equal(distanceToGeometry([123.1, -10.9], poly).meters, 0);
  near(
    distanceToGeometry([123.3, -10.9], poly).meters,
    haversine([123.3, -10.9], [123.2, -10.9]),
    5e-3,
    "ke tepi",
  );
});

test("irisan geometri dan panjang garis di dalam poligon", () => {
  const poly = { type: "Polygon", coordinates: [sq(0, 0, 1, 1)] };
  const line = {
    type: "LineString",
    coordinates: [
      [-1, 0.5],
      [2, 0.5],
    ],
  };
  assert.equal(geometriesIntersect(line, poly), true);
  assert.equal(
    geometriesIntersect(
      {
        type: "LineString",
        coordinates: [
          [2, 2],
          [3, 3],
        ],
      },
      poly,
    ),
    false,
  );
  near(
    lengthInside(line, poly, 50),
    haversine([0, 0.5], [1, 0.5]),
    1e-3,
    "panjang di dalam",
  );
});

test("tumpang-tindih poligon (perkiraan grid) mendekati luas sebenarnya", () => {
  const a = { type: "Polygon", coordinates: [sq(123, -11, 123.2, -10.8)] };
  const b = { type: "Polygon", coordinates: [sq(123.1, -10.9, 123.3, -10.7)] };
  const truth = areaOf({
    type: "Polygon",
    coordinates: [sq(123.1, -10.9, 123.2, -10.8)],
  });
  near(overlapArea(a, b).m2, truth, 0.02, "overlap");
});

test("cleanGeometry membuang koordinat rusak", () => {
  assert.equal(cleanGeometry({ type: "Point", coordinates: [NaN, 1] }), null);
  const g = cleanGeometry({
    type: "LineString",
    coordinates: [
      [1, 1],
      [null, 2],
      [2, 2],
    ],
  });
  assert.equal(g.coordinates.length, 2);
  assert.equal(
    cleanGeometry({
      type: "Polygon",
      coordinates: [
        [
          [0, 0],
          [1, 1],
        ],
      ],
    }),
    null,
  );
});

test("format satuan", () => {
  assert.equal(formatDistance(850), "850 m");
  assert.equal(formatDistance(12345), "12,3 km");
  assert.equal(formatArea(25000), "2,5 ha");
  assert.match(formatArea(5.2e7), /km²$/);
  assert.equal(toDMS(-10.5, "LU", "LS"), "10°30′00.0″ LS");
});
