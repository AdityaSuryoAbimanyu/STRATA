import { useState } from "react";
import { APP_TITLE, STUDY_AREA } from "../config/appConfig.js";
import "./polish.css";

const KEY = "strata:welcome-v2";
const seen = () => {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
};
const remember = () => {
  try {
    localStorage.setItem(KEY, "1");
  } catch {
    /* penyimpanan diblokir */
  }
};

// Sambutan kunjungan pertama: tiga tingkat pemakaian. Hanya muncul sekali per peramban.
// onOpenDialog menerima kunci aksi App (quicklook, story, explorer, ...).
export default function WelcomeCard({ spatial, onOpenDialog }) {
  const [open, setOpen] = useState(() => !seen() && !window.location.hash);
  if (!open) return null;

  const close = () => {
    remember();
    setOpen(false);
  };
  const go = (key) => {
    close();
    onOpenDialog(key);
  };

  return (
    <div
      className="modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Selamat datang"
    >
      <div className="modal wc-box">
        <h3>Selamat datang di {APP_TITLE}</h3>
        <p className="wc-lead">
          Platform informasi geospasial {STUDY_AREA}: migas, pendidikan,
          perikanan, bahasa, administrasi, dan infrastruktur dalam satu peta.
          Data dimuat saat diperlukan supaya halaman tetap cepat (
          {spatial.layers.length || "beberapa"} dataset tersedia).
        </p>
        <ol className="wc-steps">
          <li>
            <b>Lihat ringkasan.</b> Angka kunci dan pengamatan penting dalam
            beberapa detik, tanpa istilah GIS.
          </li>
          <li>
            <b>Jelajahi.</b> Nyalakan layer per tema, klik objek untuk detail,
            tekan <kbd>Ctrl</kbd> <kbd>K</kbd> untuk mencari desa, pelabuhan,
            atau sumur.
          </li>
          <li>
            <b>Analisis.</b> Buffer, objek terdekat, hitung per wilayah, dan
            tumpang-tindih di tab Analisis. Tekan <kbd>?</kbd> untuk semua
            pintasan.
          </li>
        </ol>
        <div className="wc-actions">
          <button type="button" onClick={() => go("story")}>
            Jelajahi Rote (7 langkah)
          </button>
          <button type="button" onClick={() => go("quicklook")}>
            Lihat ringkasan
          </button>
          <button type="button" className="wc-go" onClick={close}>
            Mulai menjelajah
          </button>
        </div>
      </div>
    </div>
  );
}
