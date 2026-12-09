import { apiClient } from "./apiClient.js";
import { shouldSuppressApiConsoleError } from "./apiError.js";

/**
 * Admin Telegram bot orqali joylagan sayt bildirishnomalari (yangilari birinchi)
 * va joriy foydalanuvchining "o'qilgan" chegarasi (bazada saqlanadi).
 */
export async function getNotifications() {
  try {
    const res = await apiClient("/api/notifications", { method: "GET" });
    return {
      notifications: Array.isArray(res?.notifications) ? res.notifications : [],
      seenAt: typeof res?.seenAt === "string" ? res.seenAt : null,
    };
  } catch (err) {
    if (!shouldSuppressApiConsoleError(err)) {
      console.error("getNotifications error:", err);
    }
    return { notifications: [], seenAt: null };
  }
}

/** Ko'rsatilgan eng yangi e'lon vaqtigacha barchasini o'qilgan deb belgilaydi. */
export async function markNotificationsSeen(seenAt) {
  return apiClient("/api/notifications/seen", {
    method: "POST",
    body: JSON.stringify({ seenAt }),
  });
}
