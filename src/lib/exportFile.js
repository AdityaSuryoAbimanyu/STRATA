/* =====================================================================
   HELPER EKSPOR & UNDUH BERKAS
   ===================================================================== */

/**
 * Mengunduh konten berupa teks sebagai berkas di browser.
 * @param {string} content - Isi teks berkas
 * @param {string} filename - Nama berkas yang diunduh (contoh: "data.json", "report.md")
 * @param {string} [mimeType="text/plain;charset=utf-8"] - Tipe MIME berkas
 */
export function downloadText(
  content,
  filename,
  mimeType = "text/plain;charset=utf-8",
) {
  if (!content) return;

  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = filename || "download.txt";
  document.body.appendChild(link);
  link.click();

  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Mengunduh objek Blob secara langsung.
 * @param {Blob} blob - Data blob yang akan diunduh
 * @param {string} filename - Nama berkas
 */
export function downloadBlob(blob, filename) {
  if (!blob) return;

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = filename || "download";
  document.body.appendChild(link);
  link.click();

  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
