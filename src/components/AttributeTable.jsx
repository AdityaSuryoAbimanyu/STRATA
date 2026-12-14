/* ==========================================================================
   Tabel atribut (panel bawah peta, seperti GIS desktop).
   Tertaut penuh: pencarian = filter teks layer (peta ikut berubah), klik baris
   = pilih + zoom, sorot baris = sorot objek di peta, objek terpilih di peta =
   baris tersorot. Urut, paginasi, pilih kolom, ekspor CSV/GeoJSON.
   ========================================================================== */
import { useEffect, useMemo, useRef, useState } from "react";
import { useStrata, mapCommand } from "../state/StrataContext.jsx";
import {
  categoryOf,
  featureTitle,
  fieldLabel,
  formatValue,
  isHiddenField,
} from "../lib/layerCatalog.js";
import { describeFilter, upsertClause, removeClause } from "../lib/filters.js";
import { indexOfFeature } from "../lib/featureRef.js";
import { download, slug, toCsv } from "../lib/analysis.js";
import { Icon, ICONS } from "./MiniCharts.jsx";
import "./attributeTable.css";

const PAGE = 100;
const nf = (n) => n.toLocaleString("id-ID");

export default function AttributeTable() {
  const ctx = useStrata();
  const spatial = ctx?.spatial;
  const layerId = ctx?.tableLayer;
  const layer = spatial?.layers.find((l) => l.id === layerId) ?? null;
  const state = layer ? spatial.states[layer.id] : null;
  const ready = state?.status === "ready";
  const all = ready ? state.data.geojson.features : [];
  const rows = ready
    ? spatial.filters
      ? spatial.filters.featuresOf(layer.id)
      : all
    : [];
  const spec = spatial?.filters?.specOf(layerId) ?? null;
  const textClause = spec?.clauses?.find((c) => c.op === "text" && !c.field);

  const [q, setQ] = useState(textClause?.q ?? "");
  const [sort, setSort] = useState({ key: null, dir: 1 });
  const [page, setPage] = useState(0);
  const [hiddenCols, setHiddenCols] = useState({});
  const [colsOpen, setColsOpen] = useState(false);
  const [height, setHeight] = useState(260);
  const body = useRef(null);

  // Ganti layer: reset tampilan & pastikan layer dimuat
  useEffect(() => {
    setSort({ key: null, dir: 1 });
    setPage(0);
    setQ(
      spatial?.filters
        ?.specOf(layerId)
        ?.clauses?.find((c) => c.op === "text" && !c.field)?.q ?? "",
    );
    if (layerId && !spatial.states[layerId]) spatial.preload(layerId);
    mapCommand({ type: "invalidate" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layerId]);
  useEffect(() => () => mapCommand({ type: "invalidate" }), []);

  // Klausa teks dihapus dari luar (mis. "Hapus semua filter"): kosongkan kotak cari juga
  useEffect(() => {
    setQ((cur) =>
      cur.trim() === (textClause?.q ?? "") ? cur : (textClause?.q ?? ""),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [textClause?.q]);

  // Pencarian tabel = filter teks layer (satu sumber kebenaran: peta ikut tersaring)
  useEffect(() => {
    if (!layer || !spatial.filters) return undefined;
    const t = setTimeout(() => {
      const cur = spatial.filters.specOf(layer.id);
      const existing = cur?.clauses?.find((c) => c.op === "text" && !c.field);
      if ((existing?.q ?? "") === q.trim()) return;
      const next = q.trim()
        ? upsertClause(cur, { op: "text", q: q.trim() })
        : removeClause(cur, cur.clauses.indexOf(existing));
      spatial.filters.set(layer.id, next);
      setPage(0);
    }, 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const columns = useMemo(() => {
    const keys = new Set();
    all
      .slice(0, 500)
      .forEach((f) =>
        Object.keys(f.properties ?? {}).forEach((k) => keys.add(k)),
      );
    return [...keys].filter((k) => !isHiddenField(k));
  }, [all]);
  const visibleCols = columns.filter((c) => !hiddenCols[c]);

  const sorted = useMemo(() => {
    if (!sort.key) return rows;
    const k = sort.key;
    return [...rows].sort((a, b) => {
      const x = a.properties?.[k];
      const y = b.properties?.[k];
      if (x == null && y == null) return 0;
      if (x == null) return 1;
      if (y == null) return -1;
      if (typeof x === "number" && typeof y === "number")
        return (x - y) * sort.dir;
      return (
        String(x).localeCompare(String(y), "id", { numeric: true }) * sort.dir
      );
    });
  }, [rows, sort]);

  const pages = Math.max(1, Math.ceil(sorted.length / PAGE));
  // Filter dari luar tabel (grafik, area, wilayah) bisa memperkecil jumlah baris: jepit halaman
  const pageNow = Math.min(page, pages - 1);
  const pageRows = sorted.slice(pageNow * PAGE, pageNow * PAGE + PAGE);
  const selRef = ctx?.selection?.layerId === layerId ? ctx.selection : null;

  // Objek dipilih di peta -> lompat ke halaman barisnya
  useEffect(() => {
    if (!selRef || !ready) return;
    const f = all[selRef.index];
    const pos = sorted.indexOf(f);
    if (pos >= 0 && Math.floor(pos / PAGE) !== pageNow)
      setPage(Math.floor(pos / PAGE));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selRef?.index]);
  useEffect(() => {
    body.current?.querySelector("tr.sel")?.scrollIntoView({ block: "nearest" });
  }, [selRef?.index, pageNow]);

  if (!ctx || !layerId || !layer) return null;

  const cat = categoryOf(layer);
  const startResize = (e) => {
    e.preventDefault();
    const y0 = e.clientY;
    const h0 = height;
    const move = (ev) =>
      setHeight(
        Math.min(
          Math.max(140, h0 + (y0 - ev.clientY)),
          window.innerHeight * 0.7,
        ),
      );
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      mapCommand({ type: "invalidate" });
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };
  const exportCsv = () =>
    download(
      `${slug(layer.label)}.csv`,
      toCsv(
        sorted,
        visibleCols.map((c) => ({ label: c, get: (f) => f.properties?.[c] })),
      ),
    );
  const exportGeo = () =>
    download(
      `${slug(layer.label)}.geojson`,
      JSON.stringify({ type: "FeatureCollection", features: sorted }),
      "application/geo+json",
    );
  const refOf = (f) => ({ layerId: layer.id, index: indexOfFeature(all, f) });
  const readyLayers = spatial.layers.filter(
    (l) => spatial.states[l.id]?.status === "ready" || l.id === layerId,
  );

  return (
    <section
      className="xt-drawer"
      style={{ height }}
      aria-label={`Tabel atribut ${layer.label}`}
    >
      <div
        className="xt-resize"
        onPointerDown={startResize}
        role="separator"
        aria-orientation="horizontal"
        aria-label="Ubah tinggi tabel"
        title="Seret untuk mengubah tinggi"
      />
      <div className="xt-head">
        <Icon d={ICONS.table} size={15} />
        <select
          value={layerId}
          onChange={(e) => ctx.openTable(e.target.value)}
          aria-label="Layer pada tabel"
        >
          {readyLayers.map((l) => (
            <option key={l.id} value={l.id}>
              {l.label}
            </option>
          ))}
        </select>
        <span className="xt-count">
          {ready
            ? spec
              ? `${nf(rows.length)} dari ${nf(all.length)} objek`
              : `${nf(all.length)} objek`
            : "Memuat…"}
        </span>
        {spec && (
          <span className="xt-filter" title={describeFilter(spec)}>
            <Icon d={ICONS.filter} size={12} />
            {describeFilter(spec)}
            <button
              type="button"
              onClick={() => {
                spatial.filters.clear(layer.id);
                setQ("");
              }}
              aria-label="Hapus filter"
            >
              <Icon d={ICONS.close} size={11} />
            </button>
          </span>
        )}
        <span className="xt-spacer" />
        <input
          type="search"
          className="xt-search"
          placeholder="Cari di semua kolom"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label="Cari di tabel (ikut menyaring peta)"
        />
        <div className="xt-cols">
          <button
            type="button"
            aria-expanded={colsOpen}
            onClick={() => setColsOpen((o) => !o)}
          >
            Kolom {visibleCols.length}/{columns.length}
          </button>
          {colsOpen && (
            <div className="xt-cols-menu" role="group" aria-label="Pilih kolom">
              {columns.map((c) => (
                <label key={c}>
                  <input
                    type="checkbox"
                    checked={!hiddenCols[c]}
                    onChange={() =>
                      setHiddenCols((h) => ({ ...h, [c]: !h[c] }))
                    }
                  />
                  {fieldLabel(c)}
                </label>
              ))}
            </div>
          )}
        </div>
        <button type="button" onClick={exportCsv} disabled={!ready}>
          <Icon d={ICONS.download} size={13} /> CSV
        </button>
        <button type="button" onClick={exportGeo} disabled={!ready}>
          <Icon d={ICONS.download} size={13} /> GeoJSON
        </button>
        <button
          type="button"
          className="xt-x"
          onClick={ctx.closeTable}
          aria-label="Tutup tabel"
        >
          <Icon d={ICONS.close} size={14} />
        </button>
      </div>

      <div className="xt-body" ref={body}>
        {!ready ? (
          <div className="xt-empty">
            {state?.status === "error"
              ? `Layer gagal dimuat: ${state.error}`
              : `Memuat data ${layer.label.toLowerCase()}…`}
          </div>
        ) : rows.length === 0 ? (
          <div className="xt-empty">
            Tidak ada data yang sesuai dengan filter.
          </div>
        ) : (
          <table className="xt-table">
            <thead>
              <tr>
                <th scope="col" className="xt-n">
                  #
                </th>
                <th scope="col" className="xt-title">
                  Objek
                </th>
                {visibleCols.map((c) => (
                  <th
                    key={c}
                    scope="col"
                    aria-sort={
                      sort.key === c
                        ? sort.dir > 0
                          ? "ascending"
                          : "descending"
                        : "none"
                    }
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setSort((s) => ({
                          key: c,
                          dir: s.key === c ? -s.dir : 1,
                        }))
                      }
                      title={c}
                    >
                      {fieldLabel(c)}
                      <span aria-hidden="true">
                        {sort.key === c ? (sort.dir > 0 ? " ▲" : " ▼") : ""}
                      </span>
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {pageRows.map((f, i) => {
                const ref = refOf(f);
                const sel = selRef?.index === ref.index;
                return (
                  <tr
                    key={ref.index}
                    className={sel ? "sel" : ""}
                    tabIndex={0}
                    aria-selected={sel}
                    onClick={() => ctx.inspect(ref, { fit: true })}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        ctx.inspect(ref, { fit: true });
                      }
                    }}
                    onMouseEnter={() => ctx.setHovered(ref)}
                    onMouseLeave={() => ctx.setHovered(null)}
                  >
                    <td className="xt-n">{pageNow * PAGE + i + 1}</td>
                    <td className="xt-title">
                      {featureTitle(f.properties, cat, "-")}
                    </td>
                    {visibleCols.map((c) => (
                      <td
                        key={c}
                        className={
                          typeof f.properties?.[c] === "number" ? "num" : ""
                        }
                      >
                        {formatValue(f.properties?.[c])}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
      {ready && pages > 1 && (
        <div className="xt-pager">
          <button
            type="button"
            disabled={pageNow === 0}
            onClick={() => setPage(pageNow - 1)}
          >
            Sebelumnya
          </button>
          <span>
            Halaman {pageNow + 1} dari {pages}
          </span>
          <button
            type="button"
            disabled={pageNow >= pages - 1}
            onClick={() => setPage(pageNow + 1)}
          >
            Berikutnya
          </button>
        </div>
      )}
    </section>
  );
}
