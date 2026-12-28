import { apiClient } from "./apiClient.js";
import { frontendEnv } from "../config/env.js";
import { getAuthToken } from "../utils/authSession.js";
import { normalizeApiError } from "./apiError.js";

const BASE = "/api/reports";

/** O'tkazilgan o'yinlar, eng yangisidan. `before` — oldingi sahifadagi nextBefore. */
export function listGameReports({ before, signal } = {}) {
  return apiClient(before ? `${BASE}?before=${encodeURIComponent(before)}` : BASE, { signal });
}

export function getGameReport(id, { signal } = {}) {
  return apiClient(`${BASE}/${encodeURIComponent(id)}`, { signal });
}

/** Excel faylini blob ko'rinishida oladi (Pro). */
export async function fetchReportExcel(id) {
  const token = getAuthToken();
  let res;
  try {
    res = await fetch(`${frontendEnv.apiUrl}${BASE}/${encodeURIComponent(id)}/excel`, {
      credentials: "include",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
  } catch (err) {
    throw normalizeApiError(err);
  }
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    const err = new Error(data.error || "Hisobotni yuklab bo'lmadi");
    err.status = res.status;
    err.code = data.code || "";
    throw err;
  }
  return res.blob();
}
