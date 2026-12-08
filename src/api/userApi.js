import { apiClient } from "./apiClient.js";

/**
 * Foydalanuvchi profilini yangilash
 */
export async function updateProfile(data) {
  return await apiClient("/api/auth/profile", {
    method: "PUT",
    body: JSON.stringify(data),
  });
}

/**
 * Username mavjudligini real vaqtda tekshirish
 */
export async function checkUsernameAvailability(username) {
  return await apiClient(
    `/api/auth/check-username/${encodeURIComponent(username)}`,
    {
      method: "GET",
    },
  );
}

/**
 * Profil ma'lumotlarini olish (O'zimniki) — /api/auth/me bilan bir xil so'rov
 */
export { getMe as getUserProfile } from "./authApi.js";

/**
 * Boshqa foydalanuvchi profilini olish (ID yoki username orqali)
 */
export async function getUserProfileById(idOrUsername) {
  return await apiClient(`/api/auth/user/${encodeURIComponent(idOrUsername)}`, {
    method: "GET",
  });
}
