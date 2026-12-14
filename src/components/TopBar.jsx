/* ==========================================================================
   Header ringkas: merek, navigasi (Peta, Ringkasan, Analitik, Data, Tentang),
   pencarian universal (Ctrl K), utilitas (Cerita, Presentasi, Bagikan, Bantuan),
   tombol menu ponsel. Daftar dialog analitik diatur di config/appConfig.js.
   Props tetap sama dengan versi lama; aksi baru dikirim lewat onAction(key).
   ========================================================================== */
import { useEffect, useRef, useState } from "react";
import CommandPalette from "./CommandPalette.jsx";
import { Icon, ICONS } from "./MiniCharts.jsx";
import "./polish.css";
import {
  APP_TITLE,
  APP_SUBTITLE,
  TOOLBAR_ACTIONS,
} from "../config/appConfig.js";

function Menu({ label, icon, items, onPick, active }) {
  const [open, setOpen] = useState(false);
  const root = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => {
      if (!root.current?.contains(e.target)) setOpen(false);
    };
    const key = (e) => {
      if (e.key === "Escape") {
        setOpen(false);
        root.current?.querySelector("button")?.focus();
      }
    };
    document.addEventListener("pointerdown", close);
    window.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", close);
      window.removeEventListener("keydown", key);
    };
  }, [open]);
  const onListKey = (e) => {
    const btns = [...root.current.querySelectorAll('[role="menuitem"]')];
    const i = btns.indexOf(document.activeElement);
    if (e.key === "ArrowDown") {
      e.preventDefault();
      btns[(i + 1) % btns.length]?.focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      btns[(i - 1 + btns.length) % btns.length]?.focus();
    }
  };
  return (
    <div className={`tb-menu${open ? " open" : ""}`} ref={root}>
      <button
        type="button"
        className={`tb-nav-btn${active ? " on" : ""}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setOpen(true);
            setTimeout(
              () => root.current?.querySelector('[role="menuitem"]')?.focus(),
              0,
            );
          }
        }}
      >
        {icon && <Icon d={icon} size={15} />}
        {label}
        <span className="tb-caret" aria-hidden="true">
          <Icon d={ICONS.caret} size={11} />
        </span>
      </button>
      {open && (
        <div
          className="tb-pop"
          role="menu"
          aria-label={label}
          onKeyDown={onListKey}
        >
          {items.map((it) => (
            <button
              key={it.key}
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onPick(it.key);
              }}
            >
              <span>{it.label}</span>
              {it.hint && <small>{it.hint}</small>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export default function TopBar({
  wells,
  blocks,
  sites,
  spatial,
  onPick,
  onAction,
  busy,
  mobileOpen,
  onToggleMobile,
  current,
}) {
  const analytics = TOOLBAR_ACTIONS.filter((a) => a.key !== "explorer");
  const dataItems = [
    {
      key: "table",
      label: "Tabel atribut",
      hint: "Baris per objek, tertaut dengan peta",
    },
    ...TOOLBAR_ACTIONS.filter((a) => a.key === "explorer"),
  ];
  return (
    <header className="topbar">
      <div className={`tb-progress${busy ? " on" : ""}`} aria-hidden="true" />

      <div className="brand">
        <div className="mark" />
        <div>
          <h1>{APP_TITLE}</h1>
          <span>{APP_SUBTITLE}</span>
        </div>
      </div>

      <nav className="tb-nav" aria-label="Navigasi utama">
        <button
          type="button"
          className={`tb-nav-btn${!current ? " on" : ""}`}
          aria-current={!current ? "page" : undefined}
          onClick={() => onAction("map")}
        >
          <Icon d={ICONS.globe} size={15} />
          Peta
        </button>
        <button
          type="button"
          className={`tb-nav-btn${current === "quicklook" ? " on" : ""}`}
          onClick={() => onAction("quicklook")}
        >
          <Icon d={ICONS.spark} size={15} />
          Ringkasan
        </button>
        <Menu
          label="Analitik"
          icon={ICONS.chart}
          items={analytics}
          onPick={onAction}
          active={analytics.some((a) => a.key === current)}
        />
        <Menu
          label="Data"
          icon={ICONS.table}
          items={dataItems}
          onPick={onAction}
          active={current === "explorer"}
        />
        <button
          type="button"
          className={`tb-nav-btn${current === "about" ? " on" : ""}`}
          onClick={() => onAction("about")}
        >
          <Icon d={ICONS.book} size={15} />
          Tentang
        </button>
      </nav>

      <CommandPalette
        wells={wells}
        blocks={blocks}
        sites={sites}
        spatial={spatial}
        onPick={onPick}
        onAction={onAction}
      />

      <div className="tb-tools" role="group" aria-label="Utilitas">
        <button
          type="button"
          className="tb-icon"
          onClick={() => onAction("story")}
          title="Jelajahi Rote: cerita 7 langkah"
          aria-label="Mode cerita"
        >
          <Icon d={ICONS.play} />
        </button>
        <button
          type="button"
          className="tb-icon"
          onClick={() => onAction("present")}
          title="Mode presentasi dan cetak (P)"
          aria-label="Mode presentasi"
        >
          <Icon d={ICONS.present} />
        </button>
        <button
          type="button"
          className="tb-icon"
          onClick={() => onAction("share")}
          title="Salin tautan tampilan ini"
          aria-label="Bagikan tautan"
        >
          <Icon d={ICONS.link} />
        </button>
        <button
          type="button"
          className="tb-icon"
          onClick={() => onAction("help")}
          title="Pintasan keyboard (?)"
          aria-label="Bantuan"
        >
          <Icon d={ICONS.help} />
        </button>
      </div>

      <button
        className="mobile-menu-toggle"
        aria-expanded={mobileOpen}
        onClick={onToggleMobile}
      >
        {mobileOpen ? "Tutup" : "Layer"}
      </button>
    </header>
  );
}
