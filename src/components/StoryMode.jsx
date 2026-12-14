/* ==========================================================================
   Mode cerita "Jelajahi Rote": 7 langkah singkat. Setiap langkah menyalakan
   layer yang relevan, menggeser peta, dan menulis kalimat yang DIHITUNG dari
   data yang dimuat. Saat cerita ditutup, tampilan layer dikembalikan.
   ========================================================================== */
import { useEffect, useMemo, useRef, useState } from "react";
import { useStrata, fitBbox } from "../state/StrataContext.jsx";
import { findLayer } from "../lib/quicklook.js";
import {
  areaOfFeature,
  bboxOfFeature,
  lengthOfFeature,
} from "../lib/featureRef.js";
import { bboxUnion, formatArea, formatDistance } from "../lib/geo.js";
import { featureTitle } from "../lib/layerCatalog.js";
import { isRecordedZero } from "../lib/insights.js";
import { STUDY_AREA } from "../config/appConfig.js";
import { Icon, ICONS } from "./MiniCharts.jsx";
import { isTypingTarget, modalOpen } from "../lib/keys.js";
import "./story.css";

const nf = (n) => n.toLocaleString("id-ID");
const prop = (f, key) => {
  const p = f.properties ?? {};
  const k = Object.keys(p).find((x) => x.toUpperCase() === key);
  return k ? p[k] : undefined;
};
const num = (v) =>
  typeof v === "number"
    ? v
    : Number.parseFloat(String(v ?? "").replace(",", ".")) || 0;
// Satu langkah yang datanya ganjil (layer kosong, kolom hilang) tidak boleh merusak seluruh cerita
const safe = (fn) => {
  try {
    return fn();
  } catch (err) {
    console.error("Teks langkah cerita gagal disusun:", err);
    return "Data untuk langkah ini tidak lengkap, jadi ringkasannya tidak dapat disusun.";
  }
};
const bboxAll = (features) =>
  features.reduce((b, f) => bboxUnion(b, bboxOfFeature(f)), null);

function buildSteps({ spatial, wells, blocks, sites }) {
  const L = (re) => findLayer(spatial, re);
  const studi = L(/wilayah-studi/),
    pulau = L(/pulau-js/),
    kab = L(/kabupaten/),
    kec = L(/kecamatan-js/);
  const edu = L(/pendidikan/),
    bahasa = L(/bahasa/);
  const z4 = L(/4-nmi/),
    z12 = L(/12-nmi/),
    fish = L(/jelajah-nelayan/),
    cage = L(/keramba/);
  const ids = (...xs) => xs.filter((x) => x.exists).map((x) => x.layer.id);
  const wait = "Memuat data untuk langkah ini…";
  const active = wells.filter((w) => w.status === "active").length;
  const dummy = blocks.filter((b) => b.properties?.is_dummy).length;

  return [
    {
      key: "studi",
      title: "Wilayah studi",
      layers: ids(studi, pulau),
      core: { block: false, wells: false },
      text: safe(() => {
        if (!pulau.ready) return wait;
        if (!pulau.features.length)
          return `${STUDY_AREA}. Layer pulau tidak berisi objek.`;
        const big = [...pulau.features].sort(
          (a, b) => areaOfFeature(b) - areaOfFeature(a),
        );
        const rote = big.find((f) =>
          /rote/i.test(featureTitle(f.properties, "admin")),
        );
        const focus = rote
          ? `${featureTitle(rote.properties, "admin")} seluas sekitar ${formatArea(areaOfFeature(rote))}`
          : `yang terluas ${featureTitle(big[0].properties, "admin")} (${formatArea(areaOfFeature(big[0]))})`;
        return `${STUDY_AREA}. Layer pulau memuat ${nf(big.length)} pulau; ${focus}. Garis putus-putus menandai batas wilayah studi.`;
      }),
    },
    {
      key: "admin",
      title: "Konteks administrasi",
      layers: ids(kab, kec),
      core: { block: false, wells: false },
      text: safe(() => {
        if (!kec.ready) return wait;
        if (!kec.features.length) return "Layer kecamatan tidak berisi objek.";
        const byKab = new Map();
        kec.features.forEach((f) => {
          const k = String(prop(f, "WADMKK") ?? "Tidak tercantum");
          byKab.set(k, (byKab.get(k) ?? 0) + 1);
        });
        return `Terdapat ${nf(kec.features.length)} kecamatan: ${[...byKab].map(([k, n]) => `${nf(n)} di Kabupaten ${k}`).join(", ")}. Label kecamatan muncul saat Anda memperbesar peta.`;
      }),
    },
    {
      key: "edu",
      title: "Pendidikan",
      layers: ids(edu),
      core: { block: false, wells: false },
      text: safe(() => {
        if (!edu.ready) return wait;
        const f = edu.features;
        if (!f.length) return "Layer pendidikan tidak berisi objek.";
        const stu = (x) =>
          num(prop(x, "MURID_SD")) +
          num(prop(x, "MURID_SLTP")) +
          num(prop(x, "MURID_SLTA"));
        const top = [...f].sort((a, b) => stu(b) - stu(a))[0];
        const none = f
          .filter((x) => isRecordedZero(prop(x, "SLTA")))
          .map((x) => featureTitle(x.properties, "education"));
        return `Data pendidikan tersedia per kecamatan: ${nf(f.reduce((s, x) => s + num(prop(x, "SD")) + num(prop(x, "SLTP")) + num(prop(x, "SLTA")), 0))} sekolah dan ${nf(f.reduce((s, x) => s + stu(x), 0))} murid. Murid terbanyak di ${featureTitle(top.properties, "education")}.${none.length ? ` Tanpa SLTA: ${none.join(", ")}.` : ""}`;
      }),
    },
    {
      key: "bahasa",
      title: "Bahasa",
      layers: ids(bahasa),
      core: { block: false, wells: false },
      text: safe(() => {
        if (!bahasa.ready) return wait;
        const map = new Map();
        bahasa.features.forEach((f) => {
          const b = prop(f, "BAHASA");
          if (!b) return;
          if (!map.has(b)) map.set(b, []);
          const a = prop(f, "WADMKC");
          if (a) map.get(b).push(String(a));
        });
        if (!map.size)
          return "Layer bahasa tidak memiliki kolom BAHASA yang terbaca.";
        const parts = [...map].map(([b, a]) =>
          a.length
            ? `${b} (${a.slice(0, 3).join(", ")}${a.length > 3 ? ", …" : ""})`
            : b,
        );
        return `${nf(map.size)} bahasa tercatat. ${parts.slice(0, 4).join("; ")}. Warna peta menunjukkan wilayah sebaran, bukan jumlah penutur.`;
      }),
    },
    {
      key: "fish",
      title: "Aktivitas perikanan",
      layers: ids(z12, z4, fish, cage),
      core: { block: false, wells: false },
      text: safe(() => {
        if (!fish.ready && !z4.ready) return wait;
        const parts = [];
        if (fish.ready && fish.features.length) {
          const lens = fish.features.map((f) => lengthOfFeature(f));
          parts.push(
            `${nf(fish.features.length)} rute nelayan semi modern dengan panjang total ${formatDistance(lens.reduce((a, b) => a + b, 0))}`,
          );
        }
        if (z4.ready)
          parts.push(
            `zona jangkauan nelayan kecil 4 mil laut seluas ${formatArea(z4.features.reduce((s, f) => s + areaOfFeature(f), 0))}`,
          );
        if (cage.ready)
          parts.push(`${nf(cage.features.length)} perkiraan lokasi keramba`);
        return `Peta memperlihatkan ${parts.join(", ")}. Rute bersifat indikatif, bukan jejak GPS.`;
      }),
    },
    {
      key: "migas",
      title: "Konteks migas",
      layers: ids(kec),
      core: { block: true, wells: true },
      bbox: bboxAll(blocks),
      text: `Data inti memuat ${nf(blocks.length - dummy)} blok kerja${dummy ? ` dan ${nf(dummy)} blok dummy` : ""}, ${nf(sites.length)} site, dan ${nf(wells.length)} sumur (${nf(active)} produktif). Klik blok untuk masuk ke site dan sumur. Aplikasi tidak menampilkan cadangan atau potensi migas.`,
    },
    {
      key: "explore",
      title: "Jelajahi sendiri",
      layers: [],
      keep: true,
      core: { block: true, wells: true },
      text: "Nyalakan layer per tema di tab Layer, klik objek untuk detail, pakai tab Analisis untuk buffer dan jarak, atau tekan Ctrl K untuk mencari desa, pelabuhan, atau sumur.",
    },
  ];
}

export default function StoryMode({ wells, blocks, sites, core }) {
  const ctx = useStrata();
  const spatial = ctx?.spatial;
  const [step, setStep] = useState(0);
  const snapshot = useRef(null);
  const fitted = useRef(-1);
  const open = Boolean(ctx?.story);
  const setStory = ctx?.setStory;

  const steps = useMemo(
    () => (open ? buildSteps({ spatial, wells, blocks, sites }) : []),
    [open, spatial?.states, spatial?.layers, wells, blocks, sites],
  ); // eslint-disable-line react-hooks/exhaustive-deps
  const cur = steps[step];

  // Simpan tampilan saat cerita dibuka; kembalikan saat ditutup
  useEffect(() => {
    if (open) {
      snapshot.current = {
        visible: { ...spatial.visible },
        core: { ...core.layers },
      };
      setStep(0);
      fitted.current = -1;
      ctx.clearSelection();
      return undefined;
    }
    if (snapshot.current) {
      spatial.setVisibleMap(snapshot.current.visible);
      core.set(snapshot.current.core);
      snapshot.current = null;
    }
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Terapkan layer langkah
  useEffect(() => {
    if (!open || !cur) return;
    if (!cur.keep)
      spatial.setVisibleMap(
        Object.fromEntries(
          spatial.layers.map((l) => [l.id, cur.layers.includes(l.id)]),
        ),
      );
    core.set((prev) => ({ ...prev, ...cur.core }));
    fitted.current = -1;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, step]);

  // Geser peta setelah data langkah siap (sekali per langkah)
  useEffect(() => {
    if (!open || !cur || fitted.current === step) return;
    if (cur.bbox) {
      fitted.current = step;
      fitBbox(cur.bbox, { maxZoom: 11 });
      return;
    }
    if (!cur.layers.length) return;
    const ready = cur.layers.filter(
      (id) => spatial.states[id]?.status === "ready",
    );
    if (
      ready.length <
      cur.layers.filter((id) => spatial.states[id]?.status !== "error").length
    )
      return;
    const bb = ready.reduce(
      (b, id) =>
        bboxUnion(b, bboxAll(spatial.states[id].data.geojson.features)),
      null,
    );
    if (bb) {
      fitted.current = step;
      fitBbox(bb, { maxZoom: 11, padding: [40, 40] });
    }
  }, [open, step, cur, spatial?.states]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (isTypingTarget(e.target) || e.defaultPrevented || modalOpen()) return;
      if (e.key === "ArrowRight") setStep((s) => Math.min(s + 1, 6));
      else if (e.key === "ArrowLeft") setStep((s) => Math.max(s - 1, 0));
      else if (
        e.key === "Escape" &&
        !document.querySelector(".is-measuring, .is-picking, .leaflet-popup")
      ) {
        e.preventDefault();
        setStory(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, setStory]);

  if (!open || !cur) return null;
  const last = step === steps.length - 1;

  return (
    <section className="st-card" aria-label="Jelajahi Rote" aria-live="polite">
      <div className="st-top">
        <span className="st-kicker">Jelajahi Rote</span>
        <button
          type="button"
          className="st-x"
          onClick={() => ctx.setStory(false)}
          aria-label="Tutup cerita"
        >
          <Icon d={ICONS.close} size={14} />
        </button>
      </div>
      <ol className="st-progress" aria-label="Langkah">
        {steps.map((s, i) => (
          <li key={s.key}>
            <button
              type="button"
              className={i === step ? "on" : i < step ? "done" : ""}
              aria-current={i === step ? "step" : undefined}
              onClick={() => setStep(i)}
              title={s.title}
            >
              <span className="sr-only">{s.title}</span>
            </button>
          </li>
        ))}
      </ol>
      <h3>
        <span className="st-n">{step + 1}</span>
        {cur.title}
      </h3>
      <p>{cur.text}</p>
      <div className="st-nav">
        <button
          type="button"
          onClick={() => setStep((s) => Math.max(0, s - 1))}
          disabled={step === 0}
        >
          Sebelumnya
        </button>
        {last ? (
          <button
            type="button"
            className="st-go"
            onClick={() => ctx.setStory(false)}
          >
            Selesai
          </button>
        ) : (
          <button
            type="button"
            className="st-go"
            onClick={() => setStep((s) => s + 1)}
          >
            Berikutnya
          </button>
        )}
      </div>
      <small className="st-keys">
        Panah kiri/kanan untuk berpindah, Esc untuk keluar
      </small>
    </section>
  );
}
