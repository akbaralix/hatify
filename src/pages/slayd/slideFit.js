/** Slayd ichidagi eng kichik masshtab: bundan mayda matn o'qilmaydi. */
const MIN_SCALE = 0.45;

/**
 * Tarkib kartaga sig'masa, kesilmasdan kichraytiriladi. Kichraytirilganda matn kengroq joyga
 * yoyilib qisqaradi, shuning uchun eng katta mos masshtab binar qidiruv bilan topiladi.
 */
export function fitSlideContent(card, fit) {
  fit.style.cssText = "";
  const availW = card.clientWidth;
  const availH = card.clientHeight;
  if (availH <= 0 || availW <= 0 || fit.offsetHeight <= availH + 1) return;

  const box = (scale, height) =>
    `position: absolute; left: 0; top: 0; width: ${availW / scale}px; height: ${height};`;
  const fitsAt = (scale) => {
    fit.style.cssText = box(scale, "auto");
    return fit.offsetHeight * scale <= availH + 0.5;
  };

  let lo = MIN_SCALE;
  let hi = 1;
  for (let step = 0; step < 9; step += 1) {
    const mid = (lo + hi) / 2;
    if (fitsAt(mid)) lo = mid;
    else hi = mid;
  }
  fit.style.cssText = `${box(lo, `${availH / lo}px`)} transform: scale(${lo});`;
}
