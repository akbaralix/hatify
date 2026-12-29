import { createLiveTutorClient, liveDebug, preloadLiveSdk } from "./liveTutorClient.js";
import {
  startMicCapture,
  describeMicError,
  isMicSupported,
  bufferToBase64,
  base64ToBuffer,
  createEchoGate,
} from "./audioCapture.js";
import { createPlayback, getOutputLatency } from "./audioPlayback.js";
import { createNetworkMonitor } from "./networkMonitor.js";
import { createOutageSound } from "./outageSound.js";
import { buildResumeNote } from "./resumeNote.js";
import { saveTutorMessages, submitTutorAnswer, completeTutorSession } from "../../../../api/aiTutorApi.js";
import { cleanTranscript } from "../tutorUtils.js";
import {
  FORCE_QA_GRACE_SECONDS,
  STUDENT_REQUEST_WINDOW_MS,
  formatClock,
  judgeLectureEnd,
  lectureRejection,
  lectureStep,
  normalizeLecturePlan,
  partTone,
  tutorMovedToQa,
} from "./lecturePacing.js";

/**
 * Jonli dars boshqaruvchisi: mikrofon, ustoz ovozi, Gemini Live ulanishi, vositalar (tool calls),
 * imtihon baholash, suhbat matnini saqlash. React'dan mustaqil — UI useSyncExternalStore orqali
 * faqat "snapshot" ni o'qiydi, shuning uchun eskirgan closure muammolari bo'lmaydi.
 *
 * Dars ikki qismli: avval ma'ruza — ustoz mavzuni o'zi uzluksiz o'tadi, har bir navbati tugagach
 * ilova "davom eting" deydi (o'quvchi javobini kutmaydi); ma'ruza vaqti ustozning eshitilgan
 * ovozi bo'yicha o'lchanadi (lecturePacing.js). So'ng savol-javob: o'quvchining savollari va imtihon.
 */

const SAVE_INTERVAL_MS = 8000;
const QUIET_NUDGE_MS = 30000;
// Savol-javob boshida ("savolingiz bormi?") o'quvchi jim tursa — tezroq imtihonga o'tiladi
const QA_OPEN_NUDGE_MS = 12000;
// Ma'ruza navbatlari orasidagi tabiiy tanaffus
const LECTURE_GAP_MS = 500;
// O'quvchi savol bergan/gapirgan bo'lsa — ustoz javobidan keyin qo'shimcha savol uchun kutiladi
const LECTURE_REPLY_GRACE_MS = 6000;
// "To'xtatish" bosilgach o'quvchi gapirishi kutiladi; jim qolsa ma'ruza davom etadi
const LECTURE_STOP_HOLD_MS = 20000;
// O'quvchi yozayotgan bo'lsa ma'ruza kutib turadi
const LECTURE_TYPING_HOLD_MS = 4000;
const LECTURE_RETRY_MS = 1500;
const TOOL_RESUME_MS = 2500;
const LECTURE_WATCH_MS = 2000;
// Ma'ruza vaqti shunchaga o'zgarsa, progress serverga saqlanadi
const LECTURE_SAVE_STEP_S = 10;
// Ilova yoki o'quvchi xabaridan keyin ustozdan shuncha vaqt hech narsa kelmasa (server ba'zan javobsiz
// "qotib" qoladi): avval xabar qayta yuboriladi, yana javob bo'lmasa ulanish yangilanadi
const REPLY_STALL_MS = 15000;
// Ma'ruzada ustoz odatda 1-5 s ichida davom etadi — jimlik uzoq cho'zilmasin
const LECTURE_STALL_MS = 12000;
const MAX_STALL_STRIKES = 4;
// Limit tugagan: qayta ulanish yordam bermaydi
const LIMIT_CODES = new Set(["DAILY_LIMIT", "PRO_REQUIRED", "LIMIT_REACHED"]);
// Ma'ruzada ustoz bo'sh navbat qaytarsa — keyingi "davom eting" kechiktiriladi (tez takrorlanmasin)
const EMPTY_TURN_BACKOFF_MS = 3000;
// Ma'ruzani imtihon vositasi tugatdi, o'quvchi esa shu vaqt ichida gapirmagan — avval uning savollari so'raladi
const STUDENT_REPLY_WINDOW_MS = 45000;
const MAX_UNANSWERED_NUDGES = 2;
const EVAL_WAIT_MS = 14000;
const FINISH_FALLBACK_MS = 35000;
const KEEPALIVE_MS = 25000;
const THINKING_AFTER_SPEECH_MS = 700;
// O'quvchi ustozni bo'lganda eski navbatning yo'ldagi ovozi/matni tashlanadigan eng uzoq vaqt.
// Odatda server 0.3-1 s ichida "interrupted" yoki "turnComplete" yuboradi, lekin ba'zan bir necha soniya
// kechikadi — shu orada kelgan eski gap o'quvchi savolidan keyin eshitilib qolmasin. (Tashlash faqat navbat
// serverda ochiq bo'lsa boshlanadi va o'sha xabarlar yoki qayta ulanish bilan darhol tugaydi.)
const SKIP_OLD_TURN_MAX_MS = 8000;
// Shuncha vaqt ustozdan hech narsa kelmagan bo'lsa, "ochiq navbat" belgisi eskirgan deb hisoblanadi
const OPEN_TURN_STALE_MS = 4000;
// Qisqa uzilish (1-2 s) tovushsiz o'tadi — o'quvchi uni sezmasligi ham mumkin
const OUTAGE_SOUND_DELAY_MS = 2500;
// Internet bor, lekin AI xizmati ulanmayapti: fonda sekin qayta urinish (server chegarasidan oshmasin)
const AUTO_RETRY_MS = 15000;
const MAX_AUTO_RETRIES = 5;
const MAX_PENDING_AUDIO_CHUNKS = 100; // ~4 soniya (40 ms bo'laklar)
const SILENCE_B64 = bufferToBase64(new Int16Array(1600).buffer); // 100 ms sukunat

const APOS = "['ʻ‘’`]?";
// Javob boshidagi maqtov ("Ha, to'g'ri!") — lekin inkor emas ("To'g'ri emas", "not correct")
const PRAISE_RE = new RegExp(
  `^[\\s,.!-]*(?:(?:ha|xo${APOS}sh|mana|yes|oh|да)[\\s,.!-]+)?(barakalla|ofarin|to${APOS}g${APOS}ri|juda yaxshi|ajoyib|zo${APOS}r|a${APOS}lo|qoyil|great|excellent|exactly|correct|well done|perfect|молодец|отлично|правильно|верно|прекрасно)(?![\\s,]*(emas|not|неправ))`,
  "i",
);
const SUPPORT_RE = new RegExp(
  `(deyarli|unchalik|xavotir olmang|hechqisi yo${APOS}q|keling,? birga|not quite|almost|don't worry|почти|не совсем|ничего страшного)`,
  "i",
);

let lineSeq = 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function clampInt(value, min, max) {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, n));
}

export class LiveTutorController {
  /**
   * @param {object} session  serverdagi public session (lesson, progress, evaluations, examTarget...)
   * @param {{ onCompleted?: (session: object) => void, initialLines?: Array }} opts
   */
  constructor(session, { onCompleted, initialLines = [] } = {}) {
    this.session = session;
    this.sessionId = session._id;
    this.sections = session.lesson?.sections || [];
    this.questions = session.lesson?.examQuestions || [];
    this.examTarget = Math.min(session.examTarget || 5, this.questions.length || 0);
    // Sinf rejimi: talabalar navbat bilan javob beradi, har biriga classPlan.perStudent ta savol
    this.isClass = session.audience === "class";
    this.classPlan = {
      students: Math.max(1, Number(session.classPlan?.students) || 4),
      perStudent: Math.max(1, Number(session.classPlan?.perStudent) || 1),
    };
    this.onCompleted = onCompleted;
    this.listeners = new Set();

    const progress = session.progress || {};
    const evaluations = session.evaluations || [];
    this.snap = {
      status: "idle",
      error: null,
      micState: "off",
      micError: "",
      tutorSpeaking: false,
      studentSpeaking: false,
      thinking: false,
      evaluating: "",
      paused: false,
      headphones: false,
      volume: 1,
      tutorCaption: "",
      studentCaption: "",
      lines: initialLines.map((l) => ({ ...l, id: `h${++lineSeq}`, history: true })),
      phase: progress.phase && progress.phase !== "finished" ? progress.phase : "overview",
      sectionIndex: clampInt(progress.sectionIndex ?? 0, 0, Math.max(0, this.sections.length - 1)),
      completedSections: Array.isArray(progress.completedSections) ? progress.completedSections : [],
      currentQuestionId: progress.currentQuestionId || "",
      currentStudent: progress.currentStudent || "",
      evaluations,
      lastEvaluation: null,
      mood: "neutral",
      canReplay: false,
      finishRequested: false,
      nudgePaused: false,
      // Ma'ruzada ilova o'quvchini kutyapti ("To'xtatish" bosilgan yoki u savol bergan)
      lectureListening: false,
    };

    this.lecturePlan = normalizeLecturePlan(session.lecturePlan);
    // Oldingi ulanishlarda yig'ilgan ma'ruza vaqti + shu boshqaruvchida o'lchangani
    this.lectureBase = Math.max(0, Number(progress.lectureSeconds) || 0);
    this.lectureAcc = 0;
    this.speechStartedAt = null; // AudioContext vaqti (pauzada to'xtaydi)
    this.savedLectureSeconds = this.lectureBase;
    this.replaying = false;
    this.wrapUpSent = false;
    this.lecturePart = 0;
    this.tutorMovedOn = false; // ustozning oxirgi navbati savol-javobga o'tib ketgan (end_lecture'siz)
    this.continueTimer = 0;
    this.continuePending = false;
    this.holdForStudent = false;
    this.studentSinceContinue = false;
    this.lastStudentAt = 0;
    this.lastTypingAt = 0;
    this.studentQaRequestAt = 0;
    this.sectionRejections = 0;
    this.toolsInFlight = 0;
    this.awaitReply = null; // { since, text } — ustozning javobi kutilmoqda
    this.stallStrikes = 0;
    this.turnHadAudio = false;
    this.emptyLectureTurns = 0;

    this.outageSince = 0; // aloqa uzilgan vaqt (0 — aloqa bor)
    this.netDown = false;
    this.autoRetries = 0;
    this.autoRetryTimer = 0;
    this.outageSoundTimer = 0;
    this.connEpoch = 0; // uzilgan ulanishdagi vosita chaqiruvlariga javob yuborilmasin
    this.resuming = false; // ustoz "kelgan joyidan davom et" xabariga hali javob bermagan

    this.pendingLines = [];
    this.progressDirty = false;
    this.resumeHandle = "";
    this.micLevel = 0;
    this.gate = createEchoGate();
    this.pendingAudio = [];
    this.bufferAudio = false;
    this.tutorBuffer = "";
    this.tutorTurnOpen = false;
    this.studentBuffer = "";
    this.toolQueue = Promise.resolve();
    this.cancelledTools = new Set();
    this.turnWaiters = [];
    this.unansweredNudges = 0;
    this.started = false;
    this.ending = false;
    this.completing = false;
    this.destroyed = false;

    this.onPageHide = () => this.flushMessages({ keepalive: true });
    this.onVisibility = () => {
      if (document.visibilityState === "hidden") this.flushMessages({ keepalive: true });
      else if (this.ctx && !this.snap.paused && this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
    };
  }

  // ---- tashqi API (React) -------------------------------------------------

  subscribe = (listener) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = () => this.snap;

  getAnalyser = () => this.playback?.analyser || null;
  getOutputLatency = () => getOutputLatency(this.ctx);
  getMicLevel = () => (this.snap.micState === "on" && !this.snap.paused ? Math.min(1, this.micLevel * 7) : 0);

  /** Ma'ruzada ustoz gapirgan vaqt, soniya (hozir eshitilayotgan gap ham kiradi). */
  getLectureSeconds = () => {
    let seconds = this.lectureBase + this.lectureAcc;
    if (this.speechStartedAt != null && this.ctx) seconds += Math.max(0, this.ctx.currentTime - this.speechStartedAt);
    return seconds;
  };

  /** Darsning birinchi qismi (tanishuv ham shunga kiradi) — savol-javob hali boshlanmagan. */
  inLecture() {
    return this.snap.phase === "overview" || this.snap.phase === "teaching";
  }

  set(partial) {
    this.snap = { ...this.snap, ...partial };
    if ("status" in partial || "paused" in partial || "tutorSpeaking" in partial) this.syncOutageSound();
    for (const l of this.listeners) l();
  }

  /** Foydalanuvchi bosgan tugma ichida chaqirilishi shart (brauzer audio siyosati). */
  async start() {
    if (this.started || this.destroyed) return;
    this.started = true;
    this.set({ status: "connecting", error: null });

    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) {
      this.set({
        status: "error",
        error: { code: "AUDIO_UNSUPPORTED", message: "Brauzeringiz ovozli darsni qo'llab-quvvatlamaydi. Chrome, Edge yoki Safari'ning yangi versiyasidan foydalaning." },
      });
      return;
    }
    this.ctx = new Ctx({ latencyHint: "interactive" });
    const resumed = this.ctx.resume().catch(() => {});
    this.playback = createPlayback(this.ctx, { onActiveChange: (active) => this.onPlaybackActive(active) });
    this.playback.setVolume(this.snap.volume);
    this.outageSound = createOutageSound(this.ctx);
    this.outageSound.setVolume(this.snap.volume);
    preloadLiveSdk();

    await this.startMic();
    await resumed;
    if (this.destroyed) return;

    this.client = createLiveTutorClient({
      sessionId: this.sessionId,
      onMessage: (msg) => this.onMessage(msg),
      onConnected: (info) => this.onConnected(info),
      onStatus: (status, info) => this.onClientStatus(status, info),
      onHandle: (handle) => {
        this.resumeHandle = handle;
        this.progressDirty = true;
      },
      onFatal: (err) => this.onFatal(err),
      beforeConnect: () => this.flushMessages(),
    });

    this.network = createNetworkMonitor({
      onChange: (online) => this.onNetworkChange(online),
      isAlive: () => Boolean(this.client?.isReady()) && this.client.idleMs() < 4000,
    });

    this.saveTimer = setInterval(() => {
      if (Math.abs(this.getLectureSeconds() - this.savedLectureSeconds) >= LECTURE_SAVE_STEP_S) this.progressDirty = true;
      this.flushMessages();
    }, SAVE_INTERVAL_MS);
    this.keepaliveTimer = setInterval(() => {
      if (this.snap.paused || this.snap.micState !== "on") this.client?.sendAudio(SILENCE_B64);
    }, KEEPALIVE_MS);
    this.lectureWatchTimer = setInterval(() => {
      this.watchLecture();
      this.watchReply();
    }, LECTURE_WATCH_MS);
    window.addEventListener("pagehide", this.onPageHide);
    document.addEventListener("visibilitychange", this.onVisibility);

    await this.client.start({ preferStored: Boolean(this.session.hasResumeHandle) });
  }

  async startMic() {
    if (!isMicSupported()) {
      this.set({ micState: "unsupported", micError: describeMicError({ name: "MIC_UNSUPPORTED" }).message });
      return;
    }
    try {
      this.mic?.stop();
      this.mic = await startMicCapture(this.ctx, (chunk) => this.onMicChunk(chunk));
      if (this.destroyed) {
        this.mic.stop();
        return;
      }
      this.set({ micState: "on", micError: "" });
    } catch (err) {
      const info = describeMicError(err);
      this.set({ micState: info.code === "MIC_DENIED" ? "denied" : "error", micError: info.message });
    }
  }

  toggleMic() {
    const { micState } = this.snap;
    if (micState === "on") {
      this.mic?.stream.getAudioTracks().forEach((t) => (t.enabled = false));
      this.gate.reset();
      this.micLevel = 0;
      this.client?.sendAudioStreamEnd();
      this.set({ micState: "muted" });
    } else if (micState === "muted") {
      this.mic?.stream.getAudioTracks().forEach((t) => (t.enabled = true));
      this.set({ micState: "on" });
    } else if (this.ctx) {
      this.startMic();
    }
  }

  setHeadphones(on) {
    this.gate.reset();
    this.set({ headphones: Boolean(on) });
  }

  setVolume(value) {
    const v = Math.max(0, Math.min(1, Number(value) || 0));
    this.playback?.setVolume(v);
    this.outageSound?.setVolume(v);
    this.set({ volume: v });
  }

  async togglePause() {
    if (!this.ctx) return;
    if (this.snap.paused) {
      await this.ctx.resume().catch(() => {});
      this.unansweredNudges = 0;
      this.set({ paused: false, nudgePaused: false });
      // Ma'ruza navbatlar orasida to'xtatilgan bo'lsa — davom ettiramiz
      if (this.inLecture() && !this.playback?.isActive()) this.scheduleLectureContinue();
    } else {
      this.clearQuietNudge();
      this.clearLectureContinue();
      this.client?.sendAudioStreamEnd();
      this.gate.reset();
      await this.ctx.suspend().catch(() => {});
      this.set({ paused: true });
    }
  }

  /** "To'xtat" — ustozni bo'lib, o'quvchi gapirmoqchi. */
  interrupt() {
    if (!this.playback?.isActive()) return;
    if (this.inLecture()) {
      // O'quvchi gapirib bo'lguncha ma'ruza davom etmaydi
      this.holdForStudent = true;
      this.clearLectureContinue();
    }
    this.cutTutorTurn();
    // Ustoz qisqa "eshitaman" deyishi ham, jim kutishi ham mumkin — javob shart emas
    this.sendControl("STOP", { expectReply: false });
  }

  replay() {
    if (this.playback?.isActive() || this.snap.paused) return;
    this.clearQuietNudge();
    this.clearLectureContinue();
    // Qayta eshitilgan gap ma'ruza vaqtiga qo'shilmaydi
    this.replaying = true;
    if (!this.playback?.replay()) this.replaying = false;
  }

  next() {
    // Oxirgi bo'limda "keyingi" — o'quvchi savol-javobga o'tmoqchi
    if (this.inLecture() && this.snap.sectionIndex >= this.sections.length - 1) this.studentQaRequestAt = Date.now();
    this.clearLectureContinue();
    this.cutTutorTurn();
    this.sendControl("NEXT");
  }

  /** O'quvchi darsni tugatmoqchi: ustoz xayrlashib end_lesson chaqiradi; bo'lmasa o'zimiz yakunlaymiz. */
  finish() {
    if (this.ending || this.completing) return;
    if (!this.client?.isReady()) {
      this.complete();
      return;
    }
    this.cutTutorTurn();
    this.sendControl("FINISH");
    this.set({ finishRequested: true });
    clearTimeout(this.finishFallback);
    this.finishFallback = setTimeout(() => this.complete(), FINISH_FALLBACK_MS);
  }

  /**
   * O'quvchi ustozni o'zi bo'ldi (yozma xabar yoki tugma): ovoz to'xtatiladi, ustoz gapi "bo'lingan" deb yopiladi.
   * Navbat serverda hali tugamagan bo'lsa, u "interrupted"/"turnComplete" bilan yopguncha yo'lda kelayotgan
   * eski ovoz va matn tashlanadi — aks holda ustoz bo'lingandan keyin ham bir lahza gapirib, matnda o'quvchi
   * xabaridan keyin eski gapning bo'lagi paydo bo'lardi. (Ovoz bilan bo'lishda buni server o'zi qiladi.)
   */
  cutTutorTurn() {
    const openOnServer = this.tutorTurnOpen && Date.now() - (this.lastModelOutputAt || 0) < OPEN_TURN_STALE_MS;
    this.playback?.flush();
    this.finalizeTutor({ interrupted: true });
    if (!openOnServer) return;
    this.skipOldTurn = true;
    clearTimeout(this.skipOldTurnTimer);
    this.skipOldTurnTimer = setTimeout(() => this.endSkipOldTurn(), SKIP_OLD_TURN_MAX_MS);
  }

  endSkipOldTurn() {
    if (this.skipOldTurn) liveDebug("skipOldTurn end");
    this.skipOldTurn = false;
    clearTimeout(this.skipOldTurnTimer);
  }

  /** Yozma javob yoki savol. */
  sendText(raw) {
    const text = String(raw || "").trim().slice(0, 1000);
    if (!text || !this.client?.isReady()) return false;
    // Ustoz navbati hali ochiq bo'lsa (ovoz bo'laklari orasidagi tanaffusda ham) — avval uning gapini
    // yopamiz: aks holda matnda o'quvchi javobi o'zi javob bergan ustoz gapidan oldin chiqib qoladi
    if (this.playback?.isActive() || this.tutorTurnOpen) this.cutTutorTurn();
    this.finalizeStudent();
    this.noteStudentActivity();
    this.pushLine({ role: "student", text, mode: "text" });
    this.client.sendText(text);
    this.expectReply();
    this.setThinking();
    return true;
  }

  /** O'quvchi yozayotganini bildiradi — "jimlik" eslatmasi kechiktiriladi, ma'ruza kutib turadi. */
  noteTyping() {
    this.lastTypingAt = Date.now();
    if (this.quietTimer) this.armQuietNudge();
  }

  reconnect() {
    if (this.snap.status === "error" && this.snap.error?.retry === "complete") {
      this.completing = false;
      this.complete();
      return;
    }
    this.stallStrikes = 0;
    this.awaitReply = null;
    this.autoRetries = 0;
    this.client?.reconnectNow();
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.flushMessages({ keepalive: true });
    clearInterval(this.saveTimer);
    clearInterval(this.keepaliveTimer);
    clearInterval(this.lectureWatchTimer);
    clearTimeout(this.continueTimer);
    clearTimeout(this.finishFallback);
    clearTimeout(this.autoRetryTimer);
    clearTimeout(this.outageSoundTimer);
    this.network?.stop();
    this.outageSound?.destroy();
    clearTimeout(this.moodTimer);
    clearTimeout(this.thinkingTimer);
    clearTimeout(this.speakingTimer);
    clearTimeout(this.skipOldTurnTimer);
    this.clearQuietNudge();
    window.removeEventListener("pagehide", this.onPageHide);
    document.removeEventListener("visibilitychange", this.onVisibility);
    this.client?.destroy();
    this.mic?.stop();
    this.playback?.destroy();
    this.ctx?.close().catch(() => {});
    this.listeners.clear();
  }

  // ---- ulanish voqealari --------------------------------------------------

  onClientStatus(status, { planned = false } = {}) {
    if (this.completing || this.destroyed) return;
    if (status === "reconnecting") this.bufferAudio = true;
    if (status !== "connecting" && !planned) this.beginOutage();
    this.set({ status });
    clearTimeout(this.autoRetryTimer);
    if (status === "offline" && !this.netDown && this.autoRetries < MAX_AUTO_RETRIES) {
      this.autoRetryTimer = setTimeout(() => {
        this.autoRetries += 1;
        this.client?.reconnectNow({ once: true });
      }, AUTO_RETRY_MS);
    }
  }

  /**
   * Aloqa uzildi: chala qolgan navbat matnga yoziladi — ustoz aynan shu joydan davom etadi.
   * Kelib ulgurgan ovoz to'xtatilmaydi, o'quvchi uni oxirigacha eshitadi.
   */
  beginOutage() {
    if (this.outageSince) return;
    this.outageSince = Date.now();
    this.connEpoch += 1;
    this.clearQuietNudge();
    this.endSkipOldTurn();
    this.finalizeStudent();
    this.finalizeTutor({ interrupted: true });
    this.playback?.endTurn();
    this.turnHadAudio = false;
    const waiters = this.turnWaiters;
    this.turnWaiters = [];
    waiters.forEach((w) => w());
  }

  onNetworkChange(online) {
    if (this.destroyed) return;
    liveDebug("network", { online });
    this.netDown = !online;
    const { status, error } = this.snap;
    if (this.completing) return;
    if (!online) {
      if (status !== "error") this.client?.networkDown();
    } else if (status === "error" && error?.retry === "complete") {
      this.reconnect(); // hisobot internet yo'qligi uchun tayyorlanmay qolgan
    } else if (status === "offline" || status === "reconnecting") {
      this.reconnect();
    }
  }

  /** Uzilish tovushi: ustozning kelib ulgurgan gapi eshitilib bo'lgach boshlanadi, tiklanganda tugaydi. */
  syncOutageSound() {
    if (!this.outageSound) return;
    clearTimeout(this.outageSoundTimer);
    const { status, paused, tutorSpeaking } = this.snap;
    const waiting = this.outageSince > 0 && (status === "offline" || status === "reconnecting");
    if (!waiting || paused || tutorSpeaking) {
      this.outageSound.stop({ restored: status === "live" });
      return;
    }
    if (this.outageSound.isActive()) return;
    const wait = status === "offline" ? 0 : OUTAGE_SOUND_DELAY_MS - (Date.now() - this.outageSince);
    if (wait <= 0) this.outageSound.start();
    else this.outageSoundTimer = setTimeout(() => this.syncOutageSound(), wait);
  }

  resumeNote() {
    return buildResumeNote({
      lines: this.snap.lines,
      exam: !this.inLecture(),
      questionId: this.snap.currentQuestionId,
      evaluatedIds: this.snap.evaluations.map((e) => e.questionId),
    });
  }

  onConnected({ resumed, reason, midTurn }) {
    if (this.completing) return;
    liveDebug("connected", { resumed, reason, midTurn, heardTutor: Boolean(this.heardTutor) });
    // Yangi ulanishda eski navbatning yopilish xabari kelmaydi — tashlashni to'xtatamiz
    this.endSkipOldTurn();
    this.set({ status: "live", error: null });
    this.outageSince = 0;
    this.autoRetries = 0;
    clearTimeout(this.autoRetryTimer);
    if (this.ending) {
      // Ustoz xayrlashib bo'lgan — hisobot tayyorlanmoqda, gapirishi shart emas
    } else if (!resumed || !this.heardTutor) {
      // Yangi suhbat: tizim ko'rsatmasida dars holati bor — ustoz o'zi davom ettiradi.
      // Ulanish ustozning birinchi javobidan oldin uzilgan bo'lsa ham START: o'quvchi hali hech narsa
      // eshitmagan — "aloqa uzildi" deb boshlash o'rinsiz.
      this.continuePending = false;
      this.clearLectureContinue();
      this.resuming = true;
      this.sendControl(this.heardTutor ? `START — the student never left, this is not a new visit: ${this.resumeNote()}` : "START");
    } else if (reason !== "rotate" || midTurn) {
      this.continuePending = false;
      this.clearLectureContinue();
      this.resuming = true;
      this.sendControl(`RECONNECTED — ${this.resumeNote()}`);
    } else if (this.continuePending && this.inLecture()) {
      // Ulanish almashinuvi paytida ma'ruzaning navbatdagi qismi so'ralmay qolgan edi
      this.scheduleLectureContinue();
    }
    // Ulanish almashinuvi paytida o'quvchi gapirgan bo'lsa — yetkazamiz
    const pending = reason === "rotate" ? this.pendingAudio.splice(0) : [];
    this.pendingAudio.length = 0;
    this.bufferAudio = false;
    for (const c of pending) this.client.sendAudio(bufferToBase64(c.pcm));
  }

  onFatal(err) {
    if (this.completing) return;
    liveDebug("fatal", { code: err.code, message: err.message });
    this.set({
      status: "error",
      error: { code: err.code || "LIVE_ERROR", message: err.message, retry: LIMIT_CODES.has(err.code) ? "" : "reconnect" },
    });
  }

  sendControl(command, { expectReply = true } = {}) {
    this.clearQuietNudge();
    const text = `[HATIFY] ${command}`;
    const sent = this.client?.sendText(text);
    liveDebug("send", command, { sent: Boolean(sent), lecture: Math.round(this.getLectureSeconds()) });
    if (sent && expectReply) this.expectReply(text);
    return sent;
  }

  // ---- javob kutish nazorati ------------------------------------------------

  /** Ustozning javobi kutiladi (ilova xabari, yozma xabar yoki vosita javobidan keyin). */
  expectReply(text = null) {
    if (this.awaitReply) {
      // Kutish davom etmoqda: vaqt eng birinchi xabardan hisoblanadi, qayta yuborish uchun oxirgisi
      if (text) this.awaitReply.text = text;
      return;
    }
    this.awaitReply = { since: Date.now(), text };
  }

  /** Ustozdan javob keldi (ovoz, matn yoki vosita chaqiruvi). */
  noteModelOutput() {
    this.resuming = false;
    this.awaitReply = null;
    this.stallStrikes = 0;
  }

  /** Server javobsiz qotib qolsa: avval xabarni qayta yuboramiz, so'ng ulanishni yangilaymiz. */
  watchReply() {
    const wait = this.awaitReply;
    if (!wait) return;
    if (this.ending || this.completing || this.destroyed || this.snap.finishRequested) {
      this.awaitReply = null;
      return;
    }
    const now = Date.now();
    const busy =
      this.snap.paused ||
      this.snap.status !== "live" ||
      !this.client?.isReady() ||
      this.playback?.isActive() ||
      this.toolsInFlight > 0 ||
      this.snap.studentSpeaking;
    if (busy) {
      wait.since = now;
      return;
    }
    if (now - wait.since < (this.inLecture() ? LECTURE_STALL_MS : REPLY_STALL_MS)) return;
    if (this.stallStrikes >= MAX_STALL_STRIKES) {
      this.awaitReply = null;
      this.clearLectureContinue();
      this.set({
        status: "error",
        error: { code: "LIVE_STALLED", message: "Ustoz javob bermayapti. Qayta ulanib ko‘ring.", retry: "reconnect" },
      });
      return;
    }
    this.stallStrikes += 1;
    wait.since = now;
    liveDebug("stall", { strike: this.stallStrikes, resend: Boolean(wait.text && this.stallStrikes % 2 === 1), text: wait.text });
    if (wait.text && this.stallStrikes % 2 === 1) this.client.sendText(wait.text);
    else this.client.reconnectNow();
  }

  // ---- audio --------------------------------------------------------------

  onMicChunk(chunk) {
    if (this.snap.micState !== "on" || this.snap.paused || this.completing) {
      this.micLevel = 0;
      return;
    }
    this.micLevel = chunk.level;
    const out = this.gate.push(chunk, {
      tutorSpeaking: Boolean(this.playback?.isActive()),
      bypass: this.snap.headphones,
    });
    if (!out.length) return;
    if (this.client?.isReady()) {
      for (const c of out) this.client.sendAudio(bufferToBase64(c.pcm));
    } else if (this.bufferAudio) {
      this.pendingAudio.push(...out);
      if (this.pendingAudio.length > MAX_PENDING_AUDIO_CHUNKS) {
        this.pendingAudio.splice(0, this.pendingAudio.length - MAX_PENDING_AUDIO_CHUNKS);
      }
    }
  }

  onPlaybackActive(active) {
    if (active) {
      this.clearQuietNudge();
      this.clearLectureContinue();
      this.startSpeechClock();
      this.set({ tutorSpeaking: true, thinking: false });
    } else {
      this.stopSpeechClock();
      this.replaying = false;
      this.gate.reset();
      this.set({ tutorSpeaking: false });
      if (!this.tutorTurnOpen) this.afterTutorTurn();
    }
  }

  /** Ustoz navbati tugadi va ovozi eshitilib bo'ldi: ma'ruzada — davom, savol-javobda — o'quvchini kutish. */
  afterTutorTurn() {
    if (this.inLecture()) this.scheduleLectureContinue();
    else this.armQuietNudge();
  }

  // ---- ma'ruza vaqti -------------------------------------------------------

  startSpeechClock() {
    if (this.speechStartedAt != null || !this.ctx || this.replaying || !this.inLecture()) return;
    this.speechStartedAt = this.ctx.currentTime;
  }

  stopSpeechClock() {
    if (this.speechStartedAt == null) return;
    if (this.ctx) this.lectureAcc += Math.max(0, this.ctx.currentTime - this.speechStartedAt);
    this.speechStartedAt = null;
  }

  // ---- ma'ruza oqimi -------------------------------------------------------

  lectureBlocked() {
    return !this.inLecture() || this.ending || this.completing || this.destroyed || this.snap.finishRequested;
  }

  clearLectureContinue() {
    clearTimeout(this.continueTimer);
    this.continueTimer = 0;
    if (this.snap.lectureListening) this.set({ lectureListening: false });
  }

  /** Ma'ruzaning navbatdagi qismini so'rashni rejalashtiradi (o'quvchi savol bergan bo'lsa — kutib). */
  scheduleLectureContinue() {
    clearTimeout(this.continueTimer);
    this.continueTimer = 0;
    if (this.lectureBlocked()) return;
    const waitForStudent = this.holdForStudent || this.studentSinceContinue;
    const delay = this.holdForStudent ? LECTURE_STOP_HOLD_MS : this.studentSinceContinue ? LECTURE_REPLY_GRACE_MS : LECTURE_GAP_MS;
    if (this.snap.lectureListening !== waitForStudent) this.set({ lectureListening: waitForStudent });
    const backoff = Math.min(3, this.emptyLectureTurns) * EMPTY_TURN_BACKOFF_MS;
    this.continueTimer = setTimeout(() => this.continueLecture(), delay + backoff);
  }

  continueLecture() {
    this.continueTimer = 0;
    if (this.lectureBlocked()) return;
    if (this.snap.paused || this.snap.status !== "live" || !this.client?.isReady()) {
      // Pauzadan chiqqanda yoki ulanish tiklangach davom ettiriladi
      this.continuePending = true;
      return;
    }
    const now = Date.now();
    const turnOpen = this.tutorTurnOpen && now - (this.lastModelOutputAt || 0) < OPEN_TURN_STALE_MS;
    const typing = now - this.lastTypingAt < LECTURE_TYPING_HOLD_MS;
    // Vosita javobidan keyin ustoz o'z gapini davom ettiradi — uni bo'lib qo'ymaylik
    const afterTool = now - (this.lastToolResponseAt || 0) < TOOL_RESUME_MS;
    if (this.playback?.isActive() || turnOpen || this.resuming || this.toolsInFlight > 0 || afterTool || this.snap.studentSpeaking || typing) {
      this.continueTimer = setTimeout(() => this.continueLecture(), LECTURE_RETRY_MS);
      return;
    }
    this.continuePending = false;
    this.holdForStudent = false;
    this.studentSinceContinue = false;
    if (this.snap.lectureListening) this.set({ lectureListening: false });
    // Ustoz o'quvchidan javob kutib qolgan bo'lsa (gapi savol bilan tugagan) — xabarda bu aniq aytiladi
    let lastTutor = null;
    for (let i = this.snap.lines.length - 1; i >= 0 && !lastTutor; i -= 1) {
      const line = this.snap.lines[i];
      if (!line.history && line.role === "tutor") lastTutor = line;
    }
    const movedOn = this.tutorMovedOn;
    this.tutorMovedOn = false;
    const tutorAsked = movedOn || Boolean(lastTutor && /\?\s*$/.test(lastTutor.text));
    const seconds = this.getLectureSeconds();
    const pacing = { seconds, plan: this.lecturePlan, wrapUpSent: this.wrapUpSent, tutorAsked, tone: partTone(this.lecturePart) };
    let step = lectureStep(pacing);
    // O'quvchi yaqinda gapirgan bo'lsa, "yana savolingiz bormi?" — uning savoliga javobning davomi, ma'ruza oxiri emas
    if (step.type === "continue" && movedOn && seconds >= this.lecturePlan.minSeconds && !this.studentSpokeRecently()) {
      // Ustoz ma'ruzani o'zi yakunlab, o'quvchini savolga chorladi (end_lecture'siz). Eng kam vaqt o'tgan —
      // ilova ham savol-javobga o'tadi: "davom eting" yuborilmaydi, o'quvchi javob bera oladi.
      const ended = this.endLecture("completed");
      liveDebug("tutor moved to Q&A", { ok: ended.ok, reason: ended.reason || "" });
      if (ended.ok) {
        this.armQuietNudge();
        return;
      }
      step = lectureStep({ ...pacing, notOver: ended.instruction });
    }
    if (step.type === "qa") {
      this.enterQa();
      this.sendControl("QA");
      return;
    }
    if (step.type === "wrap_up") this.wrapUpSent = true;
    else this.lecturePart += 1;
    this.sendControl(step.text);
  }

  /** Ustoz chegaradan keyin ham to'xtamasa — ilova o'zi savol-javobga o'tkazadi. */
  watchLecture() {
    if (this.lectureBlocked() || this.snap.paused) return;
    if (this.getLectureSeconds() < this.lecturePlan.maxSeconds + FORCE_QA_GRACE_SECONDS) return;
    this.cutTutorTurn();
    this.enterQa();
    this.sendControl("QA");
  }

  /** Ma'ruza tugadi — savol-javob qismi. */
  enterQa() {
    if (!this.inLecture()) return;
    this.clearLectureContinue();
    this.stopSpeechClock();
    this.holdForStudent = false;
    this.studentSinceContinue = false;
    const { phase, sectionIndex, completedSections } = this.snap;
    const completed = new Set(completedSections);
    if (phase === "teaching") completed.add(sectionIndex);
    this.set({ phase: "exam", completedSections: [...completed].sort((a, b) => a - b), lectureListening: false });
    this.progressDirty = true;
  }

  untaughtSections() {
    const { phase, sectionIndex, completedSections } = this.snap;
    const tracked = phase === "teaching";
    const taught = new Set(completedSections);
    if (tracked) taught.add(sectionIndex);
    const untaught = this.sections.map((s, index) => ({ index, title: s.title })).filter((s) => !taught.has(s.index));
    return { untaught, tracked };
  }

  /** Ustoz ma'ruzani tugatmoqchi (end_lecture yoki ma'ruza paytida imtihon vositalari). */
  endLecture(rawReason) {
    if (!this.inLecture()) return { ok: true, note: "The lecture is already over: continue the question-and-answer part." };
    const reason = rawReason === "student_request" ? "student_request" : "completed";
    const seconds = this.getLectureSeconds();
    const lastRequest = Math.max(this.lastStudentAt, this.studentQaRequestAt);
    const { untaught, tracked } = this.untaughtSections();
    const verdict = judgeLectureEnd({
      seconds,
      plan: this.lecturePlan,
      reason,
      studentAsked: Date.now() - lastRequest < STUDENT_REQUEST_WINDOW_MS,
      untaught,
      tracked,
      sectionRejections: this.sectionRejections,
    });
    if (!verdict.ok) {
      if (verdict.reason === "sections_left") this.sectionRejections += 1;
      const focus = (this.session.lesson?.concepts || [])
        .filter((c) => c.importance === "high" || c.difficulty === "hard")
        .slice(0, 3)
        .map((c) => c.name);
      return lectureRejection(verdict, { seconds, plan: this.lecturePlan, untaught, focus });
    }
    this.enterQa();
    return {
      ok: true,
      lecture_time: formatClock(seconds),
      next: "Start PART 2 now: say that the lecture is over and ask whether the student has any questions about the lesson. Later call start_exam() before the first exam question and ask_exam_question(question_id) before EVERY exam question, so the app shows it.",
    };
  }

  // ---- server xabarlari ---------------------------------------------------

  onMessage(msg) {
    const sc = msg.serverContent;
    if (sc) {
      // O'quvchi bo'lgan eski navbatning qoldig'i (cutTutorTurn) — chegara xabarigacha tashlanadi
      const staleOutput = this.skipOldTurn;
      if (staleOutput && (sc.interrupted || sc.turnComplete)) this.endSkipOldTurn();
      if (sc.interrupted) {
        liveDebug("interrupted", { stale: staleOutput });
        this.playback?.flush();
        this.finalizeTutor({ interrupted: true });
      }
      if (sc.inputTranscription?.text) this.onStudentTranscript(sc.inputTranscription.text);
      if (!staleOutput) {
        for (const part of sc.modelTurn?.parts || []) {
          const data = part.inlineData?.data;
          if (data && String(part.inlineData.mimeType || "").startsWith("audio/")) {
            this.onTutorAudio(data);
          }
        }
        if (sc.outputTranscription?.text) this.onTutorTranscript(sc.outputTranscription.text);
      }
      if (sc.turnComplete) {
        // Ma'ruzada bo'sh navbat javob hisoblanmaydi — ustoz darsni davom ettirishi kerak edi
        if (!staleOutput && !this.inLecture()) this.noteModelOutput();
        this.onTurnComplete({ stale: staleOutput });
      }
    }
    if (msg.toolCall?.functionCalls?.length) this.enqueueToolCalls(msg.toolCall.functionCalls);
    if (msg.toolCallCancellation?.ids?.length) {
      for (const id of msg.toolCallCancellation.ids) this.cancelledTools.add(id);
    }
  }

  onStudentTranscript(text) {
    this.noteStudentActivity();
    this.studentBuffer += text;
    this.set({ studentCaption: cleanTranscript(this.studentBuffer).trim(), studentSpeaking: true, thinking: false });
    clearTimeout(this.speakingTimer);
    this.speakingTimer = setTimeout(() => this.set({ studentSpeaking: false }), 900);
    // Nutq to'xtagach ustoz javobi kelguncha — "o'ylayapti"
    clearTimeout(this.thinkingTimer);
    this.thinkingTimer = setTimeout(() => {
      if (!this.playback?.isActive()) this.setThinking();
    }, THINKING_AFTER_SPEECH_MS);
  }

  /** "O'ylayapti" holati: ustoz javobi (ovoz) kelishi bilan yoki 12 soniyadan keyin o'chadi. */
  setThinking() {
    clearTimeout(this.thinkingTimer);
    this.set({ thinking: true });
    this.thinkingTimer = setTimeout(() => this.set({ thinking: false }), 12000);
  }

  onTutorAudio(base64) {
    // Pauzada kontekst to'xtatilgan — ovoz navbatda kutadi va davom ettirilganda eshitiladi
    this.finalizeStudent();
    clearTimeout(this.thinkingTimer);
    this.tutorTurnOpen = true;
    this.heardTutor = true;
    this.turnHadAudio = true;
    this.noteModelOutput();
    this.lastModelOutputAt = Date.now();
    this.playback?.enqueue(base64ToBuffer(base64));
  }

  onTutorTranscript(text) {
    this.noteModelOutput();
    this.lastModelOutputAt = Date.now();
    this.finalizeStudent();
    if (!this.tutorTurnOpen || !this.tutorBuffer) {
      this.tutorTurnOpen = true;
      if (!this.tutorBuffer) this.set({ tutorCaption: "" });
    }
    const starting = this.tutorBuffer.length < 40;
    this.tutorBuffer += text;
    if (starting && this.moodPriority() < 2) {
      if (PRAISE_RE.test(this.tutorBuffer)) this.setMood("happy", 3500, 1);
      else if (SUPPORT_RE.test(this.tutorBuffer)) this.setMood("supportive", 3500, 1);
    }
    this.set({ tutorCaption: cleanTranscript(this.tutorBuffer).trim(), thinking: false });
  }

  onTurnComplete({ stale = false } = {}) {
    liveDebug("turnComplete", { stale, audio: this.turnHadAudio, phase: this.snap.phase, lecture: Math.round(this.getLectureSeconds()) });
    if (!stale && this.inLecture()) this.emptyLectureTurns = this.turnHadAudio ? 0 : this.emptyLectureTurns + 1;
    this.turnHadAudio = false;
    this.finalizeStudent();
    this.finalizeTutor();
    this.playback?.endTurn();
    this.tutorTurnOpen = false;
    this.set({ canReplay: Boolean(this.playback?.hasReplay()) });
    const waiters = this.turnWaiters;
    this.turnWaiters = [];
    waiters.forEach((w) => w());
    if (!this.playback?.isActive()) this.afterTutorTurn();
  }

  waitTurnComplete(timeoutMs) {
    if (!this.tutorTurnOpen) return Promise.resolve();
    return new Promise((resolve) => {
      const timer = setTimeout(resolve, timeoutMs);
      this.turnWaiters.push(() => {
        clearTimeout(timer);
        resolve();
      });
    });
  }

  // ---- suhbat matni -------------------------------------------------------

  lineContext() {
    const { phase, sectionIndex, currentQuestionId } = this.snap;
    return {
      phase,
      sectionIndex: phase === "teaching" ? sectionIndex : null,
      questionId: phase === "exam" ? currentQuestionId : "",
    };
  }

  pushLine(line) {
    const full = { id: `l${++lineSeq}`, at: new Date().toISOString(), ...this.lineContext(), ...line };
    this.pendingLines.push({
      role: full.role,
      text: full.text,
      mode: full.mode,
      phase: full.phase,
      sectionIndex: full.sectionIndex,
      questionId: full.questionId,
      at: full.at,
    });
    const lines = [...this.snap.lines, full];
    this.set({ lines: lines.length > 400 ? lines.slice(-400) : lines });
  }

  finalizeStudent() {
    const text = cleanTranscript(this.studentBuffer).trim();
    this.studentBuffer = "";
    if (!text) return;
    this.pushLine({ role: "student", text, mode: "voice" });
    this.set({ studentCaption: "" });
  }

  finalizeTutor({ interrupted = false } = {}) {
    const raw = this.tutorBuffer;
    const text = cleanTranscript(raw).trim();
    this.tutorBuffer = "";
    this.tutorTurnOpen = false;
    const movedOn = !interrupted && tutorMovedToQa({ raw, text });
    if (text || movedOn) this.tutorMovedOn = movedOn;
    if (!text) return;
    this.pushLine({ role: "tutor", text: interrupted ? `${text} …` : text, mode: "voice", interrupted });
    if (!interrupted && /\?\s*$/.test(text) && this.moodPriority() < 1) this.setMood("curious", 6000, 0);
  }

  // ---- kayfiyat (avatar mimikasi) -----------------------------------------

  moodPriority() {
    return Date.now() < (this.moodUntil || 0) ? this.moodLevel || 0 : -1;
  }

  setMood(mood, ms, level = 0) {
    clearTimeout(this.moodTimer);
    this.moodLevel = level;
    this.moodUntil = Date.now() + ms;
    this.set({ mood });
    this.moodTimer = setTimeout(() => {
      this.moodLevel = -1;
      this.set({ mood: "neutral" });
    }, ms);
  }

  // ---- jimlik eslatmasi ---------------------------------------------------

  noteStudentActivity() {
    this.unansweredNudges = 0;
    this.clearQuietNudge();
    this.lastStudentAt = Date.now();
    if (this.inLecture()) {
      // O'quvchi gapirdi/yozdi: ustoz javob beradi, so'ng qo'shimcha savol uchun biroz kutiladi.
      // Ustoz javob bermasa ham (masalan, shovqin edi) — shu kutishdan keyin ma'ruza davom etadi.
      this.holdForStudent = false;
      this.studentSinceContinue = true;
      if (!this.playback?.isActive()) this.scheduleLectureContinue();
    }
  }

  clearQuietNudge() {
    clearTimeout(this.quietTimer);
    this.quietTimer = 0;
  }

  armQuietNudge() {
    this.clearQuietNudge();
    // Ma'ruzada o'quvchidan javob kutilmaydi — eslatma faqat savol-javobda
    if (this.inLecture() || this.snap.paused || this.ending || this.completing || this.snap.status !== "live") return;
    // "Savolingiz bormi?" bosqichida jimlik — imtihonga tezroq o'tiladi
    const delay = this.snap.phase === "exam" && !this.snap.currentQuestionId ? QA_OPEN_NUDGE_MS : QUIET_NUDGE_MS;
    this.quietTimer = setTimeout(() => {
      this.quietTimer = 0;
      if (this.snap.paused || this.playback?.isActive() || !this.client?.isReady()) return;
      if (this.unansweredNudges >= MAX_UNANSWERED_NUDGES) {
        // O'quvchi uzoqlashgan — darsni pauzaga qo'yamiz (keraksiz sarf bo'lmasin)
        this.togglePause().then(() => this.set({ nudgePaused: true }));
        return;
      }
      this.unansweredNudges += 1;
      this.sendControl("QUIET");
    }, delay);
  }

  // ---- vositalar (tool calls) ---------------------------------------------

  enqueueToolCalls(calls) {
    this.noteModelOutput();
    this.finalizeStudent();
    // Vosita javobi kutilayotganda ma'ruzaning keyingi qismi so'ralmaydi
    this.toolsInFlight += calls.length;
    const epoch = this.connEpoch;
    this.toolQueue = this.toolQueue.then(async () => {
      for (const fc of calls) {
        try {
          if (this.destroyed || this.cancelledTools.has(fc.id)) continue;
          let response;
          try {
            response = await this.runTool(fc);
          } catch (err) {
            response = { ok: false, error: String(err?.message || err) };
          }
          // epoch: chaqiruv uzilgan ulanishda qolgan — natijasi davom etish izohida aytiladi
          if (this.destroyed || epoch !== this.connEpoch || this.cancelledTools.has(fc.id)) continue;
          liveDebug("tool", fc.name, fc.args || {}, { ok: response?.ok !== false, reason: response?.reason || response?.error || "" });
          this.client?.sendToolResponse([{ id: fc.id, name: fc.name, response }]);
          this.lastToolResponseAt = Date.now();
          // Vosita javobidan keyin ustoz gapirishi kerak
          if (!this.ending) this.expectReply();
        } finally {
          this.toolsInFlight = Math.max(0, this.toolsInFlight - 1);
        }
      }
    });
  }

  async runTool(fc) {
    const args = fc.args || {};
    switch (fc.name) {
      case "start_section": {
        if (!this.sections.length) return { ok: false, error: "no sections" };
        if (!this.inLecture()) {
          return { ok: false, error: "The lecture is over. Stay in the question-and-answer part and answer briefly." };
        }
        const index = clampInt(args.section_index, 0, this.sections.length - 1);
        const { phase, sectionIndex, completedSections } = this.snap;
        const completed = new Set(completedSections);
        if (phase === "teaching" && index !== sectionIndex) completed.add(sectionIndex);
        this.set({ phase: "teaching", sectionIndex: index, completedSections: [...completed].sort((a, b) => a - b) });
        this.progressDirty = true;
        const budget = this.lecturePlan.sectionSeconds[index];
        return {
          ok: true,
          section_index: index,
          title: this.sections[index].title,
          ...(budget ? { time_budget: formatClock(budget) } : {}),
          lecture_time: formatClock(this.getLectureSeconds()),
        };
      }
      case "end_lecture":
        return this.endLecture(args.reason);
      case "start_exam": {
        // Ma'ruza paytida imtihonga o'tish — xuddi ma'ruzani tugatish kabi tekshiriladi
        if (this.inLecture()) {
          const ended = this.endLecture("completed");
          if (!ended.ok) return examNotStarted(ended);
          // Ma'ruza shu chaqiruv bilan tugadi — o'quvchi o'z savollarini bera olmagan bo'lsa, avval shu qism
          if (!this.studentSpokeRecently()) return studentQuestionsFirst();
        }
        const answered = this.snap.evaluations.length;
        return { ok: true, questions_target: this.examTarget, already_answered: answered };
      }
      case "ask_exam_question": {
        const q = this.questions.find((item) => item.id === args.question_id);
        if (!q) return { ok: false, error: "unknown question_id" };
        if (this.inLecture()) {
          const ended = this.endLecture("completed");
          if (!ended.ok) return examNotStarted(ended);
          if (!this.studentSpokeRecently()) return studentQuestionsFirst();
        }
        if (this.isClass) {
          const refusal = this.classQuestionRefusal(q);
          if (refusal) return refusal;
        }
        this.set({ phase: "exam", currentQuestionId: q.id });
        this.progressDirty = true;
        if (this.moodPriority() < 1) this.setMood("curious", 9000, 0);
        return this.isClass ? { ok: true, student: this.snap.currentStudent } : { ok: true };
      }
      case "register_student":
        return this.registerStudent(args);
      case "finish_exam_question":
        return this.finishQuestion(args);
      case "end_lesson":
        this.onEndLesson();
        return { ok: true };
      default:
        return { ok: false, error: "unknown tool" };
    }
  }

  async finishQuestion(args) {
    const q = this.questions.find((item) => item.id === args.question_id);
    if (!q) return { ok: false, error: "unknown question_id" };
    let answerLines = this.snap.lines.filter((l) => l.role === "student" && !l.history && l.questionId === q.id);
    if (!answerLines.length) {
      // Ustoz savolni ask_exam_question'siz bergan: savol-javobdagi oxirgi belgilanmagan javoblarni olamiz
      answerLines = this.snap.lines
        .filter((l) => l.role === "student" && !l.history && l.phase === "exam" && !l.questionId)
        .slice(-3);
    }
    if (this.snap.currentQuestionId !== q.id) this.set({ currentQuestionId: q.id });
    const answerText = answerLines.map((l) => l.text).join(" ").slice(0, 4000);
    const modes = new Set(answerLines.map((l) => l.mode));
    const mode = modes.size > 1 ? "mixed" : modes.has("text") ? "text" : "voice";

    this.set({ evaluating: q.id, thinking: true });
    const request = submitTutorAnswer(
      this.sessionId,
      {
        questionId: q.id,
        answerText,
        liveSummary: String(args.student_answer_summary || "").slice(0, 1000),
        liveVerdict: String(args.verdict || ""),
        mode,
        ...(this.isClass ? { studentName: this.snap.currentStudent } : {}),
      },
      { timeoutMs: 60000 },
    ).then((res) => res.evaluation);

    const evaluation = await Promise.race([request, sleep(EVAL_WAIT_MS).then(() => null)]).catch(() => undefined);
    if (!evaluation) {
      // Baholash kechikdi yoki xato — ustoz o'zi qisqa fikr bildiradi, natija kelgach ekranda chiqadi
      request.then((ev) => this.applyEvaluation(ev)).catch(() => this.set({ evaluating: "", thinking: false }));
      return {
        ok: false,
        note: "The written evaluation is not ready yet. Give short, kind feedback based on your own judgement and continue.",
        next: this.examNextStep(q.id),
      };
    }
    this.applyEvaluation(evaluation);
    return {
      ok: true,
      score: evaluation.score,
      verdict: evaluation.verdict,
      correctPoints: evaluation.correctPoints,
      missingPoints: evaluation.missingPoints,
      improvements: evaluation.improvements,
      betterExample: evaluation.betterExample,
      recommendation: evaluation.recommendation,
      next: this.examNextStep(q.id),
    };
  }

  /** O'quvchi so'nggi daqiqa ichida gapirgan yoki yozganmi (masalan, "savollaringiz bormi?"ga javob bergan). */
  studentSpokeRecently() {
    return Date.now() - this.lastStudentAt < STUDENT_REPLY_WINDOW_MS;
  }

  // ---- sinf rejimi ---------------------------------------------------------

  /** Talabalar (baholangan javoblar bo'yicha): kalit → { name, ids }. extra — hozir tugagan savol. */
  classStudents(extra = null) {
    const map = new Map();
    const add = (name, id) => {
      const key = studentKey(name);
      if (!key) return;
      const entry = map.get(key) || { name: cleanName(name), ids: new Set() };
      entry.ids.add(id);
      map.set(key, entry);
    };
    for (const e of this.snap.evaluations) add(e.studentName, e.questionId);
    if (extra) add(extra.name, extra.questionId);
    return map;
  }

  unaskedQuestionIds(extraId = "") {
    const used = new Set(this.snap.evaluations.map((e) => e.questionId));
    if (extraId) used.add(extraId);
    return this.questions.filter((q) => !used.has(q.id)).map((q) => q.id);
  }

  registerStudent(args) {
    if (!this.isClass) return { ok: false, error: "This is a one-to-one lesson; there are no students to register." };
    const name = cleanName(args.name);
    if (!name) return { ok: false, error: "Ask the student to say their name clearly, then call register_student again." };
    if (this.inLecture()) {
      const ended = this.endLecture("completed");
      if (!ended.ok) return examNotStarted(ended);
    }
    const { students: maxStudents, perStudent } = this.classPlan;
    const students = this.classStudents();
    const existing = students.get(studentKey(name));
    if (!existing && students.size >= maxStudents) {
      return {
        ok: false,
        error: `All ${maxStudents} students have already answered. Summarise the results for the whole class, thank everyone, say goodbye and call end_lesson.`,
      };
    }
    if (existing && existing.ids.size >= perStudent) {
      return {
        ok: false,
        error: `${existing.name} has already answered all ${perStudent} of their questions. Thank them and invite a different student to the microphone.`,
      };
    }
    const shown = existing?.name || name;
    this.set({ phase: "exam", currentStudent: shown, currentQuestionId: "" });
    this.progressDirty = true;
    const number = existing ? [...students.keys()].indexOf(studentKey(name)) + 1 : students.size + 1;
    return {
      ok: true,
      student_name: shown,
      student_number: number,
      students_total: maxStudents,
      questions_for_this_student: perStudent,
      already_answered_by_this_student: existing?.ids.size || 0,
      next: `Greet ${shown} by name, then call ask_exam_question(question_id) before their first question. Not asked yet: ${this.unaskedQuestionIds().join(", ")}.`,
    };
  }

  /** Sinfda savol faqat qayd qilingan talabaga va faqat bir marta beriladi. */
  classQuestionRefusal(q) {
    const name = this.snap.currentStudent;
    if (!name) {
      return {
        ok: false,
        error: "No student is registered yet: invite a volunteer to the microphone, ask their name and call register_student(name) first. Then ask the question.",
      };
    }
    const taken = this.snap.evaluations.find((e) => e.questionId === q.id);
    if (taken && studentKey(taken.studentName) !== studentKey(name)) {
      return {
        ok: false,
        error: `This question was already answered by another student; choose a new one. Not asked yet: ${this.unaskedQuestionIds().join(", ")}.`,
      };
    }
    const mine = this.classStudents().get(studentKey(name));
    if (!taken && mine && mine.ids.size >= this.classPlan.perStudent) {
      return {
        ok: false,
        error: `${name} has already answered all ${this.classPlan.perStudent} of their questions. Thank them and invite the next volunteer (call register_student when they say their name).`,
      };
    }
    return null;
  }

  classNextStep(finishedId) {
    const name = this.snap.currentStudent;
    const students = this.classStudents(name ? { name, questionId: finishedId } : null);
    const count = students.get(studentKey(name))?.ids.size || 0;
    const left = this.unaskedQuestionIds(finishedId);
    const { students: maxStudents, perStudent } = this.classPlan;
    if (count < perStudent && left.length) {
      return `After the feedback, ask ${name} their next question (${count + 1} of ${perStudent}): call ask_exam_question(question_id) first. Not asked yet: ${left.join(", ")}.`;
    }
    if (students.size >= maxStudents || left.length < perStudent) {
      return `That was ${name}'s last question and the last student. After the feedback, thank ${name}, summarise for the whole class what went well and what to review, thank everyone and the teacher, say goodbye and then call end_lesson. Do not say anyone's grade aloud.`;
    }
    return `That was ${name}'s last question (${students.size} of ${maxStudents} students done). After the feedback, thank ${name} by name, ask the class to applaud, then invite the next volunteer to the microphone and call register_student when they say their name. Do not say the grade aloud.`;
  }

  /** finish_exam_question javobiga keyingi qadam: ustoz navbatdagi savolni ekranga chiqarishni unutmasin. */
  examNextStep(finishedId) {
    if (this.isClass) return this.classNextStep(finishedId);
    const answered = new Set(this.snap.evaluations.map((e) => e.questionId));
    answered.add(finishedId);
    if (answered.size >= this.examTarget) {
      return "That was the last exam question: after the feedback, summarise the result, say goodbye and then call end_lesson.";
    }
    const left = this.questions.filter((item) => !answered.has(item.id)).map((item) => item.id);
    return `After the feedback, choose the next question and call ask_exam_question(question_id) before you ask it, so the app shows it on screen. Not asked yet: ${left.join(", ")}.`;
  }

  applyEvaluation(evaluation) {
    if (!evaluation || this.destroyed) return;
    const evaluations = [...this.snap.evaluations.filter((e) => e.questionId !== evaluation.questionId), evaluation];
    this.set({ evaluations, lastEvaluation: evaluation, evaluating: "", thinking: false });
    if (evaluation.verdict === "correct") this.setMood("happy", 7000, 2);
    else this.setMood("supportive", 7000, 2);
  }

  onEndLesson() {
    if (this.ending) return;
    this.ending = true;
    this.clearQuietNudge();
    clearTimeout(this.finishFallback);
    (async () => {
      // Xayrlashuv ovozi oxirigacha eshitilsin
      await this.waitTurnComplete(15000);
      await this.playback?.drain(20000);
      await this.complete();
    })();
  }

  async complete() {
    if (this.completing) return;
    this.completing = true;
    clearTimeout(this.finishFallback);
    this.clearQuietNudge();
    this.clearLectureContinue();
    this.stopSpeechClock();
    this.set({ status: "finishing", thinking: false });
    this.client?.destroy();
    this.mic?.stop();
    this.finalizeStudent();
    this.finalizeTutor();
    this.progressDirty = true;
    await this.flushMessages();
    try {
      const res = await completeTutorSession(this.sessionId);
      if (this.destroyed) return;
      this.set({ status: "ended" });
      this.onCompleted?.(res.session);
    } catch (err) {
      if (this.destroyed) return;
      this.completing = false;
      this.set({
        status: "error",
        error: { code: "COMPLETE", message: err?.message || "Natijani tayyorlab bo'lmadi.", retry: "complete" },
      });
    }
  }

  // ---- saqlash ------------------------------------------------------------

  progressPayload() {
    const { phase, sectionIndex, completedSections, currentQuestionId, currentStudent } = this.snap;
    const lectureSeconds = Math.round(this.getLectureSeconds());
    this.savedLectureSeconds = lectureSeconds;
    return {
      phase,
      sectionIndex,
      completedSections,
      currentQuestionId,
      ...(this.isClass ? { currentStudent } : {}),
      lectureSeconds,
      resumeHandle: this.resumeHandle,
    };
  }

  flushMessages({ keepalive = false } = {}) {
    if (!this.started) return Promise.resolve();
    if (this.flushing && !keepalive) return this.flushing;
    const batch = this.pendingLines.splice(0, keepalive ? 30 : 80);
    if (!batch.length && !this.progressDirty) return Promise.resolve();
    this.progressDirty = false;
    const request = saveTutorMessages(
      this.sessionId,
      { messages: batch, progress: this.progressPayload() },
      { keepalive },
    ).catch(() => {
      if (keepalive) return;
      this.pendingLines.unshift(...batch);
      if (this.pendingLines.length > 300) this.pendingLines.splice(0, this.pendingLines.length - 300);
      this.progressDirty = true;
    });
    if (keepalive) return request;
    this.flushing = request.finally(() => {
      this.flushing = null;
    });
    return this.flushing;
  }
}

/** Ma'ruza paytida imtihon boshlanmoqchi bo'ldi, lekin rad etildi: savol ro'yxatga olinmaganini aniq aytamiz. */
/** Talaba ismi: ortiqcha belgilarsiz, 60 belgigacha (server ham xuddi shunday tozalaydi). */
function cleanName(value) {
  return String(value ?? "")
    .replace(/[\u0000-\u001f<>[\]{}]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60);
}

const studentKey = (name) => cleanName(name).toLocaleLowerCase("uz");

function studentQuestionsFirst() {
  return {
    ok: false,
    reason: "student_questions_first",
    instruction:
      "The lecture is over now, but the exam has not started and no question was registered. First say in one sentence that the lecture is over, ask whether the student has any questions about the lesson and wait for the answer. Call start_exam only after that, and ask_exam_question before each exam question.",
  };
}

function examNotStarted(rejection) {
  return {
    ...rejection,
    instruction: `${rejection.instruction} The exam has not started and no question was registered: ask exam questions only later, in the question-and-answer part, calling ask_exam_question before each one.`,
  };
}
