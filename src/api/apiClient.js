import { getAuthToken, clearAuthSession } from "../utils/authSession.js";
import { frontendEnv } from "../config/env.js";
import {
  normalizeApiError,
  shouldSuppressApiConsoleError,
} from "./apiError.js";

const API_BASE_URL = frontendEnv.apiUrl;

/**
 * So'rov shundan uzoq javobsiz qolsa uziladi. Aks holda sekin/uzilgan mobil tarmoqda fetch
 * daqiqalab "osilib", sahifa cheksiz yuklanish holatida qotib qolardi. Qiymat serverning
 * "uyqudan uyg'onishi" (cold start) ga ham yetadigan darajada katta.
 */
export const DEFAULT_API_TIMEOUT_MS = 45000;

/** Tashqi signal (masalan, React Query) va timeout'ni bitta AbortSignal ga birlashtiradi. */
function createRequestSignal(externalSignal, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    const err = new Error("So'rov vaqti tugadi");
    err.name = "TimeoutError";
    controller.abort(err);
  }, timeoutMs);
  const onExternalAbort = () => controller.abort(externalSignal.reason);
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort(externalSignal.reason);
    else externalSignal.addEventListener("abort", onExternalAbort, { once: true });
  }
  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timer);
      externalSignal?.removeEventListener?.("abort", onExternalAbort);
    },
  };
}

/**
 * Universal fetch wrapper to handle JSON requests, token headers, and error parsing.
 * options.timeoutMs — so'rov uchun maksimal kutish (standart DEFAULT_API_TIMEOUT_MS).
 */
export async function apiClient(endpoint, options = {}) {
  const token = getAuthToken();
  const { timeoutMs = DEFAULT_API_TIMEOUT_MS, signal: externalSignal, ...fetchOptions } =
    options;

  const headers = {
    // GET so'rovlarda tana yo'q — Content-Type keraksiz
    ...(fetchOptions.body !== undefined ? { "Content-Type": "application/json" } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...fetchOptions.headers,
  };

  const { signal, cleanup } = createRequestSignal(externalSignal, timeoutMs);
  const config = {
    credentials: "include",
    ...fetchOptions,
    headers,
    signal,
  };

  const url = endpoint.startsWith("http")
    ? endpoint
    : `${API_BASE_URL}${endpoint}`;

  try {
    const response = await fetch(url, config);

    // If 401 Unauthorized, clear stale session cleanly so SPA router updates
    if (response.status === 401) {
      if (
        token &&
        getAuthToken() === token &&
        !endpoint.includes("/auth/telegram")
      ) {
        clearAuthSession();
      }
    }

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      const apiErr = new Error(
        data.error ||
          data.message ||
          `Server xatoligi yuz berdi (${response.status})`,
      );
      apiErr.status = response.status;
      apiErr.code = data.code || "";
      apiErr.offline = Boolean(data.offline || response.status === 503);
      apiErr.data = data;
      throw apiErr;
    }

    return data;
  } catch (rawError) {
    // Timeout bo'lsa fetch AbortError beradi — foydalanuvchiga tushunarli xabar
    const error =
      signal.aborted && signal.reason?.name === "TimeoutError" ? signal.reason : rawError;
    const normalizedError = normalizeApiError(error);
    if (!shouldSuppressApiConsoleError(normalizedError)) {
      console.error(`API Error [${endpoint}]:`, normalizedError);
    }
    throw normalizedError;
  } finally {
    cleanup();
  }
}

export default apiClient;
