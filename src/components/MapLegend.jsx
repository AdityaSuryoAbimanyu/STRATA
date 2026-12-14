import { Fragment, useState } from "react";
import { LANDUSE_CLASSES, STATUS_COLORS } from "../data/constants.js";
import LegendSymbol from "./LegendSymbol.jsx";
import { colorOnTheme, fieldLabel } from "../lib/layerCatalog.js";
import { BASEMAPS, DEFAULT_BASEMAP } from "../config/appConfig.js";
import { isEducationLayer } from "../lib/educationCharts.js";
import { describeFilter } from "../lib/filters.js";
import { useStrata } from "../state/StrataContext.jsx";
import "./legend.css";

const ACCENT = "#e0a458";
const SITE = "#4c9c83";
const fmt = (n) => n.toLocaleString("id-ID");

function Row({ type, color, dashed, label, value, dim, sub }) {
  return (
    <li className={`${dim ? "dim" : ""}${sub ? " lg-class" : ""}`}>
      <LegendSymbol type={type} color={color} dashed={dashed} />
      <span className="lg-label" title={label}>
        {label}
      </span>
      {value != null && <span className="lg-val">{value}</span>}
    </li>
  );
}

function Section({ title, note, children }) {
  const [open, setOpen] = useState(true);
  return (
    <section className={`lg-sec${open ? "" : " folded"}`}>
      <button
        type="button"
        className="lg-sec-h"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <span>{title}</span>
        {note && <small>{note}</small>}
        <i />
      </button>
      {open && <ul>{children}</ul>}
    </section>
  );
}

// Legenda otomatis: hanya data aktif; layer yang diwarnai per atribut menampilkan kelasnya
// Simbol hasil analisis yang sedang digambar di peta
function analysisLegend(a) {
  if (!a) return null;
  if (a.type === "count" && a.legend)
    return {
      title: `${a.targetLayer.label} per wilayah`,
      rows: a.legend.map((l) => ({
        type: "polygon",
        color: l.color === "transparent" ? "#0b1210" : l.color,
        label: l.label,
      })),
    };
  if (a.type === "buffer")
    return {
      title: "Hasil buffer",
      rows: [
        {
          type: "polygon",
          color: "#e0a458",
          dashed: true,
          label: `Zona ${(a.radius / 1000).toLocaleString("id-ID")} km`,
        },
        { type: "point", color: "#f3f6f4", label: "Asal" },
        ...a.groups
          .filter((g) => g.items.length)
          .map((g) => ({
            type: g.layer.geometry,
            color: g.layer.color,
            label: `${g.layer.label} di dalam zona`,
            value: g.items.length,
          })),
      ],
    };
  if (a.type === "nearest")
    return {
      title: "Objek terdekat",
      rows: [
        { type: "point", color: "#f3f6f4", label: "Asal" },
        { type: "line", color: "#f3f6f4", dashed: true, label: "Garis jarak" },
        {
          type: a.layer.geometry,
          color: a.layer.color,
          label: a.layer.label,
          value: a.items.length,
        },
      ],
    };
  if (a.type === "overlap")
    return {
      title: "Tumpang-tindih",
      rows: [
        {
          type: a.layerA.geometry,
          color: a.layerA.color,
          label: a.layerA.label,
        },
        {
          type: a.layerB.geometry,
          color: a.layerB.color,
          label: a.layerB.label,
        },
      ],
    };
  return null;
}

export default function MapLegend({ layers, wells, blocks, spatial }) {
  const ctx = useStrata();
  const extra = analysisLegend(ctx?.analysis);
  const theme = (BASEMAPS[ctx?.basemap] ?? BASEMAPS[DEFAULT_BASEMAP])?.theme;
  const [open, setOpen] = useState(
    () => !window.matchMedia?.("(max-width: 700px)").matches,
  );
  const dummy = blocks.filter((b) => b.properties.is_dummy).length;
  const active = wells.filter((w) => w.status === "active").length;
  const shown = (spatial?.layers ?? []).filter((l) => spatial.visible[l.id]);
  const sections = [
    layers.block,
    layers.wells,
    layers.landuse,
    shown.length > 0,
    Boolean(extra),
  ].filter(Boolean).length;

  if (!sections) return null;
  return (
    <aside
      className={`lg${open ? "" : " collapsed"}`}
      aria-label="Legenda peta"
    >
      {/* Slot legenda pendidikan: selalu terlihat, diisi lewat portal oleh EducationOnMap */}
      <div id="lg-edu-slot" className="lg-slot" />
      <button
        type="button"
        className="lg-head"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <span>Legenda</span>
        <span className="lg-caret" aria-hidden="true" />
      </button>
      {open && (
        <div className="lg-body">
          {layers.block && (
            <Section title="Blok kerja" note="klik untuk masuk">
              <Row
                type="polygon"
                color={ACCENT}
                label="Blok kerja"
                value={blocks.length - dummy}
              />
              {dummy > 0 && (
                <Row
                  type="polygon"
                  color="#5a8fb5"
                  dashed
                  label="Blok dummy"
                  value={dummy}
                />
              )}
              <Row type="polygon" color={SITE} label="Wilayah site" />
            </Section>
          )}
          {layers.wells && (
            <Section title="Sumur" note="tampil di level site">
              <Row
                type="point"
                color={STATUS_COLORS.active}
                label="Produktif"
                value={active}
              />
              <Row
                type="point"
                color={STATUS_COLORS.dry}
                label="Kering"
                value={wells.length - active}
              />
            </Section>
          )}
          {layers.landuse && (
            <Section title="Penggunaan lahan">
              {Object.entries(LANDUSE_CLASSES).map(([v, c]) => (
                <Row key={v} type="polygon" color={c.color} label={c.name} />
              ))}
            </Section>
          )}
          {shown.length > 0 && (
            <Section title="Data spasial" note={`${shown.length} layer`}>
              {shown.map((l) => {
                const st = spatial.states[l.id];
                const ready = st?.status === "ready";
                const filtered = ready && spatial.filters?.isActive(l.id);
                const value = ready
                  ? filtered
                    ? `${fmt(spatial.filters.countOf(l.id))}/${fmt(st.data.count)}`
                    : fmt(st.data.count)
                  : st?.status === "error"
                    ? "gagal"
                    : "…";
                const cls = isEducationLayer(l)
                  ? null
                  : spatial.styling?.classOf(l.id); // legenda pendidikan ada di dock sendiri
                return (
                  <Fragment key={l.id}>
                    <Row
                      type={l.geometry}
                      color={cls ? "#e7ede9" : colorOnTheme(l, theme)}
                      label={l.label}
                      value={value}
                      dim={!ready}
                    />
                    {filtered && (
                      <li className="lg-field lg-filter">
                        Filter: {describeFilter(spatial.filters.specOf(l.id))}
                      </li>
                    )}
                    {cls && (
                      <>
                        <li className="lg-field">
                          Warna: {fieldLabel(cls.field)}
                          {cls.numeric ? " (kuantil)" : ""}
                        </li>
                        {cls.classes.map((c) => (
                          <Row
                            key={c.label}
                            sub
                            type={l.geometry}
                            color={c.color}
                            label={c.label}
                            value={c.count != null ? fmt(c.count) : null}
                          />
                        ))}
                      </>
                    )}
                  </Fragment>
                );
              })}
            </Section>
          )}
          {extra && (
            <Section title={extra.title} note="analisis">
              {extra.rows.map((r) => (
                <Row
                  key={r.label}
                  type={r.type}
                  color={r.color}
                  dashed={r.dashed}
                  label={r.label}
                  value={r.value != null ? fmt(r.value) : null}
                />
              ))}
            </Section>
          )}
        </div>
      )}
    </aside>
  );
}
