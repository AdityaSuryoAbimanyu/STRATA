import { useEffect, useRef } from "react";

const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
const isVisible = (el) => el.getClientRects().length > 0;

/**
 * Aksesibilitas dialog di satu tempat, sehingga setiap modal tidak perlu mengulanginya:
 * - fokus pindah ke dialog saat dibuka dan kembali ke pemicunya saat ditutup
 * - Tab dan Shift+Tab berputar di dalam dialog
 * - scroll halaman di belakangnya dikunci
 * Penutupan dengan Escape tetap ditangani oleh masing-masing modal.
 */
export default function ModalShell({ children }) {
  const ref = useRef(null);

  useEffect(() => {
    const root = ref.current;
    if (!root) return undefined;
    const dialog =
      root.querySelector('[role="dialog"], [role="alertdialog"]') ?? root;
    const opener = document.activeElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialog.setAttribute("tabindex", "-1");
    dialog.focus({ preventScroll: true });

    const onKey = (e) => {
      if (e.key !== "Tab") return;
      const active = document.activeElement;
      // Fokus ada di lapisan lain (mis. pencarian global): jangan ikut campur
      if (active !== document.body && !root.contains(active)) return;
      const items = [...root.querySelectorAll(FOCUSABLE)].filter(isVisible);
      if (!items.length) {
        e.preventDefault();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      if (
        e.shiftKey &&
        (active === first || active === dialog || active === document.body)
      ) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (active === last || active === document.body)) {
        e.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      if (opener instanceof HTMLElement && document.contains(opener))
        opener.focus({ preventScroll: true });
    };
  }, []);

  return (
    <div ref={ref} className="modal-shell">
      {children}
    </div>
  );
}
