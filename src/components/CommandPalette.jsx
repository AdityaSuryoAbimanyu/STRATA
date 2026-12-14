/* ==========================================================================
   Pencarian universal + palet perintah (Ctrl/Cmd K).
   Mencari: wilayah administrasi (desa, kecamatan, kabupaten, pulau), objek pada
   semua layer yang dimuat (sekolah per kecamatan, pelabuhan, rute nelayan,
   bahasa, ...), blok/site/sumur, nama layer, dan perintah (layer, peta dasar,
   dialog, mode). Hasil dikelompokkan, navigasi keyboard, Enter = zoom + sorot.
   ========================================================================== */
import { useEffect, useMemo, useRef, useState } from "react";
import { GEOMETRY_LABEL } from "../lib/spatialData.js";
import {
  CATEGORY,
  adminFromProperties,
  adminLevel,
  categoryOf,
  featureTitle,
} from "../lib/layerCatalog.js";
import { BASEMAPS } from "../config/appConfig.js";
import { useStrata } from "../state/StrataContext.jsx";
import { ADMIN_PRELOAD } from "../lib/adminLookup.js";
import "./palette.css";

const fmt = (n) => Math.round(n).toLocaleString("id-ID");
const norm = (s) =>
  String(s ?? "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "");
const GROUPS = [
  ["place", "Lokasi"],
  ["feature", "Objek"],
  ["core", "Migas"],
  ["layer", "Layer"],
  ["action", "Perintah"],
];
const MAX_PER_LAYER = 4000;

export default function CommandPalette({
  wells,
  blocks,
  sites,
  spatial,
  onPick,
  onAction,
}) {
  const ctx = useStrata();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [index, setIndex] = useState(0);
  const input = useRef(null);

  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        // Jangan menumpuk di atas dialog lain (Esc nanti akan menutup keduanya)
        setOpen((o) =>
          o ? false : !document.querySelector('[aria-modal="true"]'),
        );
      } else if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    setQ("");
    setIndex(0);
    const t = setTimeout(() => input.current?.focus(), 0);
    return () => clearTimeout(t);
  }, [open]);

  // Indeks pencarian dari semua layer yang SUDAH dimuat
  const featureIndex = useMemo(() => {
    if (!open || !spatial) return [];
    const out = [];
    spatial.layers.forEach((layer) => {
      const st = spatial.states[layer.id];
      if (st?.status !== "ready") return;
      const cat = categoryOf(layer);
      const lvl = adminLevel(layer);
      const isPlace = Boolean(lvl) || /pulau/i.test(layer.id);
      st.data.geojson.features.slice(0, MAX_PER_LAYER).forEach((f, i) => {
        const title = featureTitle(f.properties, cat, null);
        if (!title) return;
        const adm = adminFromProperties(f.properties);
        const where = [
          adm.WADMKC && adm.WADMKC !== title ? `Kec. ${adm.WADMKC}` : null,
          adm.WADMKK && adm.WADMKK !== title ? `Kab. ${adm.WADMKK}` : null,
        ]
          .filter(Boolean)
          .join(", ");
        out.push({
          group: isPlace ? "place" : "feature",
          kind: isPlace
            ? (lvl?.label ?? "Pulau")
            : (CATEGORY[cat]?.label ?? "Objek"),
          id: `${layer.id}:${i}`,
          title,
          sub: [layer.label, where].filter(Boolean).join(", "),
          hay: norm(`${title} ${where} ${layer.label}`),
          ref: { layerId: layer.id, index: i },
          rank: isPlace ? (lvl ? 4 - lvl.level : 2) : 0,
        });
      });
    });
    return out;
  }, [open, spatial?.states, spatial?.layers]); // eslint-disable-line react-hooks/exhaustive-deps

  const staticItems = useMemo(() => {
    const items = [
      ...blocks.map((b) => ({
        group: "core",
        kind: "Blok",
        id: `block:${b.properties.id}`,
        title: b.properties.name,
        sub: b.properties.is_dummy ? "Data dummy" : "Blok kerja",
        nav: { type: "block", id: b.properties.id },
      })),
      ...sites.map((s) => ({
        group: "core",
        kind: "Site",
        id: `site:${s.properties.id}`,
        title: s.properties.name,
        sub: `${s.properties.well_ids.length} sumur`,
        nav: { type: "site", id: s.properties.id },
      })),
      ...wells.map((w) => ({
        group: "core",
        kind: "Sumur",
        id: `well:${w.id}`,
        title: w.name,
        sub: `${w.id}, ${w.status === "active" ? "Produktif" : "Kering"}, ${fmt(w.depth)} m`,
        nav: { type: "well", id: w.id },
      })),
      ...(spatial?.layers ?? []).map((l) => ({
        group: "layer",
        kind: spatial.visible[l.id] ? "Tampil" : "Layer",
        id: `layer:${l.id}`,
        title: l.label,
        sub: `${CATEGORY[categoryOf(l)]?.label ?? ""}, ${GEOMETRY_LABEL[l.geometry] ?? GEOMETRY_LABEL.unknown}`,
        layer: l.id,
      })),
      {
        group: "action",
        kind: "Buka",
        id: "a:quicklook",
        title: "Ringkasan cepat",
        sub: "Angka kunci dan pengamatan penting",
        action: "quicklook",
      },
      {
        group: "action",
        kind: "Mode",
        id: "a:story",
        title: "Jelajahi Rote",
        sub: "Cerita 7 langkah",
        action: "story",
      },
      {
        group: "action",
        kind: "Mode",
        id: "a:present",
        title: "Mode presentasi",
        sub: "Sembunyikan panel, siap cetak",
        action: "present",
      },
      {
        group: "action",
        kind: "Buka",
        id: "a:analyze",
        title: "Alat analisis spasial",
        sub: "Buffer, terdekat, per wilayah, tumpang-tindih",
        action: "analyze",
      },
      {
        group: "action",
        kind: "Buka",
        id: "a:table",
        title: "Tabel atribut",
        sub: "Layer yang sedang tampil",
        action: "table",
      },
      {
        group: "action",
        kind: "Peta",
        id: "a:home",
        title: "Kembali ke Pulau Rote",
        sub: "Zoom ke wilayah awal",
        action: "home",
      },
      {
        group: "action",
        kind: "Salin",
        id: "a:share",
        title: "Salin tautan tampilan ini",
        sub: "Posisi, layer, objek terpilih",
        action: "share",
      },
      {
        group: "action",
        kind: "Buka",
        id: "a:about",
        title: "Tentang data dan metode",
        sub: "Metadata, CRS, keterbatasan",
        action: "about",
      },
      ...Object.entries(BASEMAPS).map(([k, b]) => ({
        group: "action",
        kind: "Peta dasar",
        id: `bm:${k}`,
        title: `Peta dasar: ${b.label}`,
        sub: b.hint,
        basemap: k,
      })),
    ];
    return items.map((it) => ({
      ...it,
      hay: norm(`${it.title} ${it.sub} ${it.kind}`),
    }));
  }, [wells, blocks, sites, spatial?.layers, spatial?.visible]); // eslint-disable-line react-hooks/exhaustive-deps

  const adminMissing = spatial
    ? ADMIN_PRELOAD(spatial).filter((id) => !spatial.states[id])
    : [];
  const desa = spatial?.layers.find((l) => adminLevel(l)?.level === 3);

  const results = useMemo(() => {
    const s = norm(q.trim());
    if (!s) {
      return [
        ...staticItems.filter((it) => it.group === "action").slice(0, 6),
        ...staticItems.filter((it) => it.group === "core").slice(0, 4),
      ];
    }
    const score = (it) => {
      const t = norm(it.title);
      if (t === s) return 100 + (it.rank ?? 0);
      if (t.startsWith(s)) return 60 + (it.rank ?? 0);
      if (t.split(/[\s,()-]+/).some((w) => w.startsWith(s)))
        return 40 + (it.rank ?? 0);
      if (it.hay.includes(s)) return 10 + (it.rank ?? 0);
      return -1;
    };
    const all = [...featureIndex, ...staticItems]
      .map((it) => ({ it, sc: score(it) }))
      .filter((x) => x.sc >= 0)
      .sort((a, b) => b.sc - a.sc || a.it.title.localeCompare(b.it.title));
    // maks. 8 per kelompok, urut sesuai GROUPS
    const by = {};
    all.forEach(({ it }) => {
      by[it.group] ??= [];
      if (by[it.group].length < 8) by[it.group].push(it);
    });
    return GROUPS.flatMap(([g]) => by[g] ?? []);
  }, [q, featureIndex, staticItems]);

  const choose = (it) => {
    if (!it) return;
    setOpen(false);
    if (it.ref) {
      spatial.show(it.ref.layerId);
      ctx?.inspect(it.ref, { fit: true });
    } else if (it.nav) onPick({ ...it.nav, nonce: Date.now() });
    else if (it.layer) spatial.zoomTo(it.layer);
    else if (it.basemap) ctx?.setBasemap(it.basemap);
    else if (it.action) onAction?.(it.action);
  };

  const onInputKey = (e) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setIndex((i) => Math.min(i + 1, results.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter") choose(results[index]);
  };

  let lastGroup = null;
  return (
    <>
      <button
        type="button"
        className="pl-trigger"
        onClick={() => setOpen(true)}
        aria-label="Cari lokasi, objek, layer, atau perintah"
      >
        <svg
          width="14"
          height="14"
          viewBox="0 0 14 14"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <circle cx="6" cy="6" r="4" />
          <path d="M9 9l3.5 3.5" />
        </svg>
        <span>Cari lokasi, objek, layer</span>
        <kbd>Ctrl K</kbd>
      </button>

      {open && (
        <div
          className="pl-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="Pencarian"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
        >
          <div className="pl-box">
            <input
              ref={input}
              autoFocus
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setIndex(0);
              }}
              onKeyDown={onInputKey}
              placeholder="Cari desa, kecamatan, pelabuhan, sumur, layer, atau perintah"
              aria-label="Kata kunci"
              role="combobox"
              aria-expanded="true"
              aria-controls="pl-list"
              aria-activedescendant={results[index] ? `pl-${index}` : undefined}
            />
            <ul id="pl-list" role="listbox">
              {results.map((it, i) => {
                const head =
                  it.group !== lastGroup
                    ? GROUPS.find(([g]) => g === it.group)?.[1]
                    : null;
                lastGroup = it.group;
                return (
                  <li key={it.id} role="presentation">
                    {head && (
                      <div className="pl-group" role="presentation">
                        {head}
                      </div>
                    )}
                    <div
                      id={`pl-${i}`}
                      role="option"
                      aria-selected={i === index}
                      className={`pl-opt${i === index ? " active" : ""}`}
                      ref={(el) => {
                        if (i === index)
                          el?.scrollIntoView({ block: "nearest" });
                      }}
                      onMouseMove={() => index !== i && setIndex(i)}
                      onClick={() => choose(it)}
                    >
                      <span className={`pl-kind ${it.group}`}>{it.kind}</span>
                      <span className="pl-title">{it.title}</span>
                      <span className="pl-sub">{it.sub}</span>
                    </div>
                  </li>
                );
              })}
              {results.length === 0 && (
                <li className="pl-empty">Tidak ada hasil untuk "{q}".</li>
              )}
            </ul>
            {(adminMissing.length > 0 ||
              (desa && !spatial.states[desa.id])) && (
              <div className="pl-hint">
                <span>Pencarian lokasi memakai layer yang sudah dimuat.</span>
                {adminMissing.length > 0 && (
                  <button
                    type="button"
                    onClick={() => spatial.preload(adminMissing)}
                  >
                    Muat{" "}
                    {adminMissing
                      .map(
                        (id) =>
                          spatial.layers.find((l) => l.id === id)?.label ?? id,
                      )
                      .join(" & ")}
                  </button>
                )}
                {desa && !spatial.states[desa.id] && (
                  <button
                    type="button"
                    onClick={() => spatial.preload(desa.id)}
                  >
                    Muat desa (
                    {(desa.size / 1048576).toFixed(1).replace(".", ",")} MB)
                  </button>
                )}
              </div>
            )}
            <div className="pl-foot">
              <span>Panah untuk memilih</span>
              <span>Enter untuk membuka</span>
              <span>Esc untuk menutup</span>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
