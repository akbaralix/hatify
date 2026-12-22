import { createLiveTutorClient, preloadLiveSdk } from "./liveTutorClient.js";
import {
  startMicCapture,
  describeMicError,
  isMicSupported,
  bufferToBase64,
  base64ToBuffer,
  createEchoGate,
} from "./audioCapture.js";
import { createPlayback, getOutputLatency } from "./audioPlayback.js";
import { saveTutorMessages, submitTutorAnswer, completeTutorSession } from "../../../../api/aiTutorApi.js";
import { cleanTranscript } from "../tutorUtils.js";

/**
 * Jonli dars boshqaruvchisi: mikrofon, ustoz ovozi, Gemini Live ulanishi, vositalar (tool calls),
 * imtihon baholash, suhbat matnini saqlash. React'dan mustaqil — UI useSyncExternalStore orqali
 * faqat "snapshot" ni o'qiydi, shuning uchun eskirgan closure muammolari bo'lmaydi.
 */

const SAVE_INTERVAL_MS = 8000;
const QUIET_NUDGE_MS = 30000;
const MAX_UNANSWERED_NUDGES = 2;
const EVAL_WAIT_MS = 14000;
const FINISH_FALLBACK_MS = 35000;
const KEEPALIVE_MS = 25000;
const THINKING_AFTER_SPEECH_MS = 700;
// O'quvchi ustozni bo'lganda eski navbatning yo'ldagi ovozi/matni tashlanadigan eng uzoq vaqt
// (odatda server 0.1-0.3 s ichida "interrupted" yoki "turnComplete" yuboradi)
const SKIP_OLD_TURN_MAX_MS = 2000;
// Shuncha vaqt ustozdan hech narsa kelmagan bo'lsa, "ochiq navbat" belgisi eskirgan deb hisoblanadi
const OPEN_TURN_STALE_MS = 4000;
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
      evaluations,
      lastEvaluation: null,
      mood: "neutral",
      canReplay: false,
      finishRequested: false,
      nudgePaused: false,
    };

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

  set(partial) {
    this.snap = { ...this.snap, ...partial };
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
    preloadLiveSdk();

    await this.startMic();
    await resumed;
    if (this.destroyed) return;

    this.client = createLiveTutorClient({
      sessionId: this.sessionId,
      onMessage: (msg) => this.onMessage(msg),
      onConnected: (info) => this.onConnected(info),
      onStatus: (status) => {
        if (this.completing) return;
        if (status === "reconnecting") this.bufferAudio = true;
        this.set({ status });
      },
      onHandle: (handle) => {
        this.resumeHandle = handle;
        this.progressDirty = true;
      },
      onFatal: (err) => this.onFatal(err),
      beforeConnect: () => this.flushMessages(),
    });

    this.saveTimer = setInterval(() => this.flushMessages(), SAVE_INTERVAL_MS);
    this.keepaliveTimer = setInterval(() => {
      if (this.snap.paused || this.snap.micState !== "on") this.client?.sendAudio(SILENCE_B64);
    }, KEEPALIVE_MS);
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
    this.set({ volume: v });
  }

  async togglePause() {
    if (!this.ctx) return;
    if (this.snap.paused) {
      await this.ctx.resume().catch(() => {});
      this.unansweredNudges = 0;
      this.set({ paused: false, nudgePaused: false });
    } else {
      this.clearQuietNudge();
      this.client?.sendAudioStreamEnd();
      this.gate.reset();
      await this.ctx.suspend().catch(() => {});
      this.set({ paused: true });
    }
  }

  /** "To'xtat" — ustozni bo'lib, o'quvchi gapirmoqchi. */
  interrupt() {
    if (!this.playback?.isActive()) return;
    this.cutTutorTurn();
    this.sendControl("STOP");
  }

  replay() {
    if (this.playback?.isActive() || this.snap.paused) return;
    this.clearQuietNudge();
    this.playback?.replay();
  }

  next() {
    this.cutTutorTurn();
    this.sendControl("NEXT");
  }

  startExam() {
    this.cutTutorTurn();
    this.sendControl("EXAM");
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
    this.setThinking();
    return true;
  }

  /** O'quvchi yozayotganini bildiradi — "jimlik" eslatmasi kechiktiriladi. */
  noteTyping() {
    if (this.quietTimer) this.armQuietNudge();
  }

  reconnect() {
    if (this.snap.status === "error" && this.snap.error?.retry === "complete") {
      this.completing = false;
      this.complete();
      return;
    }
    this.client?.reconnectNow();
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.flushMessages({ keepalive: true });
    clearInterval(this.saveTimer);
    clearInterval(this.keepaliveTimer);
    clearTimeout(this.finishFallback);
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

  onConnected({ resumed, reason, midTurn }) {
    if (this.completing) return;
    // Yangi ulanishda eski navbatning yopilish xabari kelmaydi — tashlashni to'xtatamiz
    this.endSkipOldTurn();
    this.set({ status: "live", error: null });
    if (!resumed || !this.heardTutor) {
      // Yangi suhbat: tizim ko'rsatmasida dars holati bor — ustoz o'zi davom ettiradi.
      // Ulanish ustozning birinchi javobidan oldin uzilgan bo'lsa ham START: o'quvchi hali hech narsa
      // eshitmagan — "aloqa uzildi" deb boshlash o'rinsiz.
      this.sendControl("START");
    } else if (reason !== "rotate" || midTurn) {
      this.sendControl("RECONNECTED");
    }
    // Ulanish almashinuvi paytida o'quvchi gapirgan bo'lsa — yetkazamiz
    const pending = reason === "rotate" ? this.pendingAudio.splice(0) : [];
    this.pendingAudio.length = 0;
    this.bufferAudio = false;
    for (const c of pending) this.client.sendAudio(bufferToBase64(c.pcm));
  }

  onFatal(err) {
    if (this.completing) return;
    this.set({
      status: "error",
      error: { code: err.code || "LIVE_ERROR", message: err.message, retry: err.code === "DAILY_LIMIT" ? "" : "reconnect" },
    });
  }

  sendControl(command) {
    this.clearQuietNudge();
    return this.client?.sendText(`[HATIFY] ${command}`);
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
      this.set({ tutorSpeaking: true, thinking: false });
    } else {
      this.gate.reset();
      this.set({ tutorSpeaking: false });
      if (!this.tutorTurnOpen) this.armQuietNudge();
    }
  }

  // ---- server xabarlari ---------------------------------------------------

  onMessage(msg) {
    const sc = msg.serverContent;
    if (sc) {
      // O'quvchi bo'lgan eski navbatning qoldig'i (cutTutorTurn) — chegara xabarigacha tashlanadi
      const staleOutput = this.skipOldTurn;
      if (staleOutput && (sc.interrupted || sc.turnComplete)) this.endSkipOldTurn();
      if (sc.interrupted) {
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
      if (sc.turnComplete) this.onTurnComplete();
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
    this.lastModelOutputAt = Date.now();
    this.playback?.enqueue(base64ToBuffer(base64));
  }

  onTutorTranscript(text) {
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

  onTurnComplete() {
    this.finalizeStudent();
    this.finalizeTutor();
    this.playback?.endTurn();
    this.tutorTurnOpen = false;
    this.set({ canReplay: Boolean(this.playback?.hasReplay()) });
    const waiters = this.turnWaiters;
    this.turnWaiters = [];
    waiters.forEach((w) => w());
    if (!this.playback?.isActive()) this.armQuietNudge();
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
    const text = cleanTranscript(this.tutorBuffer).trim();
    this.tutorBuffer = "";
    this.tutorTurnOpen = false;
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
  }

  clearQuietNudge() {
    clearTimeout(this.quietTimer);
    this.quietTimer = 0;
  }

  armQuietNudge() {
    this.clearQuietNudge();
    if (this.snap.paused || this.ending || this.completing || this.snap.status !== "live") return;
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
    }, QUIET_NUDGE_MS);
  }

  // ---- vositalar (tool calls) ---------------------------------------------

  enqueueToolCalls(calls) {
    this.finalizeStudent();
    this.toolQueue = this.toolQueue.then(async () => {
      for (const fc of calls) {
        if (this.destroyed || this.cancelledTools.has(fc.id)) continue;
        let response;
        try {
          response = await this.runTool(fc);
        } catch (err) {
          response = { ok: false, error: String(err?.message || err) };
        }
        if (this.destroyed || this.cancelledTools.has(fc.id)) continue;
        this.client?.sendToolResponse([{ id: fc.id, name: fc.name, response }]);
      }
    });
  }

  async runTool(fc) {
    const args = fc.args || {};
    switch (fc.name) {
      case "start_section": {
        if (!this.sections.length) return { ok: false, error: "no sections" };
        const index = clampInt(args.section_index, 0, this.sections.length - 1);
        const { phase, sectionIndex, completedSections } = this.snap;
        const completed = new Set(completedSections);
        if (phase === "teaching" && index !== sectionIndex) completed.add(sectionIndex);
        this.set({ phase: "teaching", sectionIndex: index, completedSections: [...completed].sort((a, b) => a - b) });
        this.progressDirty = true;
        return { ok: true, section_index: index, title: this.sections[index].title };
      }
      case "start_exam": {
        const { phase, sectionIndex, completedSections } = this.snap;
        const completed = new Set(completedSections);
        if (phase === "teaching") completed.add(sectionIndex);
        this.set({ phase: "exam", completedSections: [...completed].sort((a, b) => a - b) });
        this.progressDirty = true;
        const answered = this.snap.evaluations.length;
        return { ok: true, questions_target: this.examTarget, already_answered: answered };
      }
      case "ask_exam_question": {
        const q = this.questions.find((item) => item.id === args.question_id);
        if (!q) return { ok: false, error: "unknown question_id" };
        this.set({ phase: "exam", currentQuestionId: q.id });
        this.progressDirty = true;
        if (this.moodPriority() < 1) this.setMood("curious", 9000, 0);
        return { ok: true };
      }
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
    const answerLines = this.snap.lines.filter((l) => l.role === "student" && !l.history && l.questionId === q.id);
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
    };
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
    const { phase, sectionIndex, completedSections, currentQuestionId } = this.snap;
    return { phase, sectionIndex, completedSections, currentQuestionId, resumeHandle: this.resumeHandle };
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
