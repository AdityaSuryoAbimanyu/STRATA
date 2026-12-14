/* ==========================================================================
   Filter layer (satu sumber kebenaran untuk peta, tabel, grafik, hitungan).
   Spesifikasi per layer: { clauses: Clause[] }, semua klausa digabung dengan DAN.
     { op: "in",     field, values: string[] }   nilai kategori
     { op: "range",  field, min, max }            rentang angka (inklusif)
     { op: "text",   field?, q }                  teks mengandung (semua kolom bila field kosong)
     { op: "within", label, geometry }            objek berada di dalam wilayah
   ========================================================================== */
import { fieldLabel } from "./layerCatalog.js";
import { geometriesIntersect, pointInGeometry } from "./geo.js";
import { infoOf, repPoint } from "./featureRef.js";

const str = (v) => (v == null ? "" : String(v));

export function matchClause(feature, c) {
  const p = feature.properties ?? {};
  switch (c.op) {
    case "in":
      return c.values.length === 0 || c.values.includes(str(p[c.field]));
    case "range": {
      const v =
        typeof p[c.field] === "number"
          ? p[c.field]
          : Number.parseFloat(str(p[c.field]).replace(",", "."));
      if (!Number.isFinite(v)) return false;
      return (c.min == null || v >= c.min) && (c.max == null || v <= c.max);
    }
    case "text": {
      const q = str(c.q).trim().toLowerCase();
      if (!q) return true;
      if (c.field) return str(p[c.field]).toLowerCase().includes(q);
      return Object.values(p).some((v) => str(v).toLowerCase().includes(q));
    }
    case "within": {
      // Titik/poligon: titik representatif di dalam wilayah. Garis: beririsan dengan wilayah.
      if (!c.geometry) return true;
      const kind = infoOf(feature).kind;
      if (kind === "line")
        return geometriesIntersect(feature.geometry, c.geometry);
      const rp = repPoint(feature);
      return rp ? pointInGeometry(rp, c.geometry) : false;
    }
    default:
      return true;
  }
}

export const isActive = (spec) => Boolean(spec?.clauses?.length);

export function applyFilter(features, spec) {
  if (!isActive(spec)) return features;
  return features.filter((f) => spec.clauses.every((c) => matchClause(f, c)));
}

const nf = (n) => n.toLocaleString("id-ID", { maximumFractionDigits: 2 });
export function describeClause(c) {
  switch (c.op) {
    case "in":
      return `${fieldLabel(c.field)}: ${c.values.length > 3 ? `${c.values.slice(0, 3).join(", ")} +${c.values.length - 3}` : c.values.join(", ")}`;
    case "range":
      return `${fieldLabel(c.field)} ${c.min != null ? nf(c.min) : "…"} sampai ${c.max != null ? nf(c.max) : "…"}`;
    case "text":
      return `${c.field ? fieldLabel(c.field) : "Teks"} memuat "${c.q}"`;
    case "within":
      return `Di dalam ${c.label}`;
    default:
      return "";
  }
}
export const describeFilter = (spec) =>
  isActive(spec) ? spec.clauses.map(describeClause).join(" dan ") : "";

// Ganti/tambah klausa untuk satu kolom (atau satu jenis "within"/"text")
export function upsertClause(spec, clause) {
  const keyOf = (c) =>
    c.op === "within"
      ? "within"
      : c.op === "text" && !c.field
        ? "text"
        : c.field;
  const rest = (spec?.clauses ?? []).filter((c) => keyOf(c) !== keyOf(clause));
  return { clauses: [...rest, clause] };
}
export function removeClause(spec, index) {
  const clauses = (spec?.clauses ?? []).filter((_, i) => i !== index);
  return clauses.length ? { clauses } : null;
}

/* ---------- Profil kolom untuk UI filter ---------- */
export function fieldProfile(features, field) {
  const vals = features
    .map((f) => f.properties?.[field])
    .filter((v) => v != null && str(v).trim() !== "");
  const nums = vals
    .map((v) =>
      typeof v === "number" ? v : Number.parseFloat(str(v).replace(",", ".")),
    )
    .filter(Number.isFinite);
  const numeric =
    vals.length > 0 &&
    nums.length === vals.length &&
    vals.some((v) => typeof v === "number");
  if (numeric) {
    const sorted = [...nums].sort((a, b) => a - b);
    return {
      field,
      numeric: true,
      min: sorted[0],
      max: sorted[sorted.length - 1],
      count: vals.length,
    };
  }
  const counts = new Map();
  vals.forEach((v) => counts.set(str(v), (counts.get(str(v)) ?? 0) + 1));
  return {
    field,
    numeric: false,
    values: [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([value, count]) => ({ value, count })),
    count: vals.length,
  };
}
