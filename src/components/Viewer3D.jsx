import { useState, useMemo, useRef, useEffect } from "react";
import * as THREE from "three";
import { Delaunay } from "d3-delaunay";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls, Html, Line } from "@react-three/drei";
import { FORMATION_COLORS, STATUS_COLORS } from "../data/constants.js";
import WellLogChart from "./WellLogChart.jsx";
import "./viewer3d.css";

/* ------------------------------------------------------------------ *
 *  Konstanta & utilitas
 * ------------------------------------------------------------------ */
const SCALE = 9000; // derajat lat/lng -> unit scene
const DEPTH_SCALE = 0.09; // meter -> unit scene (sebelum eksagerasi)
const OVERVIEW_EXAGGERATION = 6;
const SURFACE_MARGIN = 60;
const FALLBACK_COLOR = "#6f7f8c";
const ACCENT = "#e0a458";
const AXIS_COLOR = "#8fa39a";

const PRESETS = [
  ["iso", "Isometrik"],
  ["top", "Atas"],
  ["section", "Penampang"],
];

const colorOf = (name) => FORMATION_COLORS[name] ?? FALLBACK_COLOR;
const fmt = (n) => Math.round(n).toLocaleString("id-ID");
const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);

function wellXZ(well, center) {
  return {
    x: (well.lng - center.lng) * SCALE,
    z: (well.lat - center.lat) * SCALE,
  };
}

function sceneMetrics(wells, center, ys) {
  const pts = wells.map((w) => wellXZ(w, center));
  const minX = Math.min(...pts.map((p) => p.x));
  const maxX = Math.max(...pts.map((p) => p.x));
  const minZ = Math.min(...pts.map((p) => p.z));
  const maxZ = Math.max(...pts.map((p) => p.z));
  const width = maxX - minX + SURFACE_MARGIN * 2;
  const depth = maxZ - minZ + SURFACE_MARGIN * 2;
  const maxDepthM = Math.max(...wells.map((w) => w.depth));
  const extent = maxDepthM * ys;
  const span = Math.max(width, depth, extent, 160);
  return {
    width,
    depth,
    maxDepthM,
    extent,
    span,
    cx: (maxX + minX) / 2,
    cz: (maxZ + minZ) / 2,
    targetY: -extent / 2,
    markerRadius: Math.max(6, span * 0.006),
  };
}

function cameraPoses(m) {
  const d = m.span * 1.5;
  const target = new THREE.Vector3(m.cx, m.targetY, m.cz);
  return {
    iso: {
      position: new THREE.Vector3(m.cx + d, m.targetY + d * 0.72, m.cz + d),
      target,
    },
    top: {
      position: new THREE.Vector3(m.cx, m.targetY + d * 1.7, m.cz + d * 0.02),
      target,
    },
    section: {
      position: new THREE.Vector3(m.cx, m.targetY, m.cz + d * 1.25),
      target,
    },
  };
}

// Urutkan formasi menurut rata-rata kedalaman di seluruh sumur
function orderedFormations(wells) {
  const acc = new Map();
  wells.forEach((well) =>
    well.tops.forEach(([name, depth]) => {
      if (!Number.isFinite(depth)) return;
      const item = acc.get(name) ?? { sum: 0, count: 0 };
      item.sum += depth;
      item.count += 1;
      acc.set(name, item);
    }),
  );
  return [...acc.entries()]
    .sort((a, b) => a[1].sum / a[1].count - b[1].sum / b[1].count)
    .map(([name]) => name);
}

// Segmen kolom per sumur, mengikuti data sumur itu sendiri
function wellSegments(well) {
  const segments = [];
  let prev = 0;
  [...well.tops]
    .filter(([, depth]) => Number.isFinite(depth))
    .sort((a, b) => a[1] - b[1])
    .forEach(([name, depth]) => {
      const to = Math.min(well.depth, Math.max(prev, depth));
      if (to > prev) segments.push({ name, from: prev, to });
      prev = to;
    });
  if (well.depth > prev)
    segments.push({ name: "TD", from: prev, to: well.depth });
  return segments;
}

// Batas formasi per sumur: [0, ..., TD]. Selalu naik monoton dan <= TD.
function formationBoundaries(wells, formations) {
  return wells.map((well) => {
    const tops = Object.fromEntries(well.tops);
    const v = [
      0,
      ...formations.map((name) =>
        Number.isFinite(tops[name]) ? clamp(tops[name], 0, well.depth) : null,
      ),
      well.depth,
    ];
    const last = v.length - 1;
    for (let i = 1; i < last; i++) {
      if (v[i] !== null) continue;
      const prev = i - 1;
      let next = i + 1;
      while (next < last && v[next] === null) next++;
      // setelah batas terakhir yang diketahui, lapisan menipis (pinch-out)
      v[i] =
        next >= last
          ? v[prev]
          : v[prev] + ((v[next] - v[prev]) * (i - prev)) / (next - prev);
    }
    for (let i = 1; i <= last; i++) v[i] = clamp(v[i], v[i - 1], well.depth);
    return v;
  });
}

function formationStats(wells, formations) {
  const boundaries = formationBoundaries(wells, formations);
  return Object.fromEntries(
    [...formations, "TD"].map((name, i) => [
      name,
      boundaries.reduce((sum, v) => sum + (v[i + 1] - v[i]), 0) /
        boundaries.length,
    ]),
  );
}

/* ------------------------------------------------------------------ *
 *  Geometri volume
 * ------------------------------------------------------------------ */
function pointInPolygon(point, polygon) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i];
    const b = polygon[j];
    if (
      a.z > point.z !== b.z > point.z &&
      point.x < ((b.x - a.x) * (point.z - a.z)) / (b.z - a.z) + a.x
    )
      inside = !inside;
  }
  return inside;
}

function convexHull(points) {
  const pts = [...points].sort((a, b) => a.x - b.x || a.z - b.z);
  if (pts.length < 3) return pts;
  const cross = (o, a, b) =>
    (a.x - o.x) * (b.z - o.z) - (a.z - o.z) * (b.x - o.x);
  const half = (list) => {
    const out = [];
    for (const p of list) {
      while (
        out.length >= 2 &&
        cross(out[out.length - 2], out[out.length - 1], p) <= 1e-6
      )
        out.pop();
      out.push(p);
    }
    out.pop();
    return out;
  };
  return half(pts).concat(half([...pts].reverse()));
}

function polygonArea(poly) {
  let sum = 0;
  poly.forEach((p, i) => {
    const q = poly[(i + 1) % poly.length];
    sum += p.x * q.z - q.x * p.z;
  });
  return Math.abs(sum) / 2;
}

function farthestPair(points) {
  let best = [points[0], points[points.length - 1]];
  let max = -1;
  for (let i = 0; i < points.length; i++) {
    for (let j = i + 1; j < points.length; j++) {
      const d =
        (points[i].x - points[j].x) ** 2 + (points[i].z - points[j].z) ** 2;
      if (d > max) {
        max = d;
        best = [points[i], points[j]];
      }
    }
  }
  return best;
}

function stripHull(a, b) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const length = Math.hypot(dx, dz) || 1;
  const half = Math.max(18, Math.min(length * 0.2, 48));
  const ox = (-dz / length) * half;
  const oz = (dx / length) * half;
  return [
    { x: a.x + ox, z: a.z + oz },
    { x: b.x + ox, z: b.z + oz },
    { x: b.x - ox, z: b.z - oz },
    { x: a.x - ox, z: a.z - oz },
  ];
}

function inflate(hull, pad) {
  const cx = hull.reduce((s, p) => s + p.x, 0) / hull.length;
  const cz = hull.reduce((s, p) => s + p.z, 0) / hull.length;
  return hull.map((p) => {
    const d = Math.hypot(p.x - cx, p.z - cz) || 1;
    const k = 1 + pad / d;
    return { x: cx + (p.x - cx) * k, z: cz + (p.z - cz) * k };
  });
}

/**
 * Tapak permukaan sebuah kelompok sumur: titik sampel, cincin tepi berurutan,
 * triangulasi, dan bobot interpolasi (IDW). Dihitung sekali per kelompok lalu
 * dipakai ulang oleh semua lapisan.
 */
function buildFootprint(wells, center) {
  const wellPoints = wells.map((w) => wellXZ(w, center));
  const unique = [
    ...new Map(
      wellPoints.map((p) => [`${p.x.toFixed(3)}:${p.z.toFixed(3)}`, p]),
    ).values(),
  ];

  let hull;
  if (unique.length === 1) {
    const { x, z } = unique[0];
    const r = 22;
    hull = [
      { x: x - r, z: z - r },
      { x: x + r, z: z - r },
      { x: x + r, z: z + r },
      { x: x - r, z: z + r },
    ];
  } else {
    hull = convexHull(unique);
    const xs = unique.map((p) => p.x);
    const zs = unique.map((p) => p.z);
    const diag =
      Math.hypot(
        Math.max(...xs) - Math.min(...xs),
        Math.max(...zs) - Math.min(...zs),
      ) || 1;
    if (hull.length < 3 || polygonArea(hull) < diag * diag * 0.02) {
      hull = stripHull(...farthestPair(unique)); // sumur segaris -> tapak berbentuk strip
    } else {
      hull = inflate(hull, 10); // sumur tepi berada di dalam volume
    }
  }

  const hx = hull.map((p) => p.x);
  const hz = hull.map((p) => p.z);
  const minX = Math.min(...hx),
    maxX = Math.max(...hx);
  const minZ = Math.min(...hz),
    maxZ = Math.max(...hz);
  const step = Math.max(maxX - minX, maxZ - minZ) / 24;

  const points = [];
  const ring = [];
  const seen = new Set();
  const push = (p) => {
    const key = `${p.x.toFixed(3)}:${p.z.toFixed(3)}`;
    if (seen.has(key)) return -1;
    seen.add(key);
    points.push(p);
    return points.length - 1;
  };

  hull.forEach((a, i) => {
    const b = hull[(i + 1) % hull.length];
    const segs = Math.max(
      1,
      Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / step),
    );
    for (let s = 0; s < segs; s++) {
      const t = s / segs;
      const idx = push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });
      if (idx >= 0) ring.push(idx);
    }
  });
  unique.forEach(push);
  for (let x = minX + step / 2; x < maxX; x += step) {
    for (let z = minZ + step / 2; z < maxZ; z += step) {
      if (!pointInPolygon({ x, z }, hull)) continue;
      if (unique.some((w) => Math.hypot(w.x - x, w.z - z) < step * 0.3))
        continue;
      push({ x, z });
    }
  }
  if (points.length < 3 || ring.length < 3) return null;

  const n = points.length;
  const W = wellPoints.length;
  const weights = new Float32Array(n * W);
  points.forEach((p, i) => {
    let total = 0;
    let exact = -1;
    for (let k = 0; k < W; k++) {
      const d2 = (p.x - wellPoints[k].x) ** 2 + (p.z - wellPoints[k].z) ** 2;
      if (d2 < 1e-6) {
        exact = k;
        break;
      }
      weights[i * W + k] = 1 / d2;
      total += 1 / d2;
    }
    for (let k = 0; k < W; k++) {
      weights[i * W + k] =
        exact >= 0 ? (k === exact ? 1 : 0) : weights[i * W + k] / total;
    }
  });

  const tri = Delaunay.from(
    points,
    (p) => p.x,
    (p) => p.z,
  ).triangles;
  return { n, W, points, ring, tri: Uint32Array.from(tri), weights };
}

function depthField(fp, depths, ys) {
  const y = new Float32Array(fp.n);
  for (let i = 0; i < fp.n; i++) {
    let s = 0;
    for (let k = 0; k < fp.W; k++) s += fp.weights[i * fp.W + k] * depths[k];
    y[i] = -s * ys;
  }
  return y;
}

/**
 * Lapisan padat: permukaan atas, bawah, dan dinding samping memakai vertex
 * terpisah supaya tepinya tegas (tidak ter-smooth oleh normal bersama).
 */
function buildSlabGeometry(fp, topDepths, bottomDepths, ys) {
  let thickness = 0;
  for (let k = 0; k < fp.W; k++)
    thickness = Math.max(thickness, bottomDepths[k] - topDepths[k]);
  if (thickness < 0.5) return null;

  const { n, ring, points, tri } = fp;
  const R = ring.length;
  const topY = depthField(fp, topDepths, ys);
  const botY = depthField(fp, bottomDepths, ys);
  const pos = new Float32Array((2 * n + 2 * R) * 3);
  const put = (i, x, y, z) => {
    pos[i * 3] = x;
    pos[i * 3 + 1] = y;
    pos[i * 3 + 2] = z;
  };

  for (let i = 0; i < n; i++) {
    put(i, points[i].x, topY[i], points[i].z);
    put(n + i, points[i].x, botY[i], points[i].z);
  }
  ring.forEach((pi, k) => {
    put(2 * n + 2 * k, points[pi].x, topY[pi], points[pi].z);
    put(2 * n + 2 * k + 1, points[pi].x, botY[pi], points[pi].z);
  });

  const idx = [];
  for (let t = 0; t < tri.length; t += 3) {
    const a = tri[t],
      b = tri[t + 1],
      c = tri[t + 2];
    idx.push(a, b, c, n + a, n + c, n + b);
  }
  for (let k = 0; k < R; k++) {
    const a = 2 * n + 2 * k;
    const c = 2 * n + 2 * ((k + 1) % R);
    idx.push(a, a + 1, c, c, a + 1, c + 1);
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geom.setIndex(idx);
  geom.computeVertexNormals();
  return geom;
}

/* ------------------------------------------------------------------ *
 *  Komponen scene
 * ------------------------------------------------------------------ */
function CameraRig({ metrics, request }) {
  const camera = useThree((s) => s.camera);
  const controls = useRef(null);
  const goal = useRef(null);
  const poses = useRef(null);
  poses.current = useMemo(() => cameraPoses(metrics), [metrics]);

  useEffect(() => {
    if (request) goal.current = poses.current[request.name];
  }, [request]);

  useFrame(() => {
    const g = goal.current;
    const c = controls.current;
    if (!g || !c) return;
    camera.position.lerp(g.position, 0.14);
    c.target.lerp(g.target, 0.14);
    c.update();
    if (
      camera.position.distanceTo(g.position) < 0.3 &&
      c.target.distanceTo(g.target) < 0.3
    )
      goal.current = null;
  });

  return (
    <OrbitControls
      ref={controls}
      makeDefault
      target={[metrics.cx, metrics.targetY, metrics.cz]}
      minDistance={Math.max(40, metrics.span * 0.35)}
      maxDistance={metrics.span * 6}
      enableDamping
      dampingFactor={0.08}
    />
  );
}

function niceStep(maxDepth) {
  const raw = maxDepth / 6;
  return [25, 50, 100, 200, 250, 500, 1000, 2000].find((s) => s >= raw) ?? 5000;
}

// Pengganti grid: bingkai permukaan, penggaris kedalaman, dan penunjuk utara
function SceneChrome({ metrics: m, ys }) {
  const x0 = m.cx - m.width / 2;
  const x1 = m.cx + m.width / 2;
  const z0 = m.cz - m.depth / 2;
  const z1 = m.cz + m.depth / 2;
  const step = niceStep(m.maxDepthM);
  const ticks = [];
  for (let d = 0; d <= m.maxDepthM; d += step) ticks.push(d);
  const northLen = Math.min(m.depth * 0.25, 90);

  return (
    <group>
      <Line
        points={[
          [x0, 0, z0],
          [x1, 0, z0],
          [x1, 0, z1],
          [x0, 0, z1],
          [x0, 0, z0],
        ]}
        color={AXIS_COLOR}
        lineWidth={1}
        transparent
        opacity={0.35}
      />
      <Line
        points={[
          [x0, 0, z0],
          [x0, -m.maxDepthM * ys, z0],
        ]}
        color={AXIS_COLOR}
        lineWidth={1}
        transparent
        opacity={0.7}
      />
      {ticks.map((d) => (
        <group key={d}>
          <Line
            points={[
              [x0, -d * ys, z0],
              [x0 + 10, -d * ys, z0],
            ]}
            color={AXIS_COLOR}
            lineWidth={1}
          />
          <Html
            position={[x0, -d * ys, z0]}
            center
            pointerEvents="none"
            zIndexRange={[5, 0]}
          >
            <div className="v3d-axis-tag">{fmt(d)} m</div>
          </Html>
        </group>
      ))}
      <Line
        points={[
          [x1, 0, z0],
          [x1, 0, z0 + northLen],
        ]}
        color={ACCENT}
        lineWidth={2}
      />
      <Html
        position={[x1, 0, z0 + northLen]}
        center
        pointerEvents="none"
        zIndexRange={[5, 0]}
      >
        <div className="v3d-north-tag">U</div>
      </Html>
    </group>
  );
}

function WellMarker({ well, center, radius, selected, onSelect }) {
  const { x, z } = wellXZ(well, center);
  const [hover, setHover] = useState(false);
  const color = STATUS_COLORS[well.status];
  const lift = radius * 1.8;
  const r = selected ? radius * 1.35 : radius;

  useEffect(() => {
    document.body.style.cursor = hover ? "pointer" : "";
    return () => {
      document.body.style.cursor = "";
    };
  }, [hover]);

  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, lift / 2, 0]}>
        <cylinderGeometry args={[radius * 0.07, radius * 0.07, lift, 8]} />
        <meshBasicMaterial color="#e7ede9" transparent opacity={0.7} />
      </mesh>
      <mesh
        position={[0, lift, 0]}
        onClick={(e) => {
          e.stopPropagation();
          onSelect();
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHover(true);
        }}
        onPointerOut={() => setHover(false)}
      >
        <sphereGeometry args={[r, 24, 24]} />
        <meshStandardMaterial
          color={color}
          emissive={color}
          emissiveIntensity={hover || selected ? 0.45 : 0.12}
          roughness={0.4}
        />
      </mesh>
      {selected && (
        <mesh
          position={[0, 0.4, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          renderOrder={6}
        >
          <ringGeometry args={[radius * 1.7, radius * 2.1, 48]} />
          <meshBasicMaterial
            color={ACCENT}
            side={THREE.DoubleSide}
            depthTest={false}
            transparent
            opacity={0.95}
          />
        </mesh>
      )}
      {(hover || selected) && (
        <Html
          position={[0, lift + radius * 2.4, 0]}
          center
          pointerEvents="none"
          zIndexRange={[20, 0]}
        >
          {hover ? (
            <div className="v3d-tag">
              <strong>{well.id}</strong>
              <span>{well.name}</span>
              <span className="v3d-tag-row">
                <i style={{ background: color }} />
                {well.status === "active" ? "Produktif" : "Kering"}
                <b>{fmt(well.depth)} m</b>
              </span>
            </div>
          ) : (
            <div className="v3d-tag compact">
              <strong>{well.id}</strong>
            </div>
          )}
        </Html>
      )}
    </group>
  );
}

function VolumeWellTrace({ well, center, radius, ys }) {
  const { x, z } = wellXZ(well, center);
  const height = well.depth * ys;
  const position = [x, -height / 2, z];
  return (
    <group>
      <mesh position={position} renderOrder={3}>
        <cylinderGeometry args={[radius * 0.38, radius * 0.38, height, 8]} />
        <meshBasicMaterial color="#101917" depthTest={false} />
      </mesh>
      <mesh position={position} renderOrder={4}>
        <cylinderGeometry args={[radius * 0.2, radius * 0.2, height, 8]} />
        <meshBasicMaterial
          color={STATUS_COLORS[well.status]}
          depthTest={false}
        />
      </mesh>
    </group>
  );
}

function Slab({
  footprint,
  topDepths,
  bottomDepths,
  color,
  ys,
  opacity,
  wireframe,
  order,
}) {
  const geometry = useMemo(
    () => buildSlabGeometry(footprint, topDepths, bottomDepths, ys),
    [footprint, topDepths, bottomDepths, ys],
  );
  useEffect(() => () => geometry?.dispose(), [geometry]);
  if (!geometry) return null;
  const transparent = opacity < 1;
  return (
    <mesh geometry={geometry} renderOrder={order}>
      <meshStandardMaterial
        color={color}
        roughness={0.85}
        metalness={0.05}
        transparent={transparent}
        opacity={opacity}
        depthWrite={!transparent}
        wireframe={wireframe}
        side={THREE.DoubleSide}
      />
    </mesh>
  );
}

function VolumeGroup({
  group,
  wells,
  formations,
  center,
  ys,
  selectedFormation,
  opacity,
  wireframe,
}) {
  const data = useMemo(() => {
    const ids = new Set(wells.map((w) => w.id));
    const groupWells = group.wells.filter((w) => ids.has(w.id));
    if (groupWells.length === 0) return null;
    const footprint = buildFootprint(groupWells, center);
    if (!footprint) return null;
    const boundaries = formationBoundaries(groupWells, formations);
    const layers = [...formations, "TD"].map((name, i) => ({
      name,
      top: boundaries.map((v) => v[i]),
      bottom: boundaries.map((v) => v[i + 1]),
    }));
    return { footprint, layers };
  }, [group, wells, formations, center]);

  if (!data) return null;
  return (
    <group>
      {data.layers.map((layer, i) =>
        selectedFormation === "all" || selectedFormation === layer.name ? (
          <Slab
            key={`${group.id}-${layer.name}`}
            footprint={data.footprint}
            topDepths={layer.top}
            bottomDepths={layer.bottom}
            color={colorOf(layer.name)}
            ys={ys}
            opacity={opacity}
            wireframe={wireframe}
            order={i}
          />
        ) : null,
      )}
    </group>
  );
}

function VolumeScene({
  wells,
  groups,
  center,
  metrics,
  ys,
  formations,
  selectedFormation,
  selectedWellId,
  onSelectWell,
  opacity,
  wireframe,
  showTraces,
}) {
  // Semua sumur wajib punya volume, termasuk yang tidak masuk grup mana pun
  const volumeGroups = useMemo(() => {
    if (!groups.length) return [{ id: "site-volume", wells }];
    const covered = new Set(groups.flatMap((g) => g.wells.map((w) => w.id)));
    const leftover = wells.filter((w) => !covered.has(w.id));
    return leftover.length
      ? [...groups, { id: "ungrouped-volume", wells: leftover }]
      : groups;
  }, [groups, wells]);

  return (
    <group>
      <SceneChrome metrics={metrics} ys={ys} />
      {volumeGroups.map((group) => (
        <VolumeGroup
          key={group.id}
          group={group}
          wells={wells}
          formations={formations}
          center={center}
          ys={ys}
          selectedFormation={selectedFormation}
          opacity={opacity}
          wireframe={wireframe}
        />
      ))}
      {showTraces &&
        wells.map((w) => (
          <VolumeWellTrace
            key={`trace-${w.id}`}
            well={w}
            center={center}
            radius={metrics.markerRadius}
            ys={ys}
          />
        ))}
      {wells.map((w) => (
        <WellMarker
          key={w.id}
          well={w}
          center={center}
          radius={metrics.markerRadius}
          selected={w.id === selectedWellId}
          onSelect={() => onSelectWell(w.id)}
        />
      ))}
    </group>
  );
}

function WellBore({ well, center, ys, radius, selected, onSelect }) {
  const { x, z } = wellXZ(well, center);
  const segments = useMemo(() => wellSegments(well), [well]);
  return (
    <group>
      <group position={[x, 0, z]}>
        {segments.map((s) => {
          const h = (s.to - s.from) * ys;
          return (
            <mesh key={s.name} position={[0, -(s.from * ys) - h / 2, 0]}>
              <cylinderGeometry args={[radius * 0.42, radius * 0.42, h, 24]} />
              <meshStandardMaterial color={colorOf(s.name)} roughness={0.7} />
            </mesh>
          );
        })}
      </group>
      <WellMarker
        well={well}
        center={center}
        radius={radius}
        selected={selected}
        onSelect={onSelect}
      />
    </group>
  );
}

function WellboreScene({
  wells,
  center,
  metrics,
  ys,
  selectedWellId,
  onSelectWell,
}) {
  return (
    <group>
      <SceneChrome metrics={metrics} ys={ys} />
      {wells.map((w) => (
        <WellBore
          key={w.id}
          well={w}
          center={center}
          ys={ys}
          radius={metrics.markerRadius}
          selected={w.id === selectedWellId}
          onSelect={() => onSelectWell(w.id)}
        />
      ))}
    </group>
  );
}

/* ------------------------------------------------------------------ *
 *  Modal
 * ------------------------------------------------------------------ */
function Viewer3DInner({ wells, groups = [], scopeName, focusId, onClose }) {
  const [mode, setMode] = useState("volume");
  const [selectedFormation, setSelectedFormation] = useState("all");
  const [activeGroupId, setActiveGroupId] = useState("all");
  const [activeWellId, setActiveWellId] = useState(
    focusId ?? wells[0]?.id ?? null,
  );
  const [exaggeration, setExaggeration] = useState(
    groups.length > 1 ? OVERVIEW_EXAGGERATION : 1,
  );
  const [opacity, setOpacity] = useState(1);
  const [wireframe, setWireframe] = useState(false);
  const [showTraces, setShowTraces] = useState(true);
  const [legendOpen, setLegendOpen] = useState(
    () => !window.matchMedia?.("(max-width: 640px)").matches,
  );
  const [camRequest, setCamRequest] = useState(null);
  const [preset, setPreset] = useState("iso");
  const glRef = useRef(null);

  const isVolume = mode === "volume";
  const activeGroup = groups.find((g) => g.id === activeGroupId) ?? null;
  const viewWells = activeGroup?.wells ?? wells;
  const viewGroups = groups.length > 1 && activeGroup ? [activeGroup] : groups;
  const ys = DEPTH_SCALE * exaggeration;

  const center = useMemo(() => {
    const lats = viewWells.map((w) => w.lat);
    const lngs = viewWells.map((w) => w.lng);
    return {
      lat: (Math.max(...lats) + Math.min(...lats)) / 2,
      lng: (Math.max(...lngs) + Math.min(...lngs)) / 2,
    };
  }, [viewWells]);

  const metrics = useMemo(
    () => sceneMetrics(viewWells, center, ys),
    [viewWells, center, ys],
  );
  const formations = useMemo(() => orderedFormations(viewWells), [viewWells]);
  const stats = useMemo(
    () => formationStats(viewWells, formations),
    [viewWells, formations],
  );
  const focusWell = viewWells.find((w) => w.id === focusId);
  const activeWell =
    viewWells.find((w) => w.id === activeWellId) ?? viewWells[0];
  const segments = useMemo(() => wellSegments(activeWell), [activeWell]);

  // Kamera awal dibekukan per cakupan agar slider tidak menggeser tampilan
  const initialCamera = useMemo(
    () => ({
      position: cameraPoses(metrics).iso.position.toArray(),
      fov: 40,
      near: metrics.span * 0.01,
      far: metrics.span * 30,
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }),
    [activeGroupId],
  );

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const goTo = (name) => {
    setPreset(name);
    setCamRequest({ name, nonce: Date.now() });
  };

  const capture = () => {
    const gl = glRef.current;
    if (!gl) return;
    const link = document.createElement("a");
    link.href = gl.domElement.toDataURL("image/png");
    link.download = `${(activeGroup?.name ?? scopeName ?? "volume-3d").toString().toLowerCase().replace(/\W+/g, "-")}.png`;
    link.click();
  };

  const changeScope = (id) => {
    const next = groups.find((g) => g.id === id);
    setActiveGroupId(id);
    setActiveWellId(next?.wells[0]?.id ?? wells[0]?.id);
    setSelectedFormation("all");
    setExaggeration(
      id === "all" && groups.length > 1 ? OVERVIEW_EXAGGERATION : 1,
    );
    setPreset("iso");
  };

  const pickFormation = (name) =>
    setSelectedFormation((cur) => (cur === name ? "all" : name));

  return (
    <div
      className="modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Penampil 3D"
    >
      <div className="modal viewer3d-modal">
        <div className="modal-head">
          <div className="v3d-title">
            <h3>{isVolume ? "Volume 3D" : "Wellbore 3D"}</h3>
            <div className="v3d-chips">
              <span>{activeGroup?.name ?? scopeName}</span>
              <span>{viewWells.length} sumur</span>
              {isVolume ? (
                <span>
                  {selectedFormation === "all"
                    ? "Semua formasi"
                    : `Formasi ${selectedFormation}`}
                </span>
              ) : (
                focusWell && <span>Fokus {focusWell.name}</span>
              )}
              {exaggeration > 1 && <span>Kedalaman {exaggeration}×</span>}
              {isVolume && viewWells.length < 3 && (
                <span
                  className="v3d-badge"
                  title="Dengan kurang dari 3 sumur, volume dibentuk dari tapak lokal dan bersifat indikatif"
                >
                  Indikatif
                </span>
              )}
            </div>
          </div>
          <div className="viewer3d-actions">
            <div className="mode-toggle">
              <button
                className={isVolume ? "active" : ""}
                onClick={() => setMode("volume")}
              >
                Volume 3D
              </button>
              <button
                className={!isVolume ? "active" : ""}
                onClick={() => setMode("wellbore")}
              >
                Wellbore
              </button>
            </div>
            <button onClick={onClose}>Tutup</button>
          </div>
        </div>

        <div className="viewer3d-content">
          <div className="viewer3d-canvas">
            <div className={`v3d-legend${legendOpen ? "" : " collapsed"}`}>
              <button
                type="button"
                className="v3d-legend-head"
                aria-expanded={legendOpen}
                onClick={() => setLegendOpen((o) => !o)}
              >
                <span>Formasi</span>
                <span className="v3d-caret" aria-hidden="true" />
              </button>
              {legendOpen && (
                <>
                  <div className="v3d-legend-list">
                    <button
                      type="button"
                      className={`v3d-formation-choice${selectedFormation === "all" ? " active" : ""}`}
                      aria-pressed={selectedFormation === "all"}
                      disabled={!isVolume}
                      onClick={() => setSelectedFormation("all")}
                    >
                      <span className="sw all" />
                      <span className="name">Semua formasi</span>
                    </button>
                    {[...formations, "TD"].map((name) => (
                      <button
                        key={name}
                        type="button"
                        className={`v3d-formation-choice${selectedFormation === name ? " active" : ""}`}
                        aria-pressed={selectedFormation === name}
                        disabled={!isVolume}
                        onClick={() => pickFormation(name)}
                      >
                        <span
                          className="sw"
                          style={{ background: colorOf(name) }}
                        />
                        <span className="name">
                          {name === "TD" ? "TD (dasar)" : name}
                        </span>
                        <span className="val">{fmt(stats[name] ?? 0)} m</span>
                      </button>
                    ))}
                  </div>
                  <div className="v3d-legend-note">
                    Angka: rata-rata ketebalan
                  </div>
                  <div className="v3d-legend-divider" />
                  <div className="v3d-legend-row">
                    <span
                      className="sw dot"
                      style={{ background: STATUS_COLORS.active }}
                    />
                    Sumur produktif
                  </div>
                  <div className="v3d-legend-row">
                    <span
                      className="sw dot"
                      style={{ background: STATUS_COLORS.dry }}
                    />
                    Sumur kering
                  </div>
                </>
              )}
            </div>

            <div
              className="v3d-toolbar"
              role="toolbar"
              aria-label="Kontrol kamera"
            >
              <div className="v3d-seg">
                {PRESETS.map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    className={preset === key ? "active" : ""}
                    aria-pressed={preset === key}
                    onClick={() => goTo(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="v3d-tool"
                onClick={() => goTo("iso")}
                title="Kembalikan kamera ke sudut awal"
              >
                Atur ulang
              </button>
              <button
                type="button"
                className="v3d-tool"
                onClick={capture}
                title="Unduh tangkapan layar PNG"
              >
                Simpan gambar
              </button>
            </div>

            <div className="v3d-dock">
              <label className="v3d-field">
                <span>Eksagerasi vertikal</span>
                <input
                  type="range"
                  min="1"
                  max="12"
                  step="0.5"
                  value={exaggeration}
                  onChange={(e) => setExaggeration(Number(e.target.value))}
                />
                <output>{exaggeration}×</output>
              </label>
              <label className="v3d-field" data-disabled={!isVolume}>
                <span>Opasitas</span>
                <input
                  type="range"
                  min="35"
                  max="100"
                  step="5"
                  value={Math.round(opacity * 100)}
                  disabled={!isVolume}
                  onChange={(e) => setOpacity(Number(e.target.value) / 100)}
                />
                <output>{Math.round(opacity * 100)}%</output>
              </label>
              <div className="v3d-switches">
                <button
                  type="button"
                  className={`v3d-switch${wireframe ? " on" : ""}`}
                  aria-pressed={wireframe}
                  disabled={!isVolume}
                  onClick={() => setWireframe((v) => !v)}
                >
                  Kerangka
                </button>
                <button
                  type="button"
                  className={`v3d-switch${showTraces ? " on" : ""}`}
                  aria-pressed={showTraces}
                  disabled={!isVolume}
                  onClick={() => setShowTraces((v) => !v)}
                >
                  Jejak sumur
                </button>
              </div>
            </div>

            <div className="v3d-hint">
              Seret untuk memutar, scroll untuk zoom, klik kanan untuk menggeser
            </div>

            <Canvas
              key={activeGroupId}
              dpr={[1, 1.75]}
              gl={{
                antialias: true,
                alpha: false,
                preserveDrawingBuffer: true,
              }}
              camera={initialCamera}
              onCreated={({ gl }) => {
                glRef.current = gl;
              }}
            >
              <color attach="background" args={["#090f0d"]} />
              <hemisphereLight args={["#e8f2ed", "#18221f", 1.15]} />
              <ambientLight intensity={0.3} />
              <directionalLight position={[180, 320, 220]} intensity={1.25} />
              <directionalLight position={[-240, 100, -180]} intensity={0.45} />
              <CameraRig metrics={metrics} request={camRequest} />
              {isVolume ? (
                <VolumeScene
                  wells={viewWells}
                  groups={viewGroups}
                  center={center}
                  metrics={metrics}
                  ys={ys}
                  formations={formations}
                  selectedFormation={selectedFormation}
                  selectedWellId={activeWell.id}
                  onSelectWell={setActiveWellId}
                  opacity={opacity}
                  wireframe={wireframe}
                  showTraces={showTraces}
                />
              ) : (
                <WellboreScene
                  wells={viewWells}
                  center={center}
                  metrics={metrics}
                  ys={ys}
                  selectedWellId={activeWell.id}
                  onSelectWell={setActiveWellId}
                />
              )}
            </Canvas>
          </div>

          <aside className="v3d-side">
            {groups.length > 1 && (
              <div className="v3d-block">
                <label className="v3d-label" htmlFor="v3d-scope-select">
                  Cakupan
                </label>
                <select
                  id="v3d-scope-select"
                  value={activeGroupId}
                  onChange={(e) => changeScope(e.target.value)}
                >
                  <option value="all">Semua blok (overview)</option>
                  {groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}, {g.wells.length} sumur
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="v3d-block">
              <label className="v3d-label" htmlFor="v3d-well-select">
                Sumur
              </label>
              <select
                id="v3d-well-select"
                value={activeWell.id}
                onChange={(e) => setActiveWellId(e.target.value)}
              >
                {viewWells.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.id}, {w.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="v3d-well-heading">
              <div>
                <strong>{activeWell.name}</strong>
                <small>{activeWell.id}</small>
              </div>
              <span className={`status ${activeWell.status}`}>
                {activeWell.status === "active" ? "Produktif" : "Kering"}
              </span>
            </div>

            <div className="v3d-tiles">
              <div>
                <small>Kedalaman total</small>
                <strong>{fmt(activeWell.depth)} m</strong>
              </div>
              <div>
                <small>Tanggal bor</small>
                <strong>{activeWell.spudDate}</strong>
              </div>
              <div className="wide">
                <small>Koordinat</small>
                <strong>
                  {activeWell.lat.toFixed(5)}, {activeWell.lng.toFixed(5)}
                </strong>
              </div>
            </div>

            <div className="v3d-block">
              <div className="v3d-label">Kolom formasi</div>
              {segments.length > 0 ? (
                <>
                  <div className="v3d-column" aria-hidden="true">
                    {segments.map((s) => (
                      <span
                        key={s.name}
                        style={{
                          flexGrow: s.to - s.from,
                          background: colorOf(s.name),
                        }}
                        title={`${s.name}, ${fmt(s.to - s.from)} m`}
                      />
                    ))}
                  </div>
                  <table className="v3d-table">
                    <thead>
                      <tr>
                        <th>Formasi</th>
                        <th>Kedalaman</th>
                        <th>Tebal</th>
                      </tr>
                    </thead>
                    <tbody>
                      {segments.map((s) => (
                        <tr
                          key={s.name}
                          className={
                            selectedFormation === s.name ? "active" : ""
                          }
                          onClick={() => isVolume && pickFormation(s.name)}
                        >
                          <td>
                            <span
                              className="sw"
                              style={{ background: colorOf(s.name) }}
                            />
                            {s.name}
                          </td>
                          <td>{fmt(s.to)} m</td>
                          <td>{fmt(s.to - s.from)} m</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </>
              ) : (
                <div className="v3d-empty">
                  Sumur ini belum memiliki data formasi.
                </div>
              )}
            </div>

            <div className="v3d-block">
              <div className="v3d-label">Gamma Ray</div>
              <div className="v3d-chart">
                <WellLogChart data={activeWell.log} width={236} height={72} />
              </div>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}

export default function Viewer3D(props) {
  if (!props.wells?.length) return null;
  return <Viewer3DInner {...props} />;
}
