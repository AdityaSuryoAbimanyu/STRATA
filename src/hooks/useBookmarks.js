/* =====================================================================
   PENANDA TAMPILAN PETA (disimpan di localStorage)
   Setiap penanda: { id, name, lat, lng, zoom, createdAt }
   ===================================================================== */
import { useCallback, useState } from "react";
import { STORAGE_KEYS } from "../config/appConfig.js";

const MAX_ITEMS = 30;
const valid = (b) =>
  b &&
  typeof b.id === "string" &&
  Number.isFinite(b.lat) &&
  Number.isFinite(b.lng) &&
  Number.isFinite(b.zoom);

function load() {
  try {
    const list = JSON.parse(
      localStorage.getItem(STORAGE_KEYS.bookmarks) ?? "[]",
    );
    return Array.isArray(list) ? list.filter(valid) : [];
  } catch {
    return [];
  }
}

export default function useBookmarks() {
  const [items, setItems] = useState(load);

  const persist = useCallback((next) => {
    setItems(next);
    try {
      localStorage.setItem(STORAGE_KEYS.bookmarks, JSON.stringify(next));
    } catch {
      // penyimpanan penuh atau diblokir: penanda tetap ada selama sesi
    }
  }, []);

  const add = useCallback(
    (name, view) => {
      const item = {
        id: `${Date.now()}-${Math.round(Math.random() * 1e4)}`,
        name: String(name).trim().slice(0, 40) || "Tampilan",
        ...view,
        createdAt: Date.now(),
      };
      persist([item, ...items].slice(0, MAX_ITEMS));
    },
    [items, persist],
  );

  const remove = useCallback(
    (id) => persist(items.filter((item) => item.id !== id)),
    [items, persist],
  );

  return { items, add, remove };
}
