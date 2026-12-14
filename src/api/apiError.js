const NETWORK_ERROR_MSG_RE =
  /failed to fetch|networkerror|load failed|fetch failed|network request failed|err_connection|econnrefused/i;

function isOfflineOrNetworkError(error) {
  if (!error) return false;
  if (error.offline || error?.data?.offline) return true;
  if (error.status === 503) return true;
  if (error.name === "AbortError" || error.name === "TimeoutError") return true;
  if (error.name === "TypeError") return true;
  const msg = typeof error.message === "string" ? error.message : "";
  return NETWORK_ERROR_MSG_RE.test(msg);
}

export function shouldSuppressApiConsoleError(error) {
  if (!error) return false;
  if (error.status === 401) return true;
  return isOfflineOrNetworkError(error);
}

export function normalizeApiError(error) {
  if (error && typeof error.status === "number") {
    if (error?.data?.offline && !error.offline) {
      error.offline = true;
    }
    return error;
  }

  if (isOfflineOrNetworkError(error)) {
    const isTimeout = error?.name === "TimeoutError";
    const normalized = new Error(
      isTimeout ? "Server javob bermadi. Internetni tekshirib, qayta urinib ko'ring" : "Server bilan aloqa yo'q",
    );
    normalized.name = error?.name === "AbortError" ? "AbortError" : isTimeout ? "TimeoutError" : "OfflineError";
    normalized.status = 503;
    normalized.offline = true;
    normalized.isNetworkError = true;
    normalized.cause = error;
    normalized.data = {
      ...(error?.data || {}),
      offline: true,
      message: "Server bilan aloqa yo'q",
    };
    return normalized;
  }

  return error;
}
