/* Bantuan keyboard bersama untuk pintasan global. */

// Hanya isian teks yang "menelan" huruf. Checkbox, switch, dan slider tidak,
// jadi pintasan satu huruf tetap jalan setelah menyalakan layer dengan keyboard.
const TEXT_INPUT =
  /^(text|search|number|email|url|tel|password|date|time|datetime-local|month|week)$/i;
export function isTypingTarget(target) {
  if (!target) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName ?? "";
  if (/^(textarea|select)$/i.test(tag)) return true;
  if (/^input$/i.test(tag)) return TEXT_INPUT.test(target.type || "text");
  return false;
}

// Ada dialog modal (Quicklook, Tentang, palet, dsb.) yang sedang terbuka?
export const modalOpen = () =>
  Boolean(document.querySelector('[aria-modal="true"]'));
