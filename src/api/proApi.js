import { apiClient } from "./apiClient.js";

/** Pro tarif narxi, limitlar, joriy sarf va obuna holati. */
export function getProStatus({ signal } = {}) {
  return apiClient("/api/pro", { signal });
}

/** Server "bu amal uchun Pro kerak" deb javob berganmi (bepul limit tugagan yoki Pro funksiya). */
export const isProRequired = (err) => err?.code === "PRO_REQUIRED";
