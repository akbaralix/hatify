/** Foydalanuvchi tizim sozlamalarida animatsiyalarni kamaytirishni so'raganmi. */
export function prefersReducedMotion() {
  return (
    typeof window !== "undefined" &&
    Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches)
  );
}
