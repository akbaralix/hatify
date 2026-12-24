import { createTutorLiveToken } from "../../../../api/aiTutorApi.js";

/**
 * Gemini Live ulanishi (brauzer → Google, to'g'ridan-to'g'ri WebSocket).
 *
 * Xavfsizlik: Gemini API kaliti brauzerga hech qachon kelmaydi. Har bir ulanish uchun server
 * bir martalik (uses: 1), qisqa muddatli "ephemeral" token beradi; tizim ko'rsatmasi, dars
 * materiali va vositalar token ichida qulflangan — brauzer ularni o'zgartira olmaydi.
 *
 * Ishonchlilik:
 *  - Live ulanishi vaqti-vaqti bilan yangilanadi (server goAway yuboradi). Biz uni "jim" lahzada
 *    (ustoz javobi tugagach) session resumption handle bilan yangi ulanishga almashtiramiz —
 *    suhbat konteksti saqlanib qoladi.
 *  - Internet yo'qolsa (networkMonitor.js) ulanish darhol yopiladi va tarmoq qaytishi bilan tiklanadi.
 *  - Ulanish uzilsa: oshib boruvchi kutish bilan qayta ulanish; handle yaroqsiz bo'lsa — yangi
 *    suhbat (server tizim ko'rsatmasiga dars tarixini qo'shadi).
 */

let sdkPromise = null;
function loadSdk() {
  if (!sdkPromise) {
    sdkPromise = import("@google/genai").catch((err) => {
      sdkPromise = null;
      throw err;
    });
  }
  return sdkPromise;
}

/** Dars sahifasi ochilishi bilan SDK ni oldindan yuklab qo'yish (birinchi ulanish tezroq). */
export function preloadLiveSdk() {
  loadSdk().catch(() => {});
}

const RETRY_DELAYS_MS = [600, 1500, 3000, 6000, 10000];
// Dev rejimida ulanish voqealari konsolga yoziladi (production'da o'chiq)
const DEBUG = Boolean(import.meta.env?.DEV);
export function liveDebug(...args) {
  if (DEBUG) console.debug("[ai-tutor]", ...args);
}
const FATAL_HTTP = new Set([400, 401, 403, 404, 409, 413, 429]);

export class LiveClientError extends Error {
  constructor(message, { code = "LIVE_ERROR", fatal = false, status = 0 } = {}) {
    super(message);
    this.name = "LiveClientError";
    this.code = code;
    this.fatal = fatal;
    this.status = status;
  }
}

function parseSeconds(value) {
  if (typeof value === "number") return value;
  const n = parseFloat(String(value || ""));
  return Number.isFinite(n) ? n : 0;
}

/** WebSocket yopilish sababidan tushunarli xato (kvota, noto'g'ri so'rov va h.k.). */
function closeError(event) {
  const reason = String(event?.reason || "");
  // Faqat haqiqiy kvota/tezlik chegarasi ("generate", "operate" kabi so'zlar mos kelmasin)
  if (/quota|resource[_ ]?exhausted|rate[ _-]?limit|too many requests/i.test(reason)) {
    return new LiveClientError("AI xizmati hozir juda band. Bir necha daqiqadan so'ng qayta urinib ko'ring.", {
      code: "LIVE_QUOTA",
      fatal: true,
    });
  }
  if (event?.code === 1008 || event?.code === 1007) {
    return new LiveClientError("Ovozli darsni boshlab bo'lmadi. Sahifani yangilab, qayta urinib ko'ring.", {
      code: "LIVE_REJECTED",
    });
  }
  return new LiveClientError("Ovozli aloqa uzildi.", { code: "LIVE_CLOSED" });
}

/**
 * @param {object} opts
 * @param {string} opts.sessionId
 * @param {(msg: object) => void} opts.onMessage  joriy ulanishdan kelgan har bir xabar
 * @param {(info: { resumed: boolean, reason: "initial"|"rotate"|"recover", midTurn: boolean }) => void} opts.onConnected
 * @param {(status: "connecting"|"reconnecting"|"offline", info: { planned: boolean }) => void} opts.onStatus
 *   planned — jim lahzadagi rejali almashinuv (suhbat uzilmagan)
 * @param {(handle: string) => void} opts.onHandle  yangi resumption handle
 * @param {(err: LiveClientError) => void} opts.onFatal
 * @param {() => Promise<void>} [opts.beforeConnect]  ulanishdan oldin (masalan, suhbat tarixini saqlash)
 */
export function createLiveTutorClient({ sessionId, onMessage, onConnected, onStatus, onHandle, onFatal, beforeConnect }) {
  let current = null; // { session, id, ready }
  let seq = 0;
  let handle = "";
  let destroyed = false;
  let retries = 0;
  let reconnectTimer = 0;
  let rotateTimer = 0;
  let expiryTimer = 0;
  let pendingRotate = false;
  let rotating = false;
  let connecting = false;
  let modelTurnActive = false;
  let handleFailures = 0;
  let lastMessageAt = 0;

  function clearTimers() {
    clearTimeout(reconnectTimer);
    clearTimeout(rotateTimer);
    clearTimeout(expiryTimer);
  }

  function closeCurrent() {
    const conn = current;
    current = null;
    if (!conn) return;
    conn.closing = true;
    try {
      conn.session?.close();
    } catch {
      /* allaqachon yopilgan */
    }
  }

  async function requestToken(mode) {
    const body = handle ? { resumeHandle: handle } : mode === "stored" ? { resume: "stored" } : {};
    try {
      return await createTutorLiveToken(sessionId, body);
    } catch (err) {
      const status = err?.status || 0;
      const fatal = FATAL_HTTP.has(status) || err?.code === "AI_UNAVAILABLE";
      throw new LiveClientError(err?.message || "Ovozli darsni boshlab bo'lmadi.", {
        code: err?.code || "LIVE_TOKEN",
        fatal,
        status,
      });
    }
  }

  /**
   * Bitta ulanish urinishi. setupComplete kelgach resolve bo'ladi.
   * @param {"initial"|"rotate"|"recover"} reason
   */
  async function open(reason, { mode = "handle", midTurn = false } = {}) {
    if (destroyed) return;
    connecting = true;
    const id = ++seq;
    try {
      await beforeConnect?.().catch(() => {});
      const token = await requestToken(mode);
      if (destroyed || id !== seq) return;
      const { GoogleGenAI, Modality } = await loadSdk();
      if (destroyed || id !== seq) return;
      const ai = new GoogleGenAI({ apiKey: token.token, httpOptions: { apiVersion: token.apiVersion || "v1beta" } });
      const resumed = Boolean(token.resumed);

      await waitForSetup(ai, Modality, token, id).catch((err) => {
        err.resumed = resumed;
        throw err;
      });

      if (destroyed) {
        closeCurrent();
        return;
      }
      if (id !== seq) return;
      retries = 0;
      handleFailures = 0;
      modelTurnActive = false;
      pendingRotate = false;
      scheduleExpiryRotation(token.expiresAt);
      onConnected({ resumed, reason, midTurn });
    } catch (err) {
      // Tarmoq yo'qolib, bu urinish bekor qilingan — natijasi ahamiyatsiz
      if (id !== seq) return;
      throw err;
    } finally {
      if (id === seq) connecting = false;
    }
  }

  function waitForSetup(ai, Modality, token, id) {
    return new Promise((resolve, reject) => {
      let settled = false;
      const conn = { id, session: null, ready: false, closing: false };
      const timeout = setTimeout(() => {
        if (settled) return;
        settled = true;
        conn.closing = true;
        try {
          conn.session?.close();
        } catch {
          /* e'tiborsiz */
        }
        reject(new LiveClientError("Ulanish juda uzoq davom etdi.", { code: "LIVE_TIMEOUT" }));
      }, 15000);

      ai.live
        .connect({
          model: token.model,
          config: { responseModalities: [Modality.AUDIO] },
          callbacks: {
            onopen: () => {},
            onmessage: (msg) => {
              if (conn.closing) return;
              if (msg.setupComplete && !conn.ready) {
                if (id !== seq) {
                  conn.closing = true;
                  clearTimeout(timeout);
                  if (!settled) {
                    settled = true;
                    reject(new LiveClientError("Ulanish bekor qilindi.", { code: "LIVE_STALE" }));
                  }
                  try {
                    conn.session?.close();
                  } catch {
                    /* e'tiborsiz */
                  }
                  return;
                }
                conn.ready = true;
                clearTimeout(timeout);
                if (!settled) {
                  settled = true;
                  closeCurrent();
                  current = conn;
                  resolve();
                }
                return;
              }
              if (current !== conn) return;
              handleMessage(msg);
            },
            onerror: () => {},
            onclose: (event) => {
              clearTimeout(timeout);
              if (!conn.closing) liveDebug("close", { code: event?.code, reason: String(event?.reason || "").slice(0, 300), ready: conn.ready });
              if (!settled) {
                settled = true;
                reject(closeError(event));
                return;
              }
              if (conn.closing || current !== conn) return;
              current = null;
              handleUnexpectedClose(event);
            },
          },
        })
        .then((session) => {
          conn.session = session;
          if (settled && current !== conn) {
            try {
              session.close();
            } catch {
              /* e'tiborsiz */
            }
          }
        })
        .catch((err) => {
          clearTimeout(timeout);
          if (settled) return;
          settled = true;
          reject(new LiveClientError(err?.message || "Ulanib bo'lmadi.", { code: "LIVE_CONNECT" }));
        });
    });
  }

  function handleMessage(msg) {
    lastMessageAt = Date.now();
    const update = msg.sessionResumptionUpdate;
    if (update?.resumable && update.newHandle) {
      handle = update.newHandle;
      onHandle?.(handle);
    }
    if (msg.goAway) {
      const left = parseSeconds(msg.goAway.timeLeft);
      liveDebug("goAway", { left, modelTurnActive });
      pendingRotate = true;
      clearTimeout(rotateTimer);
      // Jim lahza kelmasa ham, server uzishidan oldin almashtiramiz
      rotateTimer = setTimeout(() => rotate(), Math.max(0, (left - 3) * 1000));
      if (!modelTurnActive) rotateSoon();
    }
    const sc = msg.serverContent;
    if (sc?.modelTurn) modelTurnActive = true;
    if (sc?.turnComplete || sc?.interrupted) {
      modelTurnActive = false;
      if (pendingRotate) rotateSoon();
    }
    onMessage(msg);
  }

  function rotateSoon() {
    // Yangi handle kelishiga ozgina vaqt beramiz (javob tugagach server uni yuboradi)
    clearTimeout(rotateTimer);
    rotateTimer = setTimeout(() => rotate(), 400);
  }

  function scheduleExpiryRotation(expiresAt) {
    clearTimeout(expiryTimer);
    const ms = new Date(expiresAt).getTime() - Date.now() - 90_000;
    if (!Number.isFinite(ms)) return;
    expiryTimer = setTimeout(() => {
      pendingRotate = true;
      if (!modelTurnActive) rotateSoon();
      else rotateTimer = setTimeout(() => rotate(), 60_000);
    }, Math.max(5_000, ms));
  }

  async function rotate() {
    if (destroyed || rotating || connecting) return;
    rotating = true;
    pendingRotate = false;
    clearTimeout(rotateTimer);
    const midTurn = modelTurnActive;
    liveDebug("rotate", { midTurn });
    onStatus?.("reconnecting", { planned: !midTurn });
    closeCurrent();
    try {
      await connectWithFallback("rotate", { midTurn });
    } finally {
      rotating = false;
    }
  }

  function handleUnexpectedClose(event) {
    if (destroyed) return;
    const err = closeError(event);
    if (err.fatal) {
      onFatal?.(err);
      return;
    }
    scheduleReconnect(modelTurnActive);
  }

  function scheduleReconnect(midTurn = false) {
    if (destroyed) return;
    clearTimeout(reconnectTimer);
    if (retries >= RETRY_DELAYS_MS.length) {
      onStatus?.("offline", { planned: false });
      return;
    }
    const delay = RETRY_DELAYS_MS[retries];
    liveDebug("reconnect scheduled", { delay, attempt: retries + 1, midTurn });
    retries += 1;
    onStatus?.("reconnecting", { planned: false });
    reconnectTimer = setTimeout(() => {
      connectWithFallback("recover", { midTurn }).catch(() => {});
    }, delay);
  }

  /** Handle bilan ulanish; handle rad etilsa — darhol yangi suhbat bilan. */
  async function connectWithFallback(reason, { midTurn = false, mode = "handle" } = {}) {
    try {
      await open(reason, { midTurn, mode });
    } catch (err) {
      if (destroyed) return;
      if (err?.fatal) {
        onFatal?.(err);
        return;
      }
      handleFailures += 1;
      // Tarmoq xatosi handle'ni yaroqsiz qilmaydi: suhbat xotirasini shoshib tashlab yubormaymiz
      if (err?.resumed && (mode === "stored" || err.code === "LIVE_REJECTED" || handleFailures >= 2)) {
        // Eski suhbatni tiklab bo'lmadi — yangisini boshlaymiz (tarix server tomonida)
        handle = "";
        onHandle?.("");
        try {
          await open(reason === "initial" ? "initial" : "recover", { midTurn: false, mode: "fresh" });
          return;
        } catch (err2) {
          if (err2?.fatal) {
            onFatal?.(err2);
            return;
          }
        }
      }
      scheduleReconnect(midTurn);
    }
  }

  function send(fn) {
    const conn = current;
    if (!conn?.ready || !conn.session) return false;
    try {
      fn(conn.session);
      return true;
    } catch {
      return false;
    }
  }

  return {
    /** @param {{ preferStored?: boolean }} opts  sahifa yangilanganda saqlangan handle bilan urinish */
    async start({ preferStored = false } = {}) {
      onStatus?.("connecting");
      await connectWithFallback("initial", { mode: preferStored ? "stored" : "fresh" });
    },
    /** "Qayta ulanish" tugmasi (bir necha urinishdan keyin). */
    reconnectNow({ once = false } = {}) {
      if (destroyed || connecting) return;
      liveDebug("reconnectNow", { once });
      // once — bitta urinish (fonda sekin takrorlash uchun); bo'lmasa darhol yana "offline"
      retries = once ? RETRY_DELAYS_MS.length : 0;
      clearTimeout(reconnectTimer);
      onStatus?.("reconnecting", { planned: false });
      connectWithFallback("recover").catch(() => {});
    },
    /** Internet yo'q: o'lik ulanishni kutmasdan yopamiz va tarmoq qaytguncha urinmaymiz. */
    networkDown() {
      if (destroyed) return;
      liveDebug("networkDown");
      seq += 1;
      connecting = false;
      pendingRotate = false;
      clearTimers();
      closeCurrent();
      onStatus?.("offline", { planned: false });
    },
    isReady() {
      return Boolean(current?.ready);
    },
    /** Oxirgi server xabaridan beri o'tgan vaqt, ms. */
    idleMs() {
      return Date.now() - lastMessageAt;
    },
    sendAudio(base64) {
      return send((s) => s.sendRealtimeInput({ audio: { data: base64, mimeType: "audio/pcm;rate=16000" } }));
    },
    sendAudioStreamEnd() {
      return send((s) => s.sendRealtimeInput({ audioStreamEnd: true }));
    },
    sendText(text) {
      return send((s) => s.sendRealtimeInput({ text }));
    },
    sendToolResponse(functionResponses) {
      return send((s) => s.sendToolResponse({ functionResponses }));
    },
    destroy() {
      destroyed = true;
      clearTimers();
      closeCurrent();
    },
  };
}
