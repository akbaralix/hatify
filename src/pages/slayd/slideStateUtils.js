export function getActiveSlideIndexAfterDelete(
  currentIndex,
  deletedIndex,
  nextLength,
) {
  if (!Number.isFinite(nextLength) || nextLength <= 0) return 0;
  const safeCurrent = Math.max(0, Number(currentIndex) || 0);
  const safeDeleted = Math.max(0, Number(deletedIndex) || 0);

  if (safeCurrent === safeDeleted) {
    return Math.min(safeDeleted, nextLength - 1);
  }
  if (safeCurrent > safeDeleted) {
    return Math.min(Math.max(0, safeCurrent - 1), nextLength - 1);
  }
  return Math.min(safeCurrent, nextLength - 1);
}

export function buildDeckSyncSignature(title, themeId, serializedSlides) {
  return JSON.stringify({
    title: typeof title === "string" ? title : "",
    themeId: typeof themeId === "string" ? themeId : "",
    slides: Array.isArray(serializedSlides) ? serializedSlides : [],
  });
}
