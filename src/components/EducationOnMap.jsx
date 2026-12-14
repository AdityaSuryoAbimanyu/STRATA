import { useEffect, useMemo, useRef, useState } from "react";
import * as L from "leaflet";
import { createPortal } from "react-dom";
import { Popup, useMap, useMapEvents } from "react-leaflet";
import {
  rowsFromGeojson,
  isEducationLayer,
  J,
  JC,
  MG,
  MC,
  sum,
  fmt,
  f1,
  has,
} from "../lib/educationCharts.js";
import EducationLegend from "./EducationLegend.jsx";
import "./educationMap.css";

// Kolom tabel yang dipakai untuk mewarnai poligon: [metrik][jenjang]
const FIELDS = {
  r: ["RGM_SD", "RGM_SLTP", "RGM_SLTA"],
  stu: ["MURID_SD", "MURID_SLTP", "MURID_SLTA"],
  sch: ["SD", "SLTP", "SLTA"],
  tea: ["GURU_SD", "GURU_SLTP", "GURU_SLTA"],
};
const METRICS = [
  ["r", "Rasio"],
  ["stu", "Murid"],
  ["sch", "Sekolah"],
  ["tea", "Guru"],
];
const LEVELS = ["SD", "SMP", "SLTA"];
const HINT = {
  r: "murid per guru, makin tinggi makin padat",
  stu: "jumlah murid",
  sch: "jumlah satuan pendidikan",
  tea: "jumlah guru",
};
const value = (d, m, l) => (m === "r" ? d.r[l] : d[m][l]);
const show = (m, v) => (v > 0 ? (m === "r" ? f1(v) : fmt(v)) : "-");
const plain = (s) =>
  String(s)
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&");
const compact = (n) =>
  n >= 1000 ? `${(n / 1000).toFixed(1).replace(".", ",")}k` : String(n);
const median = (a) => {
  const s = a.filter((x) => x > 0).sort((x, y) => x - y);
  return s.length ? s[s.length >> 1] : 0;
};

// Lingkaran proporsional: ukuran = total murid, irisan = komposisi SD, SMP, SLTA
function glyph(d, size, selected, dim, label) {
  const t = sum(d.stu),
    c = size / 2,
    sw = Math.max(4, Math.round(size * 0.18)),
    r = c - sw / 2 - 1.5,
    C = 2 * Math.PI * r;
  let off = 0;
  const rings = t
    ? d.stu
        .map((x, j) => {
          const len = (x / t) * C;
          const s = `<circle cx="${c}" cy="${c}" r="${r}" fill="none" stroke="${JC[j]}" stroke-width="${sw}" stroke-dasharray="${len} ${C - len}" stroke-dashoffset="${-off}" transform="rotate(-90 ${c} ${c})"/>`;
          off += len;
          return s;
        })
        .join("")
    : `<circle cx="${c}" cy="${c}" r="${r}" fill="none" stroke="#62786f" stroke-width="2.5" stroke-dasharray="3 4"/>`;
  const text =
    t && size >= 34
      ? `<text x="${c}" y="${c + Math.round(size * 0.1)}" text-anchor="middle" style="font-size:${Math.round(size * 0.27)}px">${compact(t)}</text>`
      : "";
  return `<div class="em-glyph${selected ? " sel" : ""}${dim ? " dim" : ""}"><svg width="${size}" height="${size}"><circle cx="${c}" cy="${c}" r="${c - 1}" fill="rgba(11,18,16,.85)"/>${rings}${text}</svg>${label ? `<span>${d.k}</span>` : ""}</div>`;
}

// Visualisasi pendidikan langsung di peta: lingkaran per kecamatan, warna poligon menurut metrik, peringkat, dan kartu kecamatan
export default function EducationOnMap({ spatial }) {
  const map = useMap();
  const [zoom, setZoom] = useState(map.getZoom());
  useMapEvents({ zoomend: () => setZoom(map.getZoom()) });
  const panel = useRef(null);
  const layer = spatial.layers.find(isEducationLayer);
  const state = layer ? spatial.states[layer.id] : null;
  const active = Boolean(
    layer && spatial.visible[layer.id] && state?.status === "ready",
  );

  // Legenda ditanam ke slot di legenda kiri (MapLegend)
  const [slot, setSlot] = useState(null);
  useEffect(() => {
    setSlot(document.getElementById("lg-edu-slot"));
  }, [active]);

  const [metric, setMetric] = useState("r");
  const [lv, setLv] = useState(0);
  const [tint, setTint] = useState(true);
  const [selId, setSelId] = useState(null);
  const [view, setView] = useState("rank");
  const [open, setOpen] = useState(true);
  const [cmpId, setCmpId] = useState(null);
  const [glyphs, setGlyphs] = useState(true);
  const [hoverColor, setHoverColor] = useState(null);
  const [pinColor, setPinColor] = useState(null);

  const items = useMemo(() => {
    if (!active) return [];
    const feats = state.data.geojson.features;
    return rowsFromGeojson(state.data.geojson).map((d, i) => ({
      ...d,
      id: i,
      feature: feats[i],
      center: L.geoJSON(feats[i]).getBounds().getCenter(),
    }));
  }, [active, state]);

  useEffect(() => {
    if (panel.current) {
      L.DomEvent.disableClickPropagation(panel.current);
      L.DomEvent.disableScrollPropagation(panel.current);
    }
  }, [active, open]);

  // Klasifikasi warna yang sedang dipakai poligon, dan kelas yang disorot dari legenda
  const cls = active ? spatial.styling.classOf(layer.id) : null;
  const focusColor = hoverColor ?? pinColor;

  // Klik poligon kecamatan langsung membuka kartunya (dikirim oleh SpatialLayers)
  useEffect(() => {
    const onFeature = (e) => {
      const hit = items.find((d) => d.feature === e.detail.feature);
      if (!hit) return;
      map.closePopup();
      setSelId(hit.id);
      setCmpId(null);
      setView("kec");
      setOpen(true);
    };
    window.addEventListener("strata:feature-click", onFeature);
    return () => window.removeEventListener("strata:feature-click", onFeature);
  }, [items, map]);

  // Permintaan dari dialog Analisis: terbang ke kecamatan dan buka kartunya
  useEffect(() => {
    const onFocus = (e) => {
      const d = items.find((x) => x.id === e.detail.index);
      if (!d) return;
      setSelId(d.id);
      setCmpId(null);
      map.flyTo(d.center, Math.max(map.getZoom(), 10), { duration: 0.8 });
    };
    window.addEventListener("strata:focus-kecamatan", onFocus);
    return () => window.removeEventListener("strata:focus-kecamatan", onFocus);
  }, [items, map]);

  // Warnai poligon dengan mekanisme "Warnai" layer spasial (kuantil + legenda otomatis)
  useEffect(() => {
    if (active)
      spatial.styling.setField(layer.id, tint ? FIELDS[metric][lv] : "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, tint, metric, lv, layer?.id]);

  // Lingkaran per kecamatan: ukuran mengikuti zoom; yang lebih kecil digambar di atas; nama tampil mulai zoom 10
  useEffect(() => {
    if (!active || !glyphs) return undefined;
    const group = L.layerGroup().addTo(map);
    const maxT = Math.max(1, ...items.map((d) => sum(d.stu)));
    const k = Math.min(1.7, Math.max(0.62, 0.62 + (zoom - 8) * 0.22));
    items.forEach((d) => {
      const t = sum(d.stu);
      const selected = d.id === selId;
      const size = t
        ? Math.round((22 + 24 * Math.sqrt(t / maxT)) * k)
        : Math.round(20 * k);
      const dim = Boolean(focusColor) && cls?.colorOf(d.feature) !== focusColor;
      const label = zoom >= 10 || selected;
      const marker = L.marker(d.center, {
        icon: L.divIcon({
          className: "em-icon",
          html: glyph(d, size, selected, dim, label),
          iconSize: [size, size + (label ? 20 : 0)],
          iconAnchor: [size / 2, size / 2],
        }),
        zIndexOffset: selected ? 1000 : -size,
      }).addTo(group);
      marker.bindTooltip(
        `<strong>${d.k}</strong><span>${t ? `${fmt(t)} murid, ${fmt(sum(d.sch))} sekolah` : "Tanpa data"}</span>`,
        {
          direction: "top",
          offset: [0, -size / 2],
          className: "site-map-tooltip",
          opacity: 1,
        },
      );
      marker.on("click", (e) => {
        L.DomEvent.stopPropagation(e);
        setSelId(d.id);
        setCmpId(null);
      });
    });
    return () => {
      group.remove();
    };
  }, [map, active, glyphs, items, selId, cls, focusColor, zoom]);

  const ranked = useMemo(
    () =>
      [...items].sort((a, b) => value(b, metric, lv) - value(a, metric, lv)),
    [items, metric, lv],
  );
  const maxV = Math.max(1, ...items.map((d) => value(d, metric, lv)));
  const medV = median(items.map((d) => value(d, metric, lv)));
  const sel = items.find((d) => d.id === selId) ?? null;
  const maxR = Math.max(1, ...items.flatMap((d) => d.r));

  // Data legenda: kelas warna + jumlah kecamatan, skala lingkaran, komposisi jenjang, ringkasan
  const classRows = useMemo(() => {
    if (!cls) return [];
    const rows = new Map(
      cls.classes.map((c) => [
        c.color,
        { color: c.color, label: c.label, names: [] },
      ]),
    );
    const rest = { color: "#6f7f8c", label: "Tanpa nilai", names: [] };
    items.forEach((d) => {
      (rows.get(cls.colorOf(d.feature)) ?? rest).names.push(plain(d.k));
    });
    return [...rows.values(), ...(rest.names.length ? [rest] : [])].map(
      (r) => ({ ...r, count: r.names.length }),
    );
  }, [cls, items]);
  const maxT = Math.max(1, ...items.map((d) => sum(d.stu)));
  const sizeKey = [0.1, 0.4, 1].map((f) => ({
    label: compact(Math.round(maxT * f)),
    size: Math.round(36 + 40 * Math.sqrt(f)),
  }));
  const stuBy = [0, 1, 2].map((j) => sum(items.map((d) => d.stu[j])));
  const stuAll = sum(stuBy) || 1;
  const composition = stuBy.map((stu, j) => ({
    name: LEVELS[j],
    stu,
    share: f1((stu / stuAll) * 100),
  }));
  const totals = {
    kec: items.length,
    sch: sum(items.map((d) => sum(d.sch))),
    tea: sum(items.map((d) => sum(d.tea))),
    stu: sum(stuBy),
  };
  const noData = items.filter((d) => !has(d)).map((d) => plain(d.k));
  const focusNames = focusColor
    ? (classRows.find((r) => r.color === focusColor)?.names ?? null)
    : null;

  if (!active) return null;

  // Tertinggi/terendah untuk legenda, dan lompat ke kecamatan (membuka kartunya sebagai popup)
  const valid = ranked.filter((d) => value(d, metric, lv) > 0);
  const chip = (d) => ({
    id: d.id,
    name: plain(d.k),
    val: show(metric, value(d, metric, lv)),
  });
  const extremes = {
    high: valid.slice(0, 3).map(chip),
    low: valid.length > 5 ? valid.slice(-3).reverse().map(chip) : [],
  };
  const pickKec = (id) => {
    const d = items.find((x) => x.id === id);
    if (!d) return;
    setSelId(id);
    setCmpId(null);
    map.flyTo(d.center, Math.max(map.getZoom(), 10), { duration: 0.7 });
  };
  const legendNode = slot
    ? createPortal(
        <EducationLegend
          title={`${METRICS.find(([k]) => k === metric)[1]} ${LEVELS[lv]}`}
          hint={HINT[metric]}
          metrics={METRICS}
          levels={LEVELS}
          metric={metric}
          lv={lv}
          onMetric={setMetric}
          onLevel={setLv}
          classes={classRows}
          pinned={pinColor}
          onHover={setHoverColor}
          onPin={(color) =>
            setPinColor((cur) => (cur === color ? null : color))
          }
          focusNames={focusNames}
          extremes={extremes}
          onPick={pickKec}
          tint={tint}
          onTint={setTint}
          glyphs={glyphs}
          onGlyphs={setGlyphs}
          sizeKey={sizeKey}
          composition={composition}
          totals={totals}
          noData={noData}
        />,
        slot,
      )
    : null;

  const pick = (d) => {
    setSelId(d.id);
    setCmpId(null);
    setView("kec");
  };
  const zoomTo = (d) =>
    map.flyToBounds(L.geoJSON(d.feature).getBounds(), {
      padding: [60, 60],
      maxZoom: 12,
      duration: 0.8,
    });

  let card = null;
  if (sel) {
    const meds = [0, 1, 2].map((l) => median(items.map((d) => d.r[l])));
    const mg = MG.map((_, m) => sum(sel.mg.map((x) => x[m])));
    const rankStu =
      [...items]
        .sort((a, b) => sum(b.stu) - sum(a.stu))
        .findIndex((d) => d.id === sel.id) + 1;
    const ok = has(sel);
    const cmp = cmpId != null ? items.find((d) => d.id === cmpId) : null;
    const pairs = cmp
      ? [
          ["Sekolah", sum(sel.sch), sum(cmp.sch), "n"],
          ["Guru", sum(sel.tea), sum(cmp.tea), "n"],
          ["Murid", sum(sel.stu), sum(cmp.stu), "n"],
          ["Rasio SD", sel.r[0], cmp.r[0], "r"],
          ["Rasio SMP", sel.r[1], cmp.r[1], "r"],
          ["Rasio SLTA", sel.r[2], cmp.r[2], "r"],
        ]
      : [];
    card = (
      <div className="em-kec">
        <div className="em-kec-head">
          <div>
            <h4>{plain(sel.k)}</h4>
            <small>{plain(sel.b)}</small>
          </div>
          {ok && (
            <span className="em-rank" title="Peringkat jumlah murid">
              #{rankStu} dari {items.length}
            </span>
          )}
        </div>
        {!ok ? (
          <p className="em-note">
            Tabel atribut kecamatan ini bernilai 0 di semua kolom, jadi tidak
            ada data yang bisa digambar.
          </p>
        ) : (
          <>
            <div className="em-kpi">
              <div>
                <small>Sekolah</small>
                <strong>{fmt(sum(sel.sch))}</strong>
              </div>
              <div>
                <small>Guru</small>
                <strong>{fmt(sum(sel.tea))}</strong>
              </div>
              <div>
                <small>Murid</small>
                <strong>{fmt(sum(sel.stu))}</strong>
              </div>
            </div>
            <table className="em-tb">
              <thead>
                <tr>
                  <th>Jenjang</th>
                  <th>Sekolah</th>
                  <th>Guru</th>
                  <th>Murid</th>
                  <th>Rasio</th>
                </tr>
              </thead>
              <tbody>
                {LEVELS.map((n, l) => (
                  <tr key={n}>
                    <td>
                      <i style={{ background: JC[l] }} />
                      {n}
                    </td>
                    <td>{fmt(sel.sch[l])}</td>
                    <td>{fmt(sel.tea[l])}</td>
                    <td>{fmt(sel.stu[l])}</td>
                    <td>
                      <span
                        className="em-ratio"
                        title={
                          sel.r[l] > 0
                            ? `Median wilayah ${f1(meds[l])}`
                            : "Tidak dihitung"
                        }
                      >
                        <b
                          style={{
                            width: `${(sel.r[l] / maxR) * 100}%`,
                            background: JC[l],
                          }}
                        />
                        {meds[l] > 0 && (
                          <u style={{ left: `${(meds[l] / maxR) * 100}%` }} />
                        )}
                      </span>
                      <em>{show("r", sel.r[l])}</em>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="em-cap">
              Garis putih pada batang rasio = median {items.length} kecamatan
            </p>
            <div className="em-cap-title">Bandingkan</div>
            <select
              className="em-cmp"
              value={cmpId ?? ""}
              onChange={(e) =>
                setCmpId(e.target.value === "" ? null : Number(e.target.value))
              }
              aria-label="Bandingkan dengan kecamatan lain"
            >
              <option value="">Pilih kecamatan pembanding</option>
              {items
                .filter((d) => d.id !== sel.id && has(d))
                .map((d) => (
                  <option key={d.id} value={d.id}>
                    {plain(d.k)}
                  </option>
                ))}
            </select>
            {cmp && (
              <div className="em-cmp-box">
                <div className="em-cmp-head">
                  <span>
                    <i style={{ background: "#d9ad6a" }} />
                    {plain(sel.k)}
                  </span>
                  <span>
                    <i style={{ background: "#4f7cb5" }} />
                    {plain(cmp.k)}
                  </span>
                </div>
                {pairs.map(([label, a, b, t]) => {
                  const m = Math.max(a, b, 1);
                  return (
                    <div className="em-pair" key={label}>
                      <small>{label}</small>
                      <div>
                        <b
                          style={{
                            width: `${(a / m) * 100}%`,
                            background: "#d9ad6a",
                          }}
                        />
                        <em>{show(t, a)}</em>
                      </div>
                      <div>
                        <b
                          style={{
                            width: `${(b / m) * 100}%`,
                            background: "#4f7cb5",
                          }}
                        />
                        <em>{show(t, b)}</em>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            <div className="em-cap-title">Sekolah menurut pengelola</div>
            <div className="em-stack">
              {mg.map(
                (v, m) =>
                  v > 0 && (
                    <span
                      key={MG[m]}
                      style={{ flexGrow: v, background: MC[m] }}
                      title={`${MG[m]}: ${v}`}
                    />
                  ),
              )}
            </div>
            <div className="em-legend">
              {mg.map(
                (v, m) =>
                  v > 0 && (
                    <span key={MG[m]}>
                      <i style={{ background: MC[m] }} />
                      {MG[m]} {v}
                    </span>
                  ),
              )}
            </div>
            {sel.r[0] > 0 && (
              <p className="em-note">
                Rasio SD {f1(sel.r[0])},{" "}
                {sel.r[0] > meds[0] ? "di atas" : "di bawah"} median{" "}
                {f1(meds[0])}. {sel.sch[2] === 0 ? "Belum ada SLTA." : ""}
                {sel.pt > 0 ? ` Perguruan tinggi: ${sel.pt}.` : ""}
              </p>
            )}
          </>
        )}
        <button type="button" className="em-zoom" onClick={() => zoomTo(sel)}>
          Perbesar ke kecamatan
        </button>
      </div>
    );
  }

  return (
    <>
      {legendNode}
      {sel && (
        <Popup
          key={sel.id}
          position={sel.center}
          offset={[0, -8]}
          className="em-popup"
          minWidth={300}
          maxWidth={340}
          autoPanPadding={[40, 40]}
          eventHandlers={{
            remove: () => setSelId((cur) => (cur === sel.id ? null : cur)),
          }}
        >
          {card}
        </Popup>
      )}
    </>
  );
}
