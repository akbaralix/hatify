import apiClient from "./apiClient.js";

// ===================== QUIZ GAME CRUD =====================

export async function createQuizGame(data) {
  return apiClient("/api/quiz", { method: "POST", body: JSON.stringify(data) });
}

export async function generateAiQuizQuestions(data) {
  return apiClient("/api/quiz/ai/generate", {
    method: "POST",
    body: JSON.stringify(data),
    // Server Gemini'ni 90 s gacha kutadi (PDF bilan) + yuklash vaqti
    timeoutMs: 150000,
  });
}

export async function generateAiSlides(data) {
  return apiClient("/api/quiz/ai/slides", {
    method: "POST",
    body: JSON.stringify(data),
    timeoutMs: 150000,
  });
}

export async function getMyQuizGames() {
  return apiClient("/api/quiz/my");
}

export async function getPublicQuizGames(params = {}) {
  const searchParams = new URLSearchParams();
  if (params.q && params.q.trim()) {
    searchParams.set("q", params.q.trim());
  }
  if (params.mode && params.mode !== "all") {
    searchParams.set("mode", params.mode);
  }
  if (params.host) {
    searchParams.set("host", String(params.host));
  }
  const qs = searchParams.toString();
  return apiClient(`/api/quiz/public${qs ? `?${qs}` : ""}`);
}

/** Hatify to'plami: { games, total, page, hasMore }. */
export async function getLibraryQuizzes(params = {}, { signal } = {}) {
  const searchParams = new URLSearchParams();
  for (const [name, value] of Object.entries(params)) {
    if (value) searchParams.set(name, String(value));
  }
  const qs = searchParams.toString();
  return apiClient(`/api/quiz/library${qs ? `?${qs}` : ""}`, { signal });
}

/** To'plamdagi daraja, fan va sinflar: { groups: [{ level, subject, grade, count }] }. */
export async function getLibraryFilters() {
  return apiClient("/api/quiz/library/filters");
}

/** To'plam viktorinasidan o'ziga nusxa oladi: { quizId }. */
export async function copyLibraryQuiz(id) {
  return apiClient(`/api/quiz/${id}/copy`, { method: "POST" });
}

export async function getQuizGameById(id) {
  return apiClient(`/api/quiz/${id}`);
}

export async function updateQuizGame(id, data) {
  return apiClient(`/api/quiz/${id}`, { method: "PUT", body: JSON.stringify(data) });
}

export async function toggleQuizVisibility(id, isPublic) {
  return apiClient(`/api/quiz/${id}/visibility`, {
    method: "PATCH",
    body: JSON.stringify({ isPublic }),
  });
}

export async function deleteQuizGame(id) {
  return apiClient(`/api/quiz/${id}`, { method: "DELETE" });
}

// ===================== GAME SESSION =====================

/**
 * previousSessionId — tugagan o'yin ekranidan boshlanganda: oldingi o'yinchilar
 * PIN kiritmasdan yangi o'yinga o'tadi.
 */
export async function createGameSession(quizId, { previousSessionId, settings } = {}) {
  const body = {
    ...(previousSessionId ? { previousSessionId: String(previousSessionId) } : {}),
    // Tasodifiy savolli viktorina uchun: { questionCount, timeLimit, points }
    ...(settings ? { settings } : {}),
  };
  return apiClient(`/api/quiz/${quizId}/session`, {
    method: "POST",
    ...(Object.keys(body).length > 0 ? { body: JSON.stringify(body) } : {}),
  });
}

/** Hostning yakunlanmagan o'yini: { session: { sessionId, quizId } | null }. */
export async function getActiveHostSession() {
  return apiClient("/api/quiz/session/active");
}

export async function joinByPin(pin) {
  return apiClient(`/api/quiz/join/${encodeURIComponent(pin)}`);
}

export async function endGameSession(sessionId) {
  return apiClient(`/api/quiz/session/${sessionId}/end`, { method: "POST" });
}
