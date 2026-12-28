/** 0 → "01" ko'rinishidagi ikki xonali tartib raqami. */
export const formatOrdinal = (index) => String(index + 1).padStart(2, "0");

/** 15000 → "15 000" */
export const formatSum = (value) => String(value).replace(/\B(?=(\d{3})+$)/g, "\u00a0");

/** "28.12.2026, 21:40" (Toshkent vaqti) */
export const formatDateTime = (value) =>
  value
    ? new Date(value).toLocaleString("ru-RU", {
        timeZone: "Asia/Tashkent",
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "";
