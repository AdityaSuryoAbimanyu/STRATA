/* =====================================================================
   FUNGSI SUMUR MURNI (dipakai bersama oleh Quicklook dan komponen lain)
   ===================================================================== */

// Segmen kolom bor: kedalaman pada data diperlakukan sebagai batas bawah tiap formasi,
// sisa sampai TD menjadi segmen "TD". Selalu naik monoton dan <= kedalaman total.
export function wellSegments(well) {
  const segments = [];
  let prev = 0;
  [...(well.tops ?? [])]
    .filter(([, depth]) => Number.isFinite(depth))
    .sort((a, b) => a[1] - b[1])
    .forEach(([name, depth]) => {
      const to = Math.min(well.depth, Math.max(prev, depth));
      if (to > prev) segments.push({ name, from: prev, to });
      prev = to;
    });
  if (well.depth > prev)
    segments.push({ name: "TD", from: prev, to: well.depth });
  return segments;
}
