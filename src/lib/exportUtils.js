import { toast } from "./toast.js";

function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  toast(`Berkas ${filename} diunduh`, "success");
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const csvCell = (v) => {
  const s = String(v ?? "");
  return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

// Kolom formasi satu sumur: formasi, dari, sampai, tebal (meter)
export function downloadWellCsv(well, segments) {
  const rows = [
    ["sumur", "formasi", "dari_m", "sampai_m", "tebal_m"],
    ...segments.map((s) => [well.id, s.name, s.from, s.to, s.to - s.from]),
  ];
  const text = rows.map((r) => r.map(csvCell).join(",")).join("\n");
  download(
    new Blob(["\uFEFF", text], { type: "text/csv;charset=utf-8" }),
    `${well.id}-formasi.csv`,
  );
}

// Serialisasi <svg> penampang (termasuk warna dari CSS) menjadi berkas SVG atau PNG
export function downloadSvg(svg, name, format = "svg") {
  const clone = svg.cloneNode(true);
  const root = getComputedStyle(document.documentElement);
  const vars = ["--bg", "--ink", "--ink-dim", "--ink-mute", "--line"]
    .map((v) => `${v}:${root.getPropertyValue(v)}`)
    .join(";");
  const [, , w, h] = svg.getAttribute("viewBox").split(" ").map(Number);
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  clone.setAttribute("width", w);
  clone.setAttribute("height", h);
  clone.setAttribute(
    "style",
    `${vars};background:#0f1a17;font-family:sans-serif`,
  );
  const css = [...document.styleSheets]
    .flatMap((s) => {
      try {
        return [...s.cssRules];
      } catch {
        return [];
      }
    })
    .filter((r) => r.cssText.includes(".cs-"))
    .map((r) => r.cssText)
    .join("\n");
  const style = document.createElementNS("http://www.w3.org/2000/svg", "style");
  style.textContent = css;
  clone.prepend(style);
  const xml = new XMLSerializer().serializeToString(clone);
  if (format === "svg")
    return download(new Blob([xml], { type: "image/svg+xml" }), `${name}.svg`);

  const img = new Image();
  img.onload = () => {
    const canvas = document.createElement("canvas");
    canvas.width = w * 2;
    canvas.height = h * 2;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#0f1a17";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((b) => download(b, `${name}.png`));
  };
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`;
}
