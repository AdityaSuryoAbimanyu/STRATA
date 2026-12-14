/* =====================================================================
   HELPER SALIN KE CLIPBOARD
   ===================================================================== */

/**
 * Menyalin teks ke clipboard pengguna.
 * @param {string} text - Teks yang ingin disalin
 * @returns {Promise<boolean>} Status berhasil/gagal
 */
export async function copyText(text) {
  if (!text) return false;

  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }

    // Fallback untuk browser lama atau koneksi HTTP non-secure
    const textArea = document.createElement("textarea");
    textArea.value = text;
    textArea.style.position = "fixed";
    textArea.style.left = "-999999px";
    textArea.style.top = "-999999px";
    document.body.appendChild(textArea);
    textArea.focus();
    textArea.select();

    const successful = document.execCommand("copy");
    document.body.removeChild(textArea);
    return successful;
  } catch (err) {
    console.error("Gagal menyalin teks ke clipboard:", err);
    return false;
  }
}
