import { useState } from "react";

// Panel penanda tampilan peta (disimpan di localStorage lewat hooks/useBookmarks.js)
export default function MapBookmarks({
  items,
  onAdd,
  onFly,
  onRemove,
  onClose,
  onFocusInput,
  onBlurInput,
}) {
  const [name, setName] = useState("");
  const submit = () => {
    onAdd(name);
    setName("");
  };

  return (
    <section className="mt-pop" aria-label="Penanda tampilan">
      <header>
        <strong>Penanda tampilan</strong>
        <button type="button" aria-label="Tutup" onClick={onClose}>
          ×
        </button>
      </header>
      <div className="mt-pop-add">
        <input
          value={name}
          maxLength={40}
          placeholder="Nama untuk tampilan saat ini"
          aria-label="Nama penanda"
          onChange={(e) => setName(e.target.value)}
          onFocus={onFocusInput}
          onBlur={onBlurInput}
          onKeyDown={(e) => {
            if (e.key === "Enter") submit();
          }}
        />
        <button type="button" onClick={submit}>
          Simpan
        </button>
      </div>
      {items.length ? (
        <ul>
          {items.map((b) => (
            <li key={b.id}>
              <button
                type="button"
                className="mt-pop-go"
                onClick={() => onFly(b)}
              >
                <strong>{b.name}</strong>
                <small>
                  {b.lat.toFixed(4)}, {b.lng.toFixed(4)}, zoom {b.zoom}
                </small>
              </button>
              <button
                type="button"
                className="mt-pop-del"
                aria-label={`Hapus ${b.name}`}
                onClick={() => onRemove(b.id)}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-pop-empty">
          Belum ada penanda. Simpan tampilan peta untuk kembali ke sana kapan
          saja.
        </p>
      )}
    </section>
  );
}
