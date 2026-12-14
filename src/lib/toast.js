// Notifikasi ringan: panggil toast('pesan') dari mana saja. Ditampilkan oleh <Toaster />.
export const toast = (message, type = "info") =>
  window.dispatchEvent(
    new CustomEvent("strata:toast", {
      detail: { message, type, id: `${Date.now()}-${Math.random()}` },
    }),
  );
