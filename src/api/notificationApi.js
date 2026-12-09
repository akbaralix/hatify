import { apiClient } from "./apiClient.js";
import { shouldSuppressApiConsoleError } from "./apiError.js";

/** Admin Telegram bot orqali joylagan sayt bildirishnomalari (yangilari birinchi). */
export async function getNotifications() {
  try {
    const res = await apiClient("/api/notifications", { method: "GET" });
    return Array.isArray(res?.notifications) ? res.notifications : [];
  } catch (err) {
    if (!shouldSuppressApiConsoleError(err)) {
      console.error("getNotifications error:", err);
    }
    return [];
  }
}
