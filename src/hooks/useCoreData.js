/* ==========================================================================
   Memuat data inti (sumur, blok, site). Mengembalikan data + status + reload().
   ========================================================================== */
import { useCallback, useEffect, useState } from "react";
import { DATA_FILES } from "../config/appConfig.js";

async function fetchJson(url, signal) {
  const name = url.split("/").pop();
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`${name}: HTTP ${response.status}`);
  try {
    return await response.json();
  } catch {
    throw new Error(`${name}: isinya bukan JSON yang valid`);
  }
}

// Mengubah GeoJSON sumur menjadi objek datar yang dipakai seluruh komponen
function parseWells(collection) {
  if (!collection.features?.length) {
    throw new Error(
      'wells.geojson terbaca, tetapi "features" kosong atau tidak ada.',
    );
  }
  return collection.features.map((f) => ({
    id: f.properties.id,
    name: f.properties.name,
    status: f.properties.status,
    depth: f.properties.depth,
    spudDate: f.properties.spudDate,
    tops: f.properties.tops ?? [],
    log: f.properties.log ?? [],
    lng: f.geometry.coordinates[0],
    lat: f.geometry.coordinates[1],
  }));
}

export default function useCoreData() {
  const [data, setData] = useState({ wells: [], blocks: [], sites: [] });
  const [status, setStatus] = useState({ loading: true, error: null });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setStatus({ loading: true, error: null });

    Promise.all([
      fetchJson(DATA_FILES.wells, controller.signal),
      fetchJson(DATA_FILES.blocks, controller.signal),
      fetchJson(DATA_FILES.sites, controller.signal),
    ])
      .then(([wellsFC, blocksFC, sitesFC]) => {
        setData({
          wells: parseWells(wellsFC),
          blocks: blocksFC.features ?? [],
          sites: sitesFC.features ?? [],
        });
        setStatus({ loading: false, error: null });
      })
      .catch((error) => {
        if (error.name === "AbortError") return;
        console.error("Gagal memuat data inti:", error);
        setStatus({ loading: false, error: error.message });
      });

    return () => controller.abort();
  }, [attempt]);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  return { ...data, loading: status.loading, error: status.error, reload };
}
