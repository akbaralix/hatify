import apiClient from "./apiClient.js";
import { normalizeApiError } from "./apiError.js";
import { getAuthToken, clearAuthSession } from "../utils/authSession.js";
import { frontendEnv } from "../config/env.js";

/**
 * Hatify AI Tutor API. Barcha so'rovlar foydalanuvchi tokeni bilan; Gemini kaliti hech qachon
 * brauzerga kelmaydi — ovozli dars uchun server bir martalik, qisqa muddatli token beradi.
 */

const BASE = "/api/ai-tutor/sessions";
const enc = encodeURIComponent;

export function listTutorSessions({ signal } = {}) {
  return apiClient(BASE, { signal });
}

export function createTutorSession(data) {
  return apiClient(BASE, { method: "POST", body: JSON.stringify(data) });
}

export function getTutorSession(id, { signal } = {}) {
  return apiClient(`${BASE}/${enc(id)}`, { signal });
}

export function updateTutorSession(id, data) {
  return apiClient(`${BASE}/${enc(id)}`, { method: "PATCH", body: JSON.stringify(data) });
}

export function deleteTutorSession(id) {
  return apiClient(`${BASE}/${enc(id)}`, { method: "DELETE" });
}

export function getTutorTranscript(id, { signal } = {}) {
  return apiClient(`${BASE}/${enc(id)}/messages`, { signal });
}

export function removeTutorMaterial(id, materialId) {
  return apiClient(`${BASE}/${enc(id)}/materials/${enc(materialId)}`, { method: "DELETE" });
}

export function analyzeTutorSession(id, data = {}) {
  return apiClient(`${BASE}/${enc(id)}/analyze`, { method: "POST", body: JSON.stringify(data) });
}

/** @param {{ resumeHandle?: string, resume?: "stored" }} body */
export function createTutorLiveToken(id, body = {}) {
  return apiClient(`${BASE}/${enc(id)}/live-token`, {
    method: "POST",
    body: JSON.stringify(body),
    timeoutMs: 20000,
  });
}

/**
 * Suhbat matni va dars holatini saqlash. keepalive — sahifa yopilayotganda ham so'rov
 * yetib borishi uchun (brauzer 64 KB gacha ruxsat beradi).
 */
export function saveTutorMessages(id, payload, { keepalive = false } = {}) {
  return apiClient(`${BASE}/${enc(id)}/messages`, {
    method: "POST",
    body: JSON.stringify(payload),
    keepalive,
    timeoutMs: 15000,
  });
}

export function submitTutorAnswer(id, data, { timeoutMs = 30000 } = {}) {
  return apiClient(`${BASE}/${enc(id)}/answers`, {
    method: "POST",
    body: JSON.stringify(data),
    timeoutMs,
  });
}

export function completeTutorSession(id) {
  return apiClient(`${BASE}/${enc(id)}/complete`, { method: "POST", body: "{}", timeoutMs: 90000 });
}

export function restartTutorSession(id) {
  return apiClient(`${BASE}/${enc(id)}/restart`, { method: "POST", body: "{}" });
}

function apiUrl(path) {
  return `${frontendEnv.apiUrl}${path}`;
}

/**
 * Faylni yuklash (yuklanish foizi bilan). fetch() yuklash jarayonini ko'rsata olmaydi,
 * shuning uchun XMLHttpRequest ishlatiladi. Fayl xom bayt sifatida yuboriladi.
 *
 * @returns {{ promise: Promise<object>, abort: () => void }}
 */
export function uploadTutorMaterial(id, file, { onProgress } = {}) {
  const xhr = new XMLHttpRequest();
  const token = getAuthToken();
  const promise = new Promise((resolve, reject) => {
    xhr.open("POST", apiUrl(`${BASE}/${enc(id)}/materials?name=${enc(file.name)}`));
    xhr.withCredentials = true;
    xhr.timeout = 10 * 60 * 1000;
    if (token) xhr.setRequestHeader("Authorization", `Bearer ${token}`);
    xhr.setRequestHeader("Content-Type", "application/octet-stream");
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress?.(Math.min(1, e.loaded / e.total));
    };
    xhr.onload = () => {
      let data = {};
      try {
        data = JSON.parse(xhr.responseText || "{}");
      } catch {
        data = {};
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(data);
        return;
      }
      if (xhr.status === 401 && token && getAuthToken() === token) clearAuthSession();
      const err = new Error(data.error || data.message || `Server xatoligi yuz berdi (${xhr.status})`);
      err.status = xhr.status;
      err.code = data.code || "";
      err.data = data;
      reject(err);
    };
    const fail = (name) => () => {
      const err = new Error(name === "TimeoutError" ? "So'rov vaqti tugadi" : "Failed to fetch");
      err.name = name;
      reject(normalizeApiError(err));
    };
    xhr.onerror = fail("TypeError");
    xhr.ontimeout = fail("TimeoutError");
    xhr.onabort = () => {
      const err = new Error("Yuklash bekor qilindi");
      err.name = "AbortError";
      err.aborted = true;
      reject(err);
    };
    xhr.send(file);
  });
  return { promise, abort: () => xhr.abort() };
}

/** Himoyalangan fayl yoki rasmni (slayd rasmi, asl PDF) avtorizatsiya bilan blob sifatida olish. */
export async function fetchTutorBlob(path, { signal } = {}) {
  const token = getAuthToken();
  const res = await fetch(apiUrl(path), {
    credentials: "include",
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    signal,
  });
  if (!res.ok) {
    const err = new Error(`Faylni olib bo'lmadi (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return res.blob();
}

export function tutorImagePath(sessionId, materialId, imageId) {
  return `${BASE}/${enc(sessionId)}/materials/${enc(materialId)}/images/${enc(imageId)}`;
}

export function tutorFilePath(sessionId, materialId) {
  return `${BASE}/${enc(sessionId)}/materials/${enc(materialId)}/file`;
}
