import { useEffect, useState } from "react";
import "./polish.css";

// Menampilkan notifikasi dari lib/toast.js (maksimal 4 sekaligus, hilang sendiri)
export default function Toaster() {
  const [items, setItems] = useState([]);

  useEffect(() => {
    const timers = new Set();
    const onToast = (e) => {
      const t = e.detail;
      setItems((cur) => [...cur.slice(-3), t]);
      const timer = setTimeout(
        () => {
          timers.delete(timer);
          setItems((cur) => cur.filter((x) => x.id !== t.id));
        },
        t.type === "error" ? 6000 : 3200,
      );
      timers.add(timer);
    };
    window.addEventListener("strata:toast", onToast);
    return () => {
      window.removeEventListener("strata:toast", onToast);
      timers.forEach(clearTimeout);
    };
  }, []);

  return (
    <div className="toaster" role="status" aria-live="polite">
      {items.map((t) => (
        <div key={t.id} className={`toast ${t.type}`}>
          {t.message}
        </div>
      ))}
    </div>
  );
}
