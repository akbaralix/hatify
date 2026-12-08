/** Gorizontal scroll konteynerining markaziga eng yaqin turgan bolaning indeksi. */
export function findCenteredChildIndex(container, childSelector) {
  const containerCenter = container.scrollLeft + container.offsetWidth / 2;
  let closestIndex = 0;
  let minDistance = Infinity;

  container.querySelectorAll(childSelector).forEach((child, index) => {
    const childCenter = child.offsetLeft + child.offsetWidth / 2;
    const distance = Math.abs(containerCenter - childCenter);
    if (distance < minDistance) {
      minDistance = distance;
      closestIndex = index;
    }
  });

  return closestIndex;
}
