/* ==========================================================================
   Status peta yang bisa dibagikan lewat URL (hash, tidak mengirim apa pun ke server).
   Contoh: #@-10.69000,123.14000,9z&b=gelap&l=pendidikan-namori,bahasa-namori&c=b,w&sel=pelabuhan-namori:3
     @lat,lng,zoom  pusat & zoom      b  peta dasar
     l  layer data yang tampil        c  layer inti (b=blok, w=sumur, u=lahan)
     sel layer:index objek terpilih
   ========================================================================== */
const CORE = { b: "block", w: "wells", u: "landuse" };
const CORE_KEY = Object.fromEntries(
  Object.entries(CORE).map(([k, v]) => [v, k]),
);
const ID = /^[\w.-]{1,80}$/;

export function parseHash(hash) {
  const out = {};
  const text = String(hash ?? "").replace(/^#/, "");
  if (!text) return out;
  text.split("&").forEach((part) => {
    const at = /^@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?),(\d+(?:\.\d+)?)z$/.exec(
      part,
    );
    if (at) {
      const [lat, lng, zoom] = at.slice(1).map(Number);
      if (
        Math.abs(lat) <= 90 &&
        Math.abs(lng) <= 180 &&
        zoom >= 0 &&
        zoom <= 22
      )
        out.view = { center: [lat, lng], zoom };
      return;
    }
    const eq = part.indexOf("=");
    if (eq < 0) return;
    const key = part.slice(0, eq);
    const value = decodeURIComponent(part.slice(eq + 1));
    if (key === "b" && ID.test(value)) out.basemap = value;
    else if (key === "l")
      out.layers = value.split(",").filter((id) => ID.test(id));
    else if (key === "c")
      out.core = Object.fromEntries(
        Object.values(CORE).map((name) => [
          name,
          value.split(",").includes(CORE_KEY[name]),
        ]),
      );
    else if (key === "sel") {
      const m = /^([\w.-]{1,80}):(\d{1,7})$/.exec(value);
      if (m) out.selection = { layerId: m[1], index: Number(m[2]) };
    }
  });
  return out;
}

export function buildHash({ view, basemap, layers, core, selection }) {
  const parts = [];
  if (view)
    parts.push(
      `@${view.center[0].toFixed(5)},${view.center[1].toFixed(5)},${Math.round(view.zoom * 100) / 100}z`,
    );
  if (basemap) parts.push(`b=${basemap}`);
  if (layers?.length) parts.push(`l=${layers.join(",")}`);
  if (core)
    parts.push(
      `c=${Object.entries(core)
        .filter(([, on]) => on)
        .map(([name]) => CORE_KEY[name])
        .filter(Boolean)
        .join(",")}`,
    );
  if (selection) parts.push(`sel=${selection.layerId}:${selection.index}`);
  return `#${parts.join("&")}`;
}
