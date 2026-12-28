/** 0 → "01" ko'rinishidagi ikki xonali tartib raqami. */
export const formatOrdinal = (index) => String(index + 1).padStart(2, "0");

/** 15000 → "15 000" */
export const formatSum = (value) => String(value).replace(/\B(?=(\d{3})+$)/g, "\u00a0");
