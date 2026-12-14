/* Grafik kecil yang dipakai bersama (manajer layer, panel detail, analisis, Quicklook).
   Batang horizontal: tanda tipis, ujung membulat, angka memakai warna teks (bukan warna seri),
   setiap batang adalah tombol (target >= 28px) sehingga grafik bisa dipakai sebagai filter. */
import "./charts.css";

const nf = (n, d = 0) =>
  n.toLocaleString("id-ID", { maximumFractionDigits: d });

export function MiniBars({
  rows,
  color = "var(--accent)",
  selected = [],
  onPick,
  valueLabel = (r) => nf(r.count),
  label = "Grafik batang",
  max,
}) {
  const top = max ?? Math.max(1, ...rows.map((r) => r.count));
  const anySel = selected.length > 0;
  return (
    <ul className="ch-bars" aria-label={label}>
      {rows.map((r) => {
        const on = selected.includes(r.value);
        const pct = Math.max(1.5, (r.count / top) * 100);
        const content = (
          <>
            <span className="ch-name" title={r.value}>
              {r.value}
            </span>
            <span className="ch-track" aria-hidden="true">
              <b
                style={{
                  width: `${pct}%`,
                  background: r.other ? "var(--ink-mute)" : color,
                }}
              />
            </span>
            <span className="ch-val">{valueLabel(r)}</span>
          </>
        );
        return (
          <li
            key={r.value}
            className={`${on ? "on" : ""}${anySel && !on ? " dim" : ""}`}
          >
            {onPick && !r.other ? (
              <button
                type="button"
                aria-pressed={on}
                title={
                  on ? `Hapus ${r.value} dari filter` : `Saring: ${r.value}`
                }
                onClick={() => onPick(r.value)}
              >
                {content}
              </button>
            ) : (
              <div>{content}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

// Satu batang bertumpuk (komposisi), dengan legenda tekstual di bawahnya
export function StackBar({ parts, label }) {
  const total = parts.reduce((s, p) => s + p.value, 0) || 1;
  return (
    <div className="ch-stack-wrap">
      <div className="ch-stack" role="img" aria-label={label}>
        {parts
          .filter((p) => p.value > 0)
          .map((p) => (
            <span
              key={p.label}
              style={{ flexGrow: p.value, background: p.color }}
              title={`${p.label}: ${nf(p.value)}`}
            />
          ))}
      </div>
      <ul className="ch-stack-key">
        {parts.map((p) => (
          <li key={p.label}>
            <i style={{ background: p.color }} />
            {p.label}
            <b>{nf(p.value)}</b>
            <span>{nf((p.value / total) * 100, 0)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// Kartu angka ringkas
export function Stat({ label, value, sub, tone }) {
  return (
    <div className={`ch-stat${tone ? ` ${tone}` : ""}`}>
      <small>{label}</small>
      <strong>{value}</strong>
      {sub && <span>{sub}</span>}
    </div>
  );
}

// Wawasan: observasi + cara hitung + batas tafsir (bisa dibuka)
export function InsightList({ items, compact }) {
  if (!items?.length) return null;
  return (
    <ul className={`ix-insights${compact ? " compact" : ""}`}>
      {items.map((it) => (
        <li key={it.id} className={it.tone === "caution" ? "caution" : ""}>
          <p>{it.text}</p>
          {(it.calc || it.note) && (
            <details>
              <summary>Cara hitung</summary>
              {it.calc && (
                <p>
                  <b>Perhitungan.</b> {it.calc}
                </p>
              )}
              {it.note && (
                <p>
                  <b>Tafsiran.</b> {it.note}
                </p>
              )}
            </details>
          )}
        </li>
      ))}
    </ul>
  );
}

export function Icon({ d, size = 16 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={d} />
    </svg>
  );
}

export const ICONS = {
  zoom: "M7 12.5a5.5 5.5 0 1 0 0-11 5.5 5.5 0 0 0 0 11zM14.5 14.5 11 11M5 7h4M7 5v4",
  table: "M2 3h12v10H2zM2 6.5h12M2 10h12M6 3v10",
  info: "M8 14.5a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM8 7.5v4M8 5v.01",
  filter: "M2 3h12L9.5 8.5V13l-3 1.5v-6z",
  close: "M4 4l8 8M12 4l-8 8",
  download: "M8 2v8.5M4.5 7 8 10.5 11.5 7M2.5 13.5h11",
  target:
    "M8 14.5a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2",
  nearby:
    "M8 14.5A6.5 6.5 0 1 1 14.5 8M8 11a3 3 0 1 1 3-3M8 8l5.5-5.5M10.5 2.5h3v3",
  region: "M2.5 4 6 2.5l4 1.5 3.5-1.5V12L10 13.5 6 12l-3.5 1.5z",
  copy: "M5.5 5.5h8v8h-8zM2.5 10.5v-8h8",
  link: "M6.5 9.5l3-3M7 4.5l1-1a2.8 2.8 0 0 1 4 4l-1 1M9 11.5l-1 1a2.8 2.8 0 0 1-4-4l1-1",
  play: "M4.5 2.5v11l9-5.5z",
  present: "M1.5 2.5h13v8.5h-13zM8 11v3M5 14.5h6",
  help: "M8 14.5a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM6.2 6.2a1.9 1.9 0 0 1 3.7.6c0 1.3-1.9 1.6-1.9 2.9M8 11.5v.01",
  layers:
    "M8 1.5 14.5 5 8 8.5 1.5 5zM1.5 8 8 11.5 14.5 8M1.5 11 8 14.5 14.5 11",
  chart: "M2 14h12M4 11V7M7 11V4M10 11V8M13 11V5",
  spark:
    "M8 1.5v3M8 11.5v3M1.5 8h3M11.5 8h3M3.4 3.4l2.1 2.1M10.5 10.5l2.1 2.1M3.4 12.6l2.1-2.1M10.5 5.5l2.1-2.1",
  measure:
    "M2 11.5 11.5 2 14 4.5 4.5 14zM5 8l1.5 1.5M7.5 5.5 9 7M10 3.5 11 4.5",
  caret: "M4 6l4 4 4-4",
  plus: "M8 3v10M3 8h10",
  trash: "M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.7 9h5.6l.7-9",
  check: "M3 8.5l3 3 7-7",
  globe:
    "M8 14.5a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM1.5 8h13M8 1.5c1.8 1.8 2.6 4 2.6 6.5S9.8 12.7 8 14.5C6.2 12.7 5.4 10.5 5.4 8S6.2 3.3 8 1.5z",
  book: "M2.5 3c2-.8 3.8-.6 5.5.5 1.7-1.1 3.5-1.3 5.5-.5v10c-2-.8-3.8-.6-5.5.5-1.7-1.1-3.5-1.3-5.5-.5zM8 3.5v10",
};
