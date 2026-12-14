import { useCallback, useMemo, useState } from "react";
import { classify, listFields } from "../lib/styleBy.js";
import { defaultStyleField } from "../lib/layerCatalog.js";

// Membungkus useSpatialLayers: menambah `spatial.styling` (pilihan kolom warna per layer)
export default function useStyledSpatial(base) {
  const [fields, setFields] = useState({});
  const setField = useCallback(
    (id, field) => setFields((prev) => ({ ...prev, [id]: field || null })),
    [],
  );

  const info = useMemo(() => {
    const out = {};
    base.layers.forEach((layer) => {
      const state = base.states[layer.id];
      if (state?.status !== "ready") return;
      const geojson = state.data.geojson;
      const list = listFields(geojson);
      // undefined = belum pernah dipilih pengguna: pakai kolom bawaan (mis. BAHASA); null = "Satu warna"
      const field =
        fields[layer.id] === undefined
          ? defaultStyleField(layer, list)
          : fields[layer.id];
      out[layer.id] = {
        fields: list,
        field: field ?? "",
        cls: field ? classify(geojson, field) : null,
      };
    });
    return out;
  }, [base.layers, base.states, fields]);

  return useMemo(
    () => ({
      ...base,
      styling: {
        setField,
        fieldOf: (id) => info[id]?.field ?? fields[id] ?? "",
        fieldsOf: (id) => info[id]?.fields ?? [],
        classOf: (id) => info[id]?.cls ?? null,
      },
    }),
    [base, info, fields, setField],
  );
}
