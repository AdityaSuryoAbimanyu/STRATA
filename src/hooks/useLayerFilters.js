import { useCallback, useMemo, useState } from "react";
import { applyFilter, isActive } from "../lib/filters.js";

/* ==========================================================================
   Membungkus spatial: menambah `spatial.filters`, SATU sumber kebenaran untuk
   filter atribut/wilayah. Peta, tabel atribut, grafik kategori, legenda,
   hitungan, dan wawasan semuanya membaca featuresOf(id).
   ========================================================================== */
export default function useLayerFilters(base) {
  const [specs, setSpecs] = useState({}); // id -> { clauses } | null

  const set = useCallback(
    (id, spec) =>
      setSpecs((prev) => {
        const next = { ...prev };
        if (isActive(spec)) next[id] = spec;
        else delete next[id];
        return next;
      }),
    [],
  );
  const clear = useCallback((id) => set(id, null), [set]);
  const clearAll = useCallback(() => setSpecs({}), []);

  // Fitur hasil filter per layer siap pakai (dihitung ulang hanya saat data/filter berubah)
  const filtered = useMemo(() => {
    const out = {};
    base.layers.forEach((layer) => {
      const st = base.states[layer.id];
      if (st?.status !== "ready") return;
      const all = st.data.geojson.features;
      out[layer.id] = specs[layer.id] ? applyFilter(all, specs[layer.id]) : all;
    });
    return out;
  }, [base.layers, base.states, specs]);

  const filters = useMemo(
    () => ({
      specs,
      specOf: (id) => specs[id] ?? null,
      isActive: (id) => isActive(specs[id]),
      set,
      clear,
      clearAll,
      featuresOf: (id) => filtered[id] ?? [],
      countOf: (id) => filtered[id]?.length ?? 0,
      activeCount: Object.keys(specs).length,
    }),
    [specs, set, clear, clearAll, filtered],
  );

  return useMemo(() => ({ ...base, filters }), [base, filters]);
}
