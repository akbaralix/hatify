import apiClient from "./apiClient.js";

export async function getMySlideDecks() {
  return apiClient("/api/slides");
}

export async function getSlideDeckById(id) {
  return apiClient(`/api/slides/${encodeURIComponent(id)}`);
}

export async function createSlideDeck(data) {
  return apiClient("/api/slides", {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export async function updateSlideDeck(id, data) {
  return apiClient(`/api/slides/${encodeURIComponent(id)}`, {
    method: "PUT",
    body: JSON.stringify(data),
  });
}

export async function deleteSlideDeck(id) {
  return apiClient(`/api/slides/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export async function searchSlideImages(query) {
  return apiClient(
    `/api/slides/images/search?q=${encodeURIComponent(String(query || "").trim())}`,
  );
}
