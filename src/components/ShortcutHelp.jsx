import { useEffect } from "react";
import "./quicklook.css";

const KEYS = [
  ["Ctrl K", "Cari lokasi, objek, layer, atau perintah"],
  ["?", "Buka bantuan ini"],
  ["M", "Ukur jarak (klik titik di peta)"],
  ["A", "Ukur luas (klik minimal 3 titik)"],
  ["Backspace", "Hapus titik ukur terakhir"],
  ["Esc", "Tutup panel/dialog, selesai mengukur, atau mundur satu level peta"],
  ["Q", "Buka ringkasan cepat"],
  ["T", "Buka/tutup tabel atribut layer terpilih"],
  ["P", "Mode presentasi"],
  ["Panah kiri/kanan", "Berpindah langkah saat mode cerita"],
];

export default function ShortcutHelp({ onClose }) {
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div
      className="modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Pintasan keyboard"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="modal sc-modal">
        <div className="modal-head">
          <div>
            <h3>Pintasan keyboard</h3>
            <div className="qk-sub">
              Pintasan satu huruf tidak aktif saat Anda mengetik di kolom isian.
            </div>
          </div>
          <button type="button" onClick={onClose}>
            Tutup
          </button>
        </div>
        <dl className="sc-list">
          {KEYS.map(([k, d]) => (
            <div key={k}>
              <dt>
                {k.split(" ").map((x, i) => (
                  <kbd key={i}>{x}</kbd>
                ))}
              </dt>
              <dd>{d}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}
