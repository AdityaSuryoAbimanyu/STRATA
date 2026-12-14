/* ==========================================================================
   Fakta Quicklook: angka ringkas + pengamatan deterministik untuk pembaca awam.
   Semua angka dihitung dari data yang dimuat; bila data belum dimuat, fakta
   tersebut ditandai "belum dimuat", bukan ditebak.
   ========================================================================== */
import { areaOfFeature, bboxOfFeature, lengthOfFeature } from "./featureRef.js";
import { featureTitle } from "./layerCatalog.js";
import { isRecordedZero } from "./insights.js";
import {
  bboxIntersects,
  formatArea,
  formatDistance,
  geometriesIntersect,
  overlapArea,
} from "./geo.js";

const nf = (n, d = 0) =>
  n.toLocaleString("id-ID", { maximumFractionDigits: d });
const sumBy = (arr, fn) => arr.reduce((s, x) => s + (fn(x) || 0), 0);
const prop = (f, key) => {
  const p = f.properties ?? {};
  const k = Object.keys(p).find((x) => x.toUpperCase() === key);
  return k ? p[k] : undefined;
};
const num = (v) =>
  typeof v === "number"
    ? v
    : Number.parseFloat(String(v ?? "").replace(",", ".")) || 0;

// Layer yang dimuat untuk Quicklook (kecil–sedang; desa 10 MB tidak termasuk)
export const QUICKLOOK_PATTERNS = [
  /wilayah-studi/,
  /pulau-js/,
  /kabupaten/,
  /kecamatan-js/,
  /pendidikan/,
  /bahasa/,
  /pelabuhan/,
  /bandara/,
  /puskesmas|rumah-sakit/,
  /jalur-pelayaran/,
  /jelajah-nelayan/,
  /keramba/,
  /dilindungi/,
];
export function quicklookLayerIds(spatial) {
  return spatial.layers
    .filter((l) => QUICKLOOK_PATTERNS.some((re) => re.test(l.id)))
    .map((l) => l.id);
}

export function findLayer(spatial, re) {
  const layer = spatial.layers.find((l) => re.test(l.id));
  if (!layer) return { layer: null, features: [], ready: false, exists: false };
  const st = spatial.states[layer.id];
  const ready = st?.status === "ready";
  return {
    layer,
    features: ready ? st.data.geojson.features : [],
    ready,
    exists: true,
    status: st?.status ?? "idle",
  };
}

export function quicklookFacts({ spatial, wells, blocks, sites }) {
  const L = {
    studi: findLayer(spatial, /wilayah-studi/),
    pulau: findLayer(spatial, /pulau-js/),
    kab: findLayer(spatial, /kabupaten/),
    kec: findLayer(spatial, /kecamatan-js/),
    edu: findLayer(spatial, /pendidikan/),
    bahasa: findLayer(spatial, /bahasa/),
    port: findLayer(spatial, /pelabuhan/),
    air: findLayer(spatial, /bandara/),
    health: findLayer(spatial, /puskesmas|rumah-sakit/),
    ship: findLayer(spatial, /jalur-pelayaran/),
    fish: findLayer(spatial, /jelajah-nelayan/),
    cage: findLayer(spatial, /keramba/),
    prot: findLayer(spatial, /dilindungi/),
  };
  const cards = [];
  const insights = [];

  /* ---- Wilayah ---- */
  if (L.pulau.ready && L.pulau.features.length) {
    // Utamakan Pulau Rote (wilayah fokus); bila tidak ada nama Rote, pakai pulau terluas
    const rote = L.pulau.features.filter((f) =>
      /rote/i.test(featureTitle(f.properties, "admin")),
    );
    const pool = rote.length ? rote : L.pulau.features;
    const biggest = [...pool].sort(
      (a, b) => areaOfFeature(b) - areaOfFeature(a),
    )[0];
    cards.push({
      key: "area",
      label: rote.length ? "Luas daratan" : "Daratan terbesar",
      value: formatArea(areaOfFeature(biggest)),
      sub: featureTitle(biggest.properties, "admin"),
    });
  } else if (L.studi.ready && L.studi.features.length) {
    cards.push({
      key: "area",
      label: "Wilayah studi",
      value: formatArea(sumBy(L.studi.features, areaOfFeature)),
      sub: "luas batas analisis",
    });
  } else
    cards.push({
      key: "area",
      label: "Luas wilayah",
      missing: [L.pulau.layer?.id ?? L.studi.layer?.id].filter(Boolean),
    });

  if (L.kec.ready) {
    const kabs = new Set(
      L.kec.features.map((f) => prop(f, "WADMKK")).filter(Boolean),
    );
    cards.push({
      key: "admin",
      label: "Kecamatan",
      value: nf(L.kec.features.length),
      sub: kabs.size ? `dalam ${nf(kabs.size)} kabupaten` : "",
    });
  } else
    cards.push({
      key: "admin",
      label: "Kecamatan",
      missing: [L.kec.layer?.id].filter(Boolean),
    });

  /* ---- Migas (data inti, selalu dimuat) ---- */
  const active = wells.filter((w) => w.status === "active").length;
  const dummy = blocks.filter((b) => b.properties?.is_dummy).length;
  cards.push({
    key: "wells",
    label: "Sumur",
    value: nf(wells.length),
    sub: `${nf(active)} produktif, ${nf(wells.length - active)} kering`,
  });
  cards.push({
    key: "blocks",
    label: "Blok kerja",
    value: nf(blocks.length - dummy),
    sub: `${nf(sites.length)} site${dummy ? `, ${nf(dummy)} blok dummy` : ""}`,
  });
  if (wells.length) {
    insights.push({
      id: "wells",
      text: `${nf(active)} dari ${nf(wells.length)} sumur (${nf((active / wells.length) * 100)}%) berstatus produktif.`,
      calc: "Hitung status pada wells.geojson.",
      note: "Status sumur berasal dari data; aplikasi tidak memperkirakan cadangan atau potensi migas.",
    });
    const years = wells
      .map((w) => Number(String(w.spudDate ?? "").slice(0, 4)))
      .filter((y) => y > 1900);
    if (years.length)
      cards.push({
        key: "update",
        label: "Tajak sumur terbaru",
        value: String(Math.max(...years)),
        sub: `paling awal ${Math.min(...years)}`,
      });
  }

  /* ---- Pendidikan ---- */
  if (L.edu.ready && L.edu.features.length) {
    const f = L.edu.features;
    const sd = sumBy(f, (x) => num(prop(x, "SD"))),
      sltp = sumBy(f, (x) => num(prop(x, "SLTP"))),
      slta = sumBy(f, (x) => num(prop(x, "SLTA")));
    const students = (x) =>
      num(prop(x, "MURID_SD")) +
      num(prop(x, "MURID_SLTP")) +
      num(prop(x, "MURID_SLTA"));
    const totalStu = sumBy(f, students);
    cards.push({
      key: "edu",
      label: "Sekolah",
      value: nf(sd + sltp + slta),
      sub: `${nf(sd)} SD, ${nf(sltp)} SLTP, ${nf(slta)} SLTA`,
    });
    if (totalStu > 0) {
      const top = [...f].sort((a, b) => students(b) - students(a))[0];
      insights.push({
        id: "edu-top",
        text: `Kecamatan ${featureTitle(top.properties, "education")} mencatat murid terbanyak: ${nf(students(top))} dari ${nf(totalStu)} murid (${nf((students(top) / totalStu) * 100)}%).`,
        calc: "Jumlah MURID_SD + MURID_SLTP + MURID_SLTA per kecamatan.",
        note: "Jumlah murid dipengaruhi jumlah penduduk; ini bukan ukuran mutu pendidikan.",
      });
    }
    const noSlta = f.filter((x) => isRecordedZero(prop(x, "SLTA")));
    if (noSlta.length)
      insights.push({
        id: "edu-slta",
        tone: "caution",
        text: `${nf(noSlta.length)} kecamatan tercatat tanpa SLTA: ${noSlta
          .map((x) => featureTitle(x.properties, "education"))
          .slice(0, 5)
          .join(", ")}.`,
        calc: "Kecamatan dengan nilai kolom SLTA = 0.",
        note: "Data per kecamatan tidak memuat lokasi sekolah, jadi jarak ke SLTA terdekat tidak dapat dihitung.",
      });
  } else
    cards.push({
      key: "edu",
      label: "Sekolah",
      missing: [L.edu.layer?.id].filter(Boolean),
    });

  /* ---- Infrastruktur ---- */
  if (L.port.ready || L.air.ready || L.health.ready) {
    const parts = [];
    if (L.port.ready) parts.push(`${nf(L.port.features.length)} pelabuhan`);
    if (L.air.ready) parts.push(`${nf(L.air.features.length)} bandara`);
    if (L.health.ready) parts.push(`${nf(L.health.features.length)} faskes`);
    cards.push({
      key: "infra",
      label: "Infrastruktur",
      value: nf(
        (L.port.features.length || 0) +
          (L.air.features.length || 0) +
          (L.health.features.length || 0),
      ),
      sub: parts.join(", "),
    });
  } else
    cards.push({
      key: "infra",
      label: "Infrastruktur",
      missing: [L.port, L.air, L.health]
        .map((x) => x.layer?.id)
        .filter(Boolean),
    });
  if (L.health.ready && L.health.features.length) {
    const byType = new Map();
    L.health.features.forEach((x) => {
      const t = String(prop(x, "JENIS") ?? "Tidak tercantum");
      byType.set(t, (byType.get(t) ?? 0) + 1);
    });
    insights.push({
      id: "health",
      text: `Fasilitas kesehatan yang dipetakan: ${[...byType]
        .sort((a, b) => b[1] - a[1])
        .map(([t, n]) => `${nf(n)} ${t.toLowerCase()}`)
        .join(", ")}.`,
      calc: "Hitung objek per nilai kolom JENIS pada layer fasilitas kesehatan.",
      note: "Hanya fasilitas yang ada di data; jumlah tenaga kesehatan ada di layer kesehatan per kecamatan.",
    });
  }

  /* ---- Perikanan ---- */
  if (L.fish.ready && L.fish.features.length) {
    const lens = L.fish.features
      .map((x) => ({ f: x, len: lengthOfFeature(x) }))
      .sort((a, b) => b.len - a.len);
    const total = sumBy(lens, (x) => x.len);
    cards.push({
      key: "fish",
      label: "Rute nelayan",
      value: nf(lens.length),
      sub: `total ${formatDistance(total)}`,
    });
    insights.push({
      id: "fish",
      text: `Rute nelayan semi modern terpanjang adalah ${featureTitle(lens[0].f.properties, "fishing")} (${formatDistance(lens[0].len)}) dari ${nf(lens.length)} rute yang dipetakan.`,
      calc: "Panjang geodesik tiap garis (haversine per ruas).",
      note: "Garis rute bersifat indikatif; panjang garis bukan jarak tempuh aktual kapal.",
    });
  } else
    cards.push({
      key: "fish",
      label: "Rute nelayan",
      missing: [L.fish.layer?.id].filter(Boolean),
    });

  /* ---- Bahasa ---- */
  if (L.bahasa.ready && L.bahasa.features.length) {
    const map = new Map();
    L.bahasa.features.forEach((x) => {
      const b = prop(x, "BAHASA");
      if (!b) return;
      const area = prop(x, "WADMKC");
      if (!map.has(b)) map.set(b, new Set());
      if (area) map.get(b).add(String(area));
    });
    if (map.size) {
      cards.push({
        key: "lang",
        label: "Bahasa tercatat",
        value: nf(map.size),
        sub:
          [...map.keys()].slice(0, 3).join(", ") + (map.size > 3 ? ", …" : ""),
      });
      const [lang, areas] = [...map].sort((a, b) => b[1].size - a[1].size)[0];
      insights.push({
        id: "lang",
        text: areas.size
          ? `Bahasa ${lang} tercatat pada wilayah paling banyak: ${[...areas].slice(0, 4).join(", ")}${areas.size > 4 ? `, dan ${nf(areas.size - 4)} lainnya` : ""}.`
          : `${nf(map.size)} bahasa daerah tercatat pada layer bahasa.`,
        calc: "Kelompokkan poligon menurut kolom BAHASA lalu hitung wilayah (kolom WADMKC) yang berbeda.",
        note: "Menunjukkan sebaran wilayah tercatat, bukan jumlah penutur atau dominasi bahasa.",
      });
    }
  } else
    cards.push({
      key: "lang",
      label: "Bahasa tercatat",
      missing: [L.bahasa.layer?.id].filter(Boolean),
    });

  /* ---- Lingkungan x migas ---- */
  if (L.prot.ready && L.prot.features.length && blocks.length) {
    const hits = [];
    blocks.forEach((b) => {
      if (!b.geometry) return;
      const bb = bboxOfFeature(b);
      L.prot.features.forEach((p) => {
        if (!bboxIntersects(bb, bboxOfFeature(p))) return; // prapenyaringan murah
        if (geometriesIntersect(b.geometry, p.geometry))
          hits.push({ b, p, m2: overlapArea(b.geometry, p.geometry, 60).m2 });
      });
    });
    insights.push(
      hits.length
        ? {
            id: "prot",
            tone: "caution",
            text: `${nf(new Set(hits.map((h) => h.b)).size)} blok kerja beririsan dengan kawasan lindung: ${hits
              .slice(0, 3)
              .map(
                (h) =>
                  `${h.b.properties?.name ?? "blok"} dengan ${featureTitle(h.p.properties, "environment")} (≈ ${formatArea(h.m2)})`,
              )
              .join("; ")}.`,
            calc: "Uji irisan geometri blok kerja dengan poligon kawasan lindung; luas irisan diperkirakan dengan sampling grid.",
            note: "Irisan menunjukkan tumpang-tindih ruang saja, bukan pelanggaran atau dampak.",
          }
        : {
            id: "prot",
            text: `Tidak ada blok kerja yang beririsan dengan ${nf(L.prot.features.length)} kawasan lindung yang dimuat.`,
            calc: "Uji irisan geometri blok kerja dengan poligon kawasan lindung.",
            note: "Hanya untuk kawasan yang ada di layer daerah dilindungi.",
          },
    );
  }

  const loadedIds = quicklookLayerIds(spatial).filter(
    (id) => spatial.states[id]?.status === "ready",
  );
  return {
    cards,
    insights,
    layers: L,
    loaded: loadedIds.length,
    wanted: quicklookLayerIds(spatial).length,
  };
}
