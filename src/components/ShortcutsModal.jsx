import { useEffect } from "react";
import { SHORTCUTS } from "../config/appConfig.js";

// Daftar pintasan keyboard; isinya diatur di config/appConfig.js (SHORTCUTS)
export default function ShortcutsModal({ onClose }) {
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Pintasan keyboard"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal kb-modal">
        <div className="modal-head">
          <div>
            <h3>Pintasan keyboard</h3>
            <div className="kb-sub">
              Bekerja lebih cepat tanpa menyentuh mouse
            </div>
          </div>
          <button onClick={onClose}>Tutup</button>
        </div>
        <div className="kb-body">
          {SHORTCUTS.map((group) => (
            <section className="kb-group" key={group.group}>
              <h4>{group.group}</h4>
              <dl>
                {group.items.map((item) => (
                  <div key={item.label}>
                    <dt>
                      {item.keys.map((k, i) => (
                        <span key={k}>
                          {i > 0 && <i>+</i>}
                          <kbd>{k}</kbd>
                        </span>
                      ))}
                    </dt>
                    <dd>{item.label}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
