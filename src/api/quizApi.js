import apiClient from "./apiClient.js";

// ===================== QUIZ GAME CRUD =====================

export async function createQuizGame(data) {
  return apiClient("/api/quiz", { method: "POST", body: JSON.stringify(data) });
}

export async function generateAiQuizQuestions(data) {
  return apiClient("/api/quiz/ai/generate", {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export async function generateAiSlides(data) {
  return apiClient("/api/quiz/ai/slides", {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export async function getMyQuizGames() {
  return apiClient("/api/quiz/my");
}

export async function getPublicQuizGames(params = {}) {
  const searchParams = new URLSearchParams();
  if (params.category && params.category !== "Barchasi") {
    searchParams.set("category", params.category);
  }
  if (params.q && params.q.trim()) {
    searchParams.set("q", params.q.trim());
  }
  if (params.mode && params.mode !== "all") {
    searchParams.set("mode", params.mode);
  }
  const qs = searchParams.toString();
  return apiClient(`/api/quiz/public${qs ? `?${qs}` : ""}`);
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

export async function createGameSession(quizId) {
  return apiClient(`/api/quiz/${quizId}/session`, { method: "POST" });
}

export async function joinByPin(pin) {
  return apiClient(`/api/quiz/join/${pin}`);
}

export async function getSessionResults(sessionId) {
  return apiClient(`/api/quiz/session/${sessionId}/results`);
}

export async function endGameSession(sessionId) {
  return apiClient(`/api/quiz/session/${sessionId}/end`, { method: "POST" });
}
