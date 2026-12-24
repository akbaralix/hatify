/** O'yinchilar joylashuvi: kichik guruh bitta halqada, kattasi — bir nechta halqada. */
const SPACING = 1.8;
const ROOMY_SPACING = 2.15; // oz o'yinchida keng turishadi: ismlar va yuzlar to'silmaydi
const RING_GAP = 1.95;
const MIN_RADIUS = 2.1;
const MAX_RINGS = 3;
const SAMPLES = 240;
/** Chuqurlik bo'yicha masofa ekranda qisqarib ko'rinadi — yon tomondagilar siyrakroq turadi. */
const DEPTH_WEIGHT = 0.72;

/** Ellips bo'ylab "ekrandagi" uzunlik: [0..SAMPLES] to'plangan masofa. */
function perimeter(r, stretch) {
  const sums = [0];
  for (let i = 1; i <= SAMPLES; i++) {
    const a = ((i - 1) / SAMPLES) * Math.PI * 2;
    const b = (i / SAMPLES) * Math.PI * 2;
    const dx = (Math.sin(b) - Math.sin(a)) * r * stretch;
    const dz = (Math.cos(b) - Math.cos(a)) * r * DEPTH_WEIGHT;
    sums.push(sums[i - 1] + Math.hypot(dx, dz));
  }
  return sums;
}

/**
 * n ta o'rin: { slots: [{x, z}], radius }. Birinchi o'rin — kameraga eng yaqini (z musbat).
 * `stretch` — keng ekranda maydon yon tomonga cho'ziladi (1 — aylana).
 */
export function arenaLayout(n, stretch = 1) {
  if (n <= 0) return { slots: [], radius: MIN_RADIUS };
  if (n === 1) return { slots: [{ x: 0, z: 0 }], radius: 1.2 };

  const spacing = n <= 12 ? ROOMY_SPACING : SPACING;
  const capacity = (r) => Math.max(1, Math.floor(perimeter(r, stretch)[SAMPLES] / spacing));
  let outer = MIN_RADIUS;
  let rings;
  for (;;) {
    rings = [];
    // Ikkinchi halqa faqat bitta halqa juda kattalashib ketganda ochiladi
    for (let i = 0; i < MAX_RINGS && outer - i * RING_GAP >= MIN_RADIUS && (i === 0 || n > 14); i++) {
      const r = outer - i * RING_GAP;
      rings.push({ r, capacity: capacity(r) });
    }
    if (rings.reduce((sum, ring) => sum + ring.capacity, 0) >= n) break;
    outer += 0.1;
  }

  const total = rings.reduce((sum, ring) => sum + ring.capacity, 0);
  const slots = [];
  let left = n;
  rings.forEach((ring, index) => {
    const count = index === rings.length - 1 ? left : Math.min(left, Math.round((n * ring.capacity) / total));
    left -= count;
    const sums = perimeter(ring.r, stretch);
    let k = 0;
    for (let i = 0; i < count; i++) {
      const at = ((i + (index % 2) * 0.5) / count) * sums[SAMPLES];
      while (sums[k + 1] < at) k++;
      const a = ((k + (at - sums[k]) / (sums[k + 1] - sums[k])) / SAMPLES) * Math.PI * 2;
      slots.push({ x: Math.sin(a) * ring.r * stretch, z: Math.cos(a) * ring.r });
    }
  });
  return { slots, radius: outer };
}
