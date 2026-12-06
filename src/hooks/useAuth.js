import { useSyncExternalStore } from "react";
import {
  getAuthToken,
  getAuthUserSnapshot,
  subscribeAuthToken,
  subscribeAuthUser,
} from "../utils/authSession.js";

/** Joriy JWT token (login/logout bo'lganda avtomatik qayta render qiladi). */
export function useAuthToken() {
  return useSyncExternalStore(subscribeAuthToken, getAuthToken, () => null);
}

/** Saqlangan foydalanuvchi obyekti (profil yangilanganda avtomatik yangilanadi). */
export function useAuthUser() {
  return useSyncExternalStore(subscribeAuthUser, getAuthUserSnapshot, () => null);
}
