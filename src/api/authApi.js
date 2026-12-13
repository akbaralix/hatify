import { apiClient } from "./apiClient.js";
import { frontendEnv } from "../config/env.js";
import { clearAuthSession } from "../utils/authSession.js";

/**
 * 1. Telegram login sessiyasini boshlash (token va bot linkini olish)
 */
export async function initTelegramSession() {
  return await apiClient("/api/auth/telegram/init", {
    method: "POST",
    cache: "no-store",
  });
}

/**
 * 2. Telegram sessiyasini tekshirish (botda kirish tasdiqlanganmi yoki yo'q).
 * secret — init javobidagi, faqat shu brauzerga berilgan maxfiy kalit.
 */
export async function checkTelegramSession(token, secret) {
  return await apiClient("/api/auth/telegram/check", {
    method: "POST",
    cache: "no-store",
    body: JSON.stringify({ token, secret }),
  });
}

/**
 * 2.1 Telegram Mini App ichida avtomatik kirish. initData — Telegram imzolagan qator,
 * server uni bot tokeni bilan tekshiradi.
 */
export async function loginWithTelegramWebApp(initData) {
  return await apiClient("/api/auth/telegram/webapp", {
    method: "POST",
    cache: "no-store",
    body: JSON.stringify({ initData }),
  });
}

/**
 * 3. Yangi foydalanuvchini ro'yxatdan o'tkazish (Steplar to'ldirilgach)
 */
export async function registerTelegramUser({
  token,
  secret,
  telegramId,
  firstName,
  profilePic,
  lastName,
  studyPlace,
  course,
}) {
  return await apiClient("/api/auth/telegram/register", {
    method: "POST",
    body: JSON.stringify({
      token,
      secret,
      telegramId,
      profilePic,
      firstName,
      lastName,
      studyPlace,
      course,
    }),
  });
}

/**
 * Google: server sozlagan Client ID (Google oynasini ochish uchun)
 */
export async function getGoogleAuthConfig() {
  return await apiClient("/api/auth/google/config", {
    method: "GET",
    cache: "no-store",
  });
}

/**
 * Google orqali kirish. accessToken — Google oynasi bergan token, server uni Google'da tekshiradi.
 * Yangi foydalanuvchi bo'lsa { isNewUser, token, secret, googleData } qaytadi.
 */
export async function loginWithGoogle(accessToken) {
  return await apiClient("/api/auth/google", {
    method: "POST",
    cache: "no-store",
    body: JSON.stringify({ accessToken }),
  });
}

/**
 * Google bilan kelgan yangi foydalanuvchini ro'yxatdan o'tkazish
 */
export async function registerGoogleUser({
  token,
  secret,
  firstName,
  lastName,
  profilePic,
  studyPlace,
  course,
}) {
  return await apiClient("/api/auth/google/register", {
    method: "POST",
    body: JSON.stringify({
      token,
      secret,
      firstName,
      lastName,
      profilePic,
      studyPlace,
      course,
    }),
  });
}

/**
 * 4. Tizimdagi foydalanuvchi ma'lumotlarini olish (JWT token orqali)
 */
export async function getMe() {
  return await apiClient("/api/auth/me", {
    method: "GET",
  });
}

const LOGOUT_TIMEOUT_MS = 5000;

/**
 * 5. Tizimdan chiqish.
 * Avval server httpOnly cookie'ni o'chiradi, shundan keyingina lokal sessiya tozalanadi.
 * Aks holda oraliqda ketgan /api/auth/me so'rovi hali o'chirilmagan cookie orqali
 * sessiyani qayta tiklab qo'yardi (chiqishdan keyin yana tizimga kirib qolish xatosi).
 */
export async function logout() {
  try {
    await fetch(`${frontendEnv.apiUrl}/api/auth/logout`, {
      method: "POST",
      credentials: "include",
      cache: "no-store",
      signal: AbortSignal.timeout?.(LOGOUT_TIMEOUT_MS),
    });
  } catch {
    // Tarmoq xatosida ham lokal sessiya baribir tozalanadi
  }
  clearAuthSession();
}
