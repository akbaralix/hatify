/**
 * Hatify toast — Telegram uslubidagi bildirishnomalar ombori.
 *
 * API react-toastify bilan mos (loyihada ishlatilgan qismi):
 *   toast.success(msg, { autoClose })   toast.error(...)   toast.warning(...)
 *   toast.info(...)   toast(msg)   toast.dismiss(id?)
 *
 * Ko'rsatish uchun ilovada bitta <Toaster /> bo'lishi kifoya (App.jsx).
 */

const DEFAULT_DURATION = 3000;
const MAX_VISIBLE = 3;
const LEAVE_MS = 200;

let toasts = [];
let counter = 0;
const listeners = new Set();

function emit() {
  for (const listener of listeners) listener();
}

export function subscribeToasts(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getToasts() {
  return toasts;
}

function resolveDuration(options) {
  if (options?.autoClose === false) return null;
  if (typeof options?.autoClose === "number") return options.autoClose;
  return DEFAULT_DURATION;
}

function show(type, message, options = {}) {
  const duration = resolveDuration(options);
  const explicitId = options.toastId;

  // Xuddi shu xabar allaqachon ko'rinib turgan bo'lsa — takrorlamasdan taymerini yangilaymiz
  const existing = toasts.find(
    (t) =>
      !t.leaving &&
      (explicitId != null
        ? t.id === explicitId
        : t.type === type && t.message === message),
  );

  if (existing) {
    toasts = toasts.map((t) =>
      t === existing
        ? { ...t, type, message, duration, version: t.version + 1 }
        : t,
    );
    emit();
    return existing.id;
  }

  const id = explicitId ?? `toast-${++counter}`;
  const next = [...toasts, { id, type, message, duration, version: 0, leaving: false }];

  // Juda ko'p bo'lsa eng eskilari darhol olib tashlanadi
  const active = next.filter((t) => !t.leaving);
  const overflow = active.length - MAX_VISIBLE;
  const dropIds = new Set(overflow > 0 ? active.slice(0, overflow).map((t) => t.id) : []);
  toasts = next.filter((t) => !dropIds.has(t.id));

  emit();
  return id;
}

/** Toastni yopish (id berilmasa — hammasini). Avval chiqish animatsiyasi, keyin o'chirish. */
function dismiss(id) {
  const targets = toasts.filter((t) => !t.leaving && (id == null || t.id === id));
  if (targets.length === 0) return;

  const ids = new Set(targets.map((t) => t.id));
  toasts = toasts.map((t) => (ids.has(t.id) ? { ...t, leaving: true } : t));
  emit();

  setTimeout(() => {
    toasts = toasts.filter((t) => !(ids.has(t.id) && t.leaving));
    emit();
  }, LEAVE_MS);
}

export const toast = Object.assign(
  (message, options) => show("default", message, options),
  {
    success: (message, options) => show("success", message, options),
    error: (message, options) => show("error", message, options),
    warning: (message, options) => show("warning", message, options),
    info: (message, options) => show("info", message, options),
    dismiss,
  },
);

export default toast;
