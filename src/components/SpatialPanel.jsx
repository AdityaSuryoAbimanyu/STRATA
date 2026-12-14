/* ==========================================================================
   Manajer layer: layer dikelompokkan per tema (bukan per tipe geometri).
   Setiap layer: visibilitas, status muat/galat, jumlah objek (setelah filter),
   opasitas, pewarnaan per atribut, filter atribut/wilayah, grafik kategori
   yang bisa diklik (grafik = filter), wawasan, metadata & CRS.
   Props tetap { spatial } (+ core opsional untuk layer inti dari Sidebar).
   ========================================================================== */
import { useMemo, useState } from "react";
import { GEOMETRY_LABEL, formatBytes } from "../lib/spatialData.js";
import {
  CATEGORIES,
  categoryOf,
  crsLabel,
  featureTitle,
  fieldLabel,
  isHiddenField,
  metaOf,
} from "../lib/layerCatalog.js";
import {
  bestCategoryField,
  categoryBreakdown,
  layerInsights,
  layerStats,
} from "../lib/insights.js";
import {
  describeClause,
  fieldProfile,
  matchClause,
  removeClause,
  upsertClause,
} from "../lib/filters.js";
import { getFeature } from "../lib/featureRef.js";
import { useStrata } from "../state/StrataContext.jsx";
import { Icon, ICONS, InsightList, MiniBars } from "./MiniCharts.jsx";
import LegendSymbol from "./LegendSymbol.jsx";
import "./spatial.css";
import "./layerManager.css";

const fmtInt = (n) => n.toLocaleString("id-ID");

/* ---------- Layer inti (data sumur/blok dan raster lahan) ---------- */
export const CORE_LAYERS = [
  {
    key: "block",
    category: "oilgas",
    label: "Blok kerja dan site",
    hint: "Klik blok untuk masuk ke site",
    color: "#e0a458",
    type: "polygon",
    legend: [
      { type: "polygon", color: "#e0a458", label: "Blok kerja" },
      {
        type: "polygon",
        color: "#5a8fb5",
        dashed: true,
        label: "Blok dummy (garis putus)",
      },
      { type: "polygon", color: "#4c9c83", label: "Wilayah site" },
    ],
  },
  {
    key: "wells",
    category: "oilgas",
    label: "Titik sumur",
    hint: "Tampil di level site",
    color: "#5fd0a8",
    type: "point",
    legend: [
      { type: "point", color: "#5fd0a8", label: "Produktif" },
      { type: "point", color: "#a8776a", label: "Kering" },
    ],
  },
  {
    key: "landuse",
    category: "environment",
    label: "Penggunaan lahan (raster)",
    hint: "Klik peta untuk melihat kelas",
    color: "#39754c",
    type: "polygon",
    legend: [
      { type: "polygon", color: "#3188bd", label: "Air" },
      { type: "polygon", color: "#39754c", label: "Hutan" },
      { type: "polygon", color: "#d2a64a", label: "Lahan Kosong" },
      { type: "polygon", color: "#b9574d", label: "Lahan Terbangun" },
      { type: "polygon", color: "#8da64f", label: "Sawah/Perkebunan" },
    ],
  },
];

function CoreRow({ item, on, onToggle }) {
  return (
    <div className={`lm-row core${on ? " on" : ""}`}>
      <div className="lm-main">
        <label className="lm-toggle">
          <LegendSymbol type={item.type} color={item.color} />
          <span className="lm-text">
            <span className="lm-name">{item.label}</span>
            <span className="lm-meta">{item.hint}</span>
          </span>
          <span className="sb-switch">
            <input
              type="checkbox"
              role="switch"
              checked={on}
              onChange={() => onToggle(item.key)}
              aria-label={`Tampilkan ${item.label}`}
            />
            <i />
          </span>
        </label>
      </div>
      {on && (
        <ul className="lm-legend" aria-label={`Simbol ${item.label}`}>
          {item.legend.map((l) => (
            <li key={l.label}>
              <LegendSymbol type={l.type} color={l.color} dashed={l.dashed} />
              {l.label}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ---------- Editor filter ---------- */
function FilterEditor({ layer, features, spec, onChange }) {
  const ctx = useStrata();
  const fields = useMemo(() => {
    const keys = Object.keys(features[0]?.properties ?? {}).filter(
      (k) => !isHiddenField(k),
    );
    return keys
      .map((k) => fieldProfile(features, k))
      .filter((p) =>
        p.numeric
          ? p.max > p.min
          : p.values.length >= 2 && p.values.length <= 300,
      );
  }, [features]);
  const [field, setField] = useState("");
  const prof = fields.find((f) => f.field === field) ?? null;
  const [range, setRange] = useState({ min: "", max: "" });
  const [q, setQ] = useState("");
  const current = spec?.clauses?.find(
    (c) => c.field === field && c.op === "in",
  );

  const toggleValue = (v) => {
    const values = new Set(current?.values ?? []);
    if (values.has(v)) values.delete(v);
    else values.add(v);
    const list = [...values];
    if (!list.length)
      onChange(removeClause(spec, spec.clauses.indexOf(current)));
    else onChange(upsertClause(spec, { op: "in", field, values: list }));
  };

  // Saring ke wilayah yang sedang dipilih (poligon dari layer lain)
  const region =
    ctx?.selection && ctx.selection.layerId !== layer.id
      ? getFeature(ctx.spatial, ctx.selection)
      : null;
  const regionLayer = region
    ? ctx.spatial.layers.find((l) => l.id === ctx.selection.layerId)
    : null;
  const regionOk = region && /Polygon/.test(region.geometry.type);

  return (
    <div className="lm-filter">
      {spec?.clauses?.length > 0 && (
        <ul className="lm-chips" aria-label="Filter aktif">
          {spec.clauses.map((c, i) => (
            <li key={`${c.op}-${c.field ?? i}`}>
              <span>{describeClause(c)}</span>
              <button
                type="button"
                aria-label={`Hapus filter ${describeClause(c)}`}
                onClick={() => onChange(removeClause(spec, i))}
              >
                <Icon d={ICONS.close} size={12} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="lm-filter-row">
        <select
          value={field}
          onChange={(e) => {
            setField(e.target.value);
            setRange({ min: "", max: "" });
            setQ("");
          }}
          aria-label="Kolom untuk filter"
        >
          <option value="">Saring menurut kolom…</option>
          {fields.map((f) => (
            <option key={f.field} value={f.field}>
              {fieldLabel(f.field)}
              {f.numeric ? " (angka)" : ""}
            </option>
          ))}
        </select>
      </div>
      {prof && !prof.numeric && (
        <>
          {prof.values.length > 10 && (
            <input
              className="lm-find"
              type="search"
              placeholder="Cari nilai"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              aria-label="Cari nilai"
            />
          )}
          <div
            className="lm-values"
            role="group"
            aria-label={`Nilai ${fieldLabel(field)}`}
          >
            {prof.values
              .filter(
                (v) => !q || v.value.toLowerCase().includes(q.toLowerCase()),
              )
              .slice(0, 40)
              .map((v) => {
                const on = current?.values.includes(v.value);
                return (
                  <button
                    key={v.value}
                    type="button"
                    aria-pressed={Boolean(on)}
                    className={on ? "on" : ""}
                    onClick={() => toggleValue(v.value)}
                  >
                    {v.value}
                    <em>{fmtInt(v.count)}</em>
                  </button>
                );
              })}
          </div>
        </>
      )}
      {prof?.numeric && (
        <form
          className="lm-range"
          onSubmit={(e) => {
            e.preventDefault();
            const min = range.min === "" ? null : Number(range.min);
            const max = range.max === "" ? null : Number(range.max);
            if (min == null && max == null) return;
            onChange(upsertClause(spec, { op: "range", field, min, max }));
          }}
        >
          <label>
            <span>Min</span>
            <input
              type="number"
              step="any"
              placeholder={String(prof.min)}
              value={range.min}
              onChange={(e) => setRange((r) => ({ ...r, min: e.target.value }))}
            />
          </label>
          <label>
            <span>Maks</span>
            <input
              type="number"
              step="any"
              placeholder={String(prof.max)}
              value={range.max}
              onChange={(e) => setRange((r) => ({ ...r, max: e.target.value }))}
            />
          </label>
          <button type="submit">Terapkan</button>
        </form>
      )}
      {regionOk && (
        <button
          type="button"
          className="lm-within"
          onClick={() =>
            onChange(
              upsertClause(spec, {
                op: "within",
                label: `${featureTitle(region.properties, categoryOf(regionLayer))}`,
                geometry: region.geometry,
              }),
            )
          }
        >
          <Icon d={ICONS.region} size={14} />
          Hanya di dalam{" "}
          {featureTitle(region.properties, categoryOf(regionLayer))}
        </button>
      )}
    </div>
  );
}

/* ---------- Detail layer ---------- */
function LayerDetail({ layer, spatial }) {
  const ctx = useStrata();
  const { states, opacityOf, setOpacity, zoomTo, retry, filters } = spatial;
  const state = states[layer.id];
  const ready = state?.status === "ready";
  const meta = ready ? state.data : null;
  const opacity = opacityOf(layer.id);
  const spec = filters?.specOf(layer.id) ?? null;
  const all = ready ? state.data.geojson.features : [];
  const shown = ready ? (filters ? filters.featuresOf(layer.id) : all) : [];
  const [section, setSection] = useState("ringkas");
  const stats = useMemo(
    () => (ready ? layerStats(layer, shown) : null),
    [ready, layer, shown],
  );
  const insights = useMemo(
    () =>
      stats ? layerInsights(layer, shown, stats, { total: all.length }) : [],
    [stats, layer, shown, all.length],
  );
  const info = metaOf(layer);
  // Kolom kategori ditentukan dari SEMUA objek (stabil walau filter aktif)
  const catField = useMemo(
    () => (ready ? bestCategoryField(all, categoryOf(layer)) : null),
    [ready, all, layer],
  );
  const catClause = catField
    ? spec?.clauses?.find((c) => c.op === "in" && c.field === catField)
    : null;
  // Batang dihitung tanpa klausa kategori itu sendiri, agar kategori lain tetap terlihat & bisa ditambahkan
  const chartRows = useMemo(() => {
    if (!catField) return null;
    const others = (spec?.clauses ?? []).filter((c) => c !== catClause);
    const base = others.length
      ? all.filter((f) => others.every((c) => matchClause(f, c)))
      : all;
    return categoryBreakdown(base, catField).rows;
  }, [catField, catClause, spec, all]);

  const pickCategory = (value) => {
    const values = new Set(catClause?.values ?? []);
    if (values.has(value)) values.delete(value);
    else values.add(value);
    const next = values.size
      ? upsertClause(spec, { op: "in", field: catField, values: [...values] })
      : removeClause(spec, spec.clauses.indexOf(catClause));
    filters.set(layer.id, next);
  };

  return (
    <div className="lm-detail">
      <div className="lm-actions">
        <button type="button" onClick={() => zoomTo(layer.id)}>
          <Icon d={ICONS.zoom} size={14} /> Zoom
        </button>
        <button
          type="button"
          disabled={!ready}
          onClick={() => ctx?.openTable(layer.id)}
        >
          <Icon d={ICONS.table} size={14} /> Tabel
        </button>
        {state?.status === "error" && (
          <button type="button" onClick={retry}>
            Coba lagi
          </button>
        )}
      </div>

      {state?.status === "error" && (
        <p className="lm-note warn">Layer gagal dimuat: {state.error}</p>
      )}
      {!state && (
        <p className="lm-note">
          Data belum dimuat. Nyalakan layer untuk mengunduh{" "}
          {formatBytes(layer.size)}.
        </p>
      )}
      {state?.status === "loading" && (
        <div className="lm-skel" aria-label="Memuat" role="status">
          <i />
          <i />
          <i />
        </div>
      )}

      {ready && (
        <div
          className="lm-tabs"
          role="tablist"
          aria-label={`Bagian ${layer.label}`}
        >
          {[
            ["ringkas", "Ringkasan"],
            ["filter", spec ? `Filter (${spec.clauses.length})` : "Filter"],
            ["gaya", "Tampilan"],
            ["meta", "Metadata"],
          ].map(([k, label]) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={section === k}
              className={section === k ? "on" : ""}
              onClick={() => setSection(k)}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {ready && section === "ringkas" && (
        <>
          {chartRows?.length > 0 && (
            <div className="lm-chart">
              <div className="lm-chart-h">
                <span>{fieldLabel(catField)}</span>
                <small>klik batang untuk menyaring peta</small>
              </div>
              <MiniBars
                rows={chartRows}
                color={layer.color}
                selected={catClause?.values ?? []}
                onPick={pickCategory}
                label={`Jumlah objek per ${fieldLabel(catField)}`}
              />
            </div>
          )}
          <InsightList items={insights.slice(0, 4)} compact />
        </>
      )}

      {ready && section === "filter" && filters && (
        <FilterEditor
          layer={layer}
          features={all}
          spec={spec}
          onChange={(next) => filters.set(layer.id, next)}
        />
      )}

      {section === "gaya" && ready && (
        <>
          <label className="lm-field">
            <span>Opasitas</span>
            <input
              type="range"
              min="10"
              max="100"
              step="5"
              value={Math.round(opacity * 100)}
              onChange={(e) =>
                setOpacity(layer.id, Number(e.target.value) / 100)
              }
            />
            <output>{Math.round(opacity * 100)}%</output>
          </label>
          {spatial.styling?.fieldsOf(layer.id).length > 0 && (
            <label className="lm-field">
              <span>Warnai</span>
              <select
                value={spatial.styling.fieldOf(layer.id)}
                onChange={(e) =>
                  spatial.styling.setField(layer.id, e.target.value)
                }
              >
                <option value="">Satu warna</option>
                {spatial.styling.fieldsOf(layer.id).map((f) => (
                  <option key={f.name} value={f.name}>
                    {fieldLabel(f.name)}
                    {f.numeric ? " (angka, kuantil)" : ""}
                  </option>
                ))}
              </select>
            </label>
          )}
        </>
      )}

      {section === "meta" && ready && (
        <>
          <dl className="lm-facts">
            <div>
              <dt>Geometri</dt>
              <dd>
                {GEOMETRY_LABEL[layer.geometry] ?? GEOMETRY_LABEL.unknown}
              </dd>
            </div>
            <div>
              <dt>Sistem koordinat</dt>
              <dd>{crsLabel(layer, meta)}</dd>
            </div>
            <div>
              <dt>Objek valid</dt>
              <dd>
                {fmtInt(meta.count)}
                {meta.issues?.total > meta.count
                  ? ` dari ${fmtInt(meta.issues.total)}`
                  : ""}
              </dd>
            </div>
            <div>
              <dt>Ukuran berkas</dt>
              <dd>{formatBytes(layer.size)}</dd>
            </div>
            <div>
              <dt>Sumber</dt>
              <dd className={info.source ? "" : "missing"}>
                {info.source ?? "Belum dicantumkan"}
              </dd>
            </div>
            <div>
              <dt>Tahun data</dt>
              <dd className={info.year ? "" : "missing"}>
                {info.year ?? "Belum dicantumkan"}
              </dd>
            </div>
            <div>
              <dt>Berkas</dt>
              <dd>
                {layer.name}
                {layer.kind === "shapefile" ? ".shp" : ""}
              </dd>
            </div>
          </dl>
          {meta.issues &&
            (meta.issues.invalid > 0 || meta.issues.nullGeometry > 0) && (
              <p className="lm-note warn">
                {meta.issues.nullGeometry > 0 &&
                  `${fmtInt(meta.issues.nullGeometry)} objek tanpa geometri dilewati. `}
                {meta.issues.invalid > 0 &&
                  `${fmtInt(meta.issues.invalid)} objek dengan koordinat rusak dilewati.`}
              </p>
            )}
          {meta.assumedCrs && (
            <p className="lm-note warn">
              CRS tidak tercantum pada berkas .prj, jadi koordinat diasumsikan
              UTM zona 51 selatan.
            </p>
          )}
          {layer.missing?.includes("dbf") && (
            <p className="lm-note warn">
              Berkas .dbf tidak ditemukan, atribut tidak tersedia.
            </p>
          )}
          {info.description && <p className="lm-note">{info.description}</p>}
          {info.limitations && (
            <p className="lm-note">
              <b>Keterbatasan.</b> {info.limitations}
            </p>
          )}
          {meta.fields.length > 0 && (
            <div className="lm-fields">
              <span>{fmtInt(meta.fields.length)} kolom atribut</span>
              <div>
                {meta.fields.slice(0, 14).map((f) => (
                  <code key={f} title={fieldLabel(f)}>
                    {f}
                  </code>
                ))}
                {meta.fields.length > 14 && <em>+{meta.fields.length - 14}</em>}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function LayerRow({ layer, spatial, open, onOpen }) {
  const { visible, states, toggle, filters } = spatial;
  const state = states[layer.id];
  const on = Boolean(visible[layer.id]);
  const ready = state?.status === "ready";
  const total = ready ? state.data.count : 0;
  const shown = ready && filters ? filters.countOf(layer.id) : total;
  const filtered = filters?.isActive(layer.id);
  const cls = spatial.styling?.classOf(layer.id);

  return (
    <div className={`lm-row${open ? " open" : ""}${on ? " on" : ""}`}>
      <div className="lm-main">
        <label className="lm-toggle">
          <LegendSymbol
            type={layer.geometry}
            color={layer.color}
            dashed={Boolean(layer.style?.dash)}
          />
          <span className="lm-text">
            <span className="lm-name" title={layer.label}>
              {layer.label}
            </span>
            <span className="lm-meta">
              {state?.status === "loading" && (
                <>
                  <span className="sp-spin" aria-hidden="true" />
                  <span>Memuat…</span>
                </>
              )}
              {state?.status === "error" && (
                <span className="sp-error">Gagal dimuat</span>
              )}
              {ready && (
                <span className={filtered ? "lm-filtered" : ""}>
                  {filtered
                    ? `${fmtInt(shown)} dari ${fmtInt(total)} objek`
                    : `${fmtInt(total)} objek`}
                </span>
              )}
              {!state && (
                <span>
                  {GEOMETRY_LABEL[layer.geometry] ?? GEOMETRY_LABEL.unknown},{" "}
                  {formatBytes(layer.size)}
                </span>
              )}
            </span>
          </span>
          <span className="sb-switch">
            <input
              type="checkbox"
              role="switch"
              checked={on}
              onChange={() => toggle(layer.id)}
              aria-label={`Tampilkan ${layer.label}`}
            />
            <i />
          </span>
        </label>
        <button
          type="button"
          className="lm-more"
          aria-expanded={open}
          aria-label={`Detail ${layer.label}`}
          onClick={onOpen}
        >
          <Icon d={ICONS.caret} size={14} />
        </button>
      </div>
      {on && ready && cls && !open && (
        <ul className="lm-legend compact" aria-label={`Kelas ${cls.field}`}>
          {cls.classes.slice(0, 6).map((c) => (
            <li key={c.label}>
              <i style={{ background: c.color }} />
              {c.label}
            </li>
          ))}
          {cls.classes.length > 6 && (
            <li className="more">+{cls.classes.length - 6} kelas</li>
          )}
        </ul>
      )}
      {open && <LayerDetail layer={layer} spatial={spatial} />}
    </div>
  );
}

export default function SpatialPanel({ spatial, core }) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(null);
  const [folded, setFolded] = useState({});
  const { layers, visible, catalogState, setAll, filters } = spatial;

  const activeCount = layers.filter((layer) => visible[layer.id]).length;
  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const match = (text) => !q || text.toLowerCase().includes(q);
    return CATEGORIES.map((cat) => ({
      ...cat,
      core: (core ? CORE_LAYERS : []).filter(
        (c) => c.category === cat.key && match(c.label),
      ),
      items: layers.filter(
        (l) => categoryOf(l) === cat.key && match(`${l.label} ${cat.label}`),
      ),
    })).filter((g) => g.items.length || g.core.length);
  }, [layers, query, core]);

  return (
    <section className="sb-section lm" aria-label="Manajer layer">
      <div className="lm-head">
        <h3 className="sb-title">Layer</h3>
        {layers.length > 0 && (
          <div className="lm-bulk">
            <span>{activeCount} aktif</span>
            <button
              type="button"
              onClick={() => setAll(false)}
              disabled={activeCount === 0}
            >
              Matikan semua
            </button>
          </div>
        )}
      </div>

      <input
        className="lm-search"
        type="search"
        placeholder="Cari layer atau tema"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        aria-label="Cari layer"
      />

      {filters?.activeCount > 0 && (
        <div className="lm-filterbar" role="status">
          <Icon d={ICONS.filter} size={14} />
          <span>{filters.activeCount} layer sedang disaring</span>
          <button type="button" onClick={filters.clearAll}>
            Hapus semua filter
          </button>
        </div>
      )}

      {catalogState.status === "loading" && (
        <div className="lm-skel" role="status" aria-label="Memuat daftar data">
          <i />
          <i />
          <i />
          <i />
        </div>
      )}
      {catalogState.status === "error" && (
        <div className="sp-empty warn">
          <strong>Daftar data belum tersedia</strong>
          <span>{catalogState.error}</span>
          <span>
            Jalankan <code>npm run manifest</code> atau pasang plugin Vite agar
            dibuat otomatis.
          </span>
        </div>
      )}
      {catalogState.status === "ready" && layers.length === 0 && !core && (
        <p className="sp-empty">
          Tidak ada shapefile atau GeoJSON tambahan di <code>public/data</code>.
        </p>
      )}

      {groups.map((group) => {
        const isFolded = folded[group.key] ?? false;
        const on =
          group.items.filter((l) => visible[l.id]).length +
          group.core.filter((c) => core?.layers[c.key]).length;
        const total = group.items.length + group.core.length;
        return (
          <div
            key={group.key}
            className={`lm-group${isFolded ? " folded" : ""}`}
          >
            <button
              type="button"
              className="lm-group-h"
              aria-expanded={!isFolded}
              onClick={() =>
                setFolded((f) => ({ ...f, [group.key]: !isFolded }))
              }
              title={group.hint}
            >
              <span className="lm-gi">
                <Icon d={group.icon} size={15} />
              </span>
              <span className="lm-gl">{group.label}</span>
              <span className={`lm-gc${on ? " on" : ""}`}>
                {on}/{total}
              </span>
              <span className="lm-caret" aria-hidden="true">
                <Icon d={ICONS.caret} size={12} />
              </span>
            </button>
            {!isFolded && (
              <div className="lm-items">
                {group.core.map((c) => (
                  <CoreRow
                    key={c.key}
                    item={c}
                    on={Boolean(core.layers[c.key])}
                    onToggle={core.onToggle}
                  />
                ))}
                {group.items.map((layer) => (
                  <LayerRow
                    key={layer.id}
                    layer={layer}
                    spatial={spatial}
                    open={open === layer.id}
                    onOpen={() =>
                      setOpen((cur) => (cur === layer.id ? null : layer.id))
                    }
                  />
                ))}
              </div>
            )}
          </div>
        );
      })}
      {query && groups.length === 0 && (
        <p className="sp-empty">Tidak ada layer yang cocok dengan "{query}".</p>
      )}
    </section>
  );
}
