import apiClient from "./apiClient.js";

/** Viktorina savollari bilan "Bomba" xonasini ochadi: { roomId, pin }. */
export async function createBombRoom({ quizId, speed }) {
  return apiClient("/api/bomb/rooms", { method: "POST", body: JSON.stringify({ quizId, speed }) });
}
