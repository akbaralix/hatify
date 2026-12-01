import { getAuthToken, clearAuthSession } from "../utils/authSession.js";
import { frontendEnv } from "../config/env.js";
import {
  normalizeApiError,
  shouldSuppressApiConsoleError,
} from "./apiError.js";

const API_BASE_URL = frontendEnv.apiUrl;

/**
 * Universal fetch wrapper to handle JSON requests, token headers, and error parsing
 */
export async function apiClient(endpoint, options = {}) {
  const token = getAuthToken();

  const headers = {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...options.headers,
  };

  const config = {
    credentials: "include",
    ...options,
    headers,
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
  } catch (error) {
    const normalizedError = normalizeApiError(error);
    if (!shouldSuppressApiConsoleError(normalizedError)) {
      console.error(`API Error [${endpoint}]:`, normalizedError);
    }
    throw normalizedError;
  }
}

export default apiClient;
