/** 0 → "01" ko'rinishidagi ikki xonali tartib raqami. */
export const formatOrdinal = (index) => String(index + 1).padStart(2, "0");
