import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  TbAlertTriangle,
  TbArrowLeft,
  TbBulb,
  TbCheck,
  TbClock,
  TbDownload,
  TbFileTypePdf,
  TbHeadphones,
  TbInfoCircle,
  TbLanguage,
  TbMessageCircle,
  TbMicrophone,
  TbPlayerPlay,
  TbPresentation,
  TbRefresh,
  TbSchool,
  TbTargetArrow,
  TbUsersGroup,
} from "react-icons/tb";
import TutorAvatar from "./avatar/TutorAvatar.jsx";
import CreateLessonForm from "./components/CreateLessonForm.jsx";
import LessonReport from "./components/LessonReport.jsx";
import LiveLesson from "./components/LiveLesson.jsx";
import ConfirmDialog from "../../../components/ConfirmDialog/ConfirmDialog.jsx";
import EmptyState from "../../../components/EmptyState/EmptyState.jsx";
import { toast } from "../../../components/Toast/toast.js";
import {
  fetchTutorBlob,
  getTutorSession,
  getTutorTranscript,
  restartTutorSession,
  tutorFilePath,
} from "../../../api/aiTutorApi.js";
import { LiveTutorController } from "./live/liveTutorController.js";
import { preloadLiveSdk } from "./live/liveTutorClient.js";
import { isMicSupported } from "./live/audioCapture.js";
import {
  ANALYSIS_STAGES,
  STATUS_LABELS,
  formatBytes,
  languageLabel,
  lessonProgress,
  isClassLesson,
  levelLabel,
} from "./tutorUtils.js";
import "./aiTutor.css";
import "./AiTutorSession.css";

const TIPS = [
  "Avval ustoz mavzuni butun sinfga to‘liq tushuntiradi, so‘ng savol-javob boshlanadi.",
  "Dars davomida talabalar istalgan payt mikrofonga kelib, ustozni to‘xtatib savol berishi mumkin.",
  "Mavzu tushunarsiz qolsa, “yana bir bor tushuntiring” deng — ustoz boshqa misol bilan tushuntiradi.",
  "Kompyuterni karnayga ulang va mikrofonni talabalar yaqinlashib gapira oladigan joyga qo‘ying.",
  "Savol-javobda talabalar navbat bilan ismini aytib javob beradi, har biriga alohida baho qo‘yiladi.",
  "Dars joyi saqlanadi — tanaffusda chiqib, keyinroq davom ettirishingiz mumkin.",
];

function useElapsed(since, active) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return undefined;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [active]);
  if (!since) return 0;
  return Math.max(0, Math.round((now - new Date(since).getTime()) / 1000));
}

function AnalysisProgress({ session }) {
  const elapsed = useElapsed(session.analysisStartedAt, true);
  const [tip, setTip] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setTip((i) => (i + 1) % TIPS.length), 7000);
    return () => clearInterval(t);
  }, []);
  // "retrying" — AI xizmati vaqtincha band, server tahlilni o'zi qayta boshlaydi
  const retrying = session.stage === "retrying";
  const stageId = retrying ? "analyzing" : session.stage || "queued";
  const current = Math.max(0, ANALYSIS_STAGES.findIndex((s) => s.id === stageId));
  const minutes = Math.floor(elapsed / 60);
  const seconds = String(elapsed % 60).padStart(2, "0");

  return (
    <section className="tutor-analysis" aria-live="polite">
      <div className="tutor-analysis__avatar">
        <TutorAvatar activity="thinking" label="AI ustoz materialni o‘rganmoqda" />
      </div>
      <h2>Ustoz materialingizni o‘rganmoqda</h2>
      <p className="tutor-analysis__lead">
        Matn, jadval va rasmlar o‘qilib, eng muhim tushunchalar, dars rejasi, misollar va imtihon savollari tayyorlanmoqda.
      </p>
      <ol className="tutor-analysis__stages">
        {ANALYSIS_STAGES.map((stage, i) => {
          const state = i < current ? "done" : i === current ? "active" : "todo";
          return (
            <li key={stage.id} className={`is-${state}`}>
              <span className="tutor-analysis__dot" aria-hidden="true">
                {state === "done" ? <TbCheck /> : state === "active" ? <span className="ui-spinner" /> : i + 1}
              </span>
              <span>
                {stage.label}
                {stage.id === "queued" && state === "active" && session.queuePosition > 1
                  ? ` — ${session.queuePosition}-o‘rindasiz`
                  : ""}
              </span>
            </li>
          );
        })}
      </ol>
      {retrying && (
        <p className="tutor-analysis__retry" role="status">
          <TbRefresh aria-hidden="true" /> AI xizmati hozir band — bir necha soniyadan so‘ng avtomatik qayta urinamiz.
        </p>
      )}
      <p className="tutor-analysis__time">
        <TbClock aria-hidden="true" /> {minutes}:{seconds} · odatda 1–2 daqiqa davom etadi. Sahifani yopsangiz ham tahlil davom etadi.
      </p>
      <p className="tutor-analysis__tip" key={tip}>
        <TbBulb aria-hidden="true" /> {TIPS[tip]}
      </p>
    </section>
  );
}

async function downloadOriginal(sessionId, material) {
  try {
    const blob = await fetchTutorBlob(tutorFilePath(sessionId, material._id));
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = material.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  } catch (err) {
    toast.error(err?.message || "Faylni yuklab bo‘lmadi");
  }
}

function LessonOverview({ session, materials, onStart, onRestart, preparing = false }) {
  const lesson = session.lesson || {};
  const sections = lesson.sections || [];
  const concepts = lesson.concepts || [];
  const progress = session.progress || {};
  const completed = new Set(progress.completedSections || []);
  const started = session.status === "in_progress" && (completed.size > 0 || (session.evaluations || []).length > 0 || progress.phase !== "overview");
  const examTarget = Math.min(session.examTarget || 5, (lesson.examQuestions || []).length);
  // Ma'ruza (server rejasi bo'yicha) + savol-javob (har savolga ~2 daqiqa)
  const lectureMinutes = Math.round((session.lecturePlan?.targetSeconds || 540) / 60);
  const minutes = lectureMinutes + examTarget * 2;
  const percent = lessonProgress({
    sectionCount: sections.length,
    completedSections: completed.size,
    answeredCount: (session.evaluations || []).length,
    questionCount: (lesson.examQuestions || []).length,
    examTarget: session.examTarget || 5,
    status: session.status,
  });
  const micOk = isMicSupported();
  const isClass = isClassLesson(session);
  const plan = session.classPlan || { students: 0, perStudent: 1 };

  return (
    <div className="tutor-overview">
      <section className="tutor-overview__hero">
        <div className="tutor-overview__avatar">
          <TutorAvatar activity="idle" label="Hatify AI ustoz" />
        </div>
        <div className="tutor-overview__intro">
          <div className="tutor-overview__chips">
            {isClass && (
              <span className="tutor-chip tutor-chip--class">
                <TbUsersGroup aria-hidden="true" /> Sinf uchun
              </span>
            )}
            <span className="tutor-chip">
              <TbSchool aria-hidden="true" /> {levelLabel(session.level)}
            </span>
            <span className="tutor-chip">
              <TbLanguage aria-hidden="true" /> {languageLabel(session.language)}
            </span>
            <span className="tutor-chip">
              <TbClock aria-hidden="true" /> ~{minutes} daqiqa
            </span>
          </div>
          <h1>{session.title}</h1>
          {lesson.summary && <p className="tutor-overview__summary">{lesson.summary}</p>}
          {started && (
            <div className="tutor-overview__progress">
              <span className="tutor-overview__bar" aria-hidden="true">
                <span style={{ width: `${percent}%` }} />
              </span>
              <span>{percent}% bajarildi</span>
            </div>
          )}
          <div className="tutor-overview__actions">
            <button
              type="button"
              className="ui-btn ui-btn--primary tutor-overview__start"
              onClick={onStart}
              disabled={preparing}
              aria-busy={preparing || undefined}
            >
              {preparing ? <span className="ui-spinner" aria-hidden="true" /> : <TbPlayerPlay aria-hidden="true" />}{" "}
              {started ? "Darsni davom ettirish" : "Darsni boshlash"}
            </button>
            {started && (
              <button type="button" className="ui-btn ui-btn--ghost" onClick={onRestart}>
                <TbRefresh aria-hidden="true" /> Boshidan boshlash
              </button>
            )}
          </div>
        </div>
      </section>

      <div className="tutor-overview__grid">
        <div className="tutor-overview__main">
          <section className="tutor-overview__card">
            <h2>
              <TbTargetArrow aria-hidden="true" /> Dars rejasi
            </h2>
            <ol className="tutor-plan">
              {sections.map((sec, i) => (
                <li key={sec.id || i} className={completed.has(i) ? "is-done" : ""}>
                  <span className="tutor-plan__num" aria-hidden="true">
                    {completed.has(i) ? <TbCheck /> : i + 1}
                  </span>
                  <div>
                    <strong>{sec.title}</strong>
                    {sec.objective && <p>{sec.objective}</p>}
                  </div>
                </li>
              ))}
              {examTarget > 0 && (
                <li className={`tutor-plan__exam ${session.evaluations?.length >= examTarget ? "is-done" : ""}`}>
                  <span className="tutor-plan__num" aria-hidden="true">
                    {session.evaluations?.length >= examTarget ? <TbCheck /> : <TbMessageCircle />}
                  </span>
                  <div>
                    <strong>Savol-javob</strong>
                    <p>
                      {isClass
                        ? `Dars tugagach: avval talabalarning savollariga javob beriladi, so‘ng ${plan.students} ta talaba navbat bilan ${plan.perStudent} tadan savolga javob beradi — har biri alohida baholanadi.`
                        : `Dars tugagach: avval savollaringizga javob beriladi, so‘ng ustoz ${examTarget} ta savol beradi — javoblaringiz mazmuni bo‘yicha baholanadi, oxirida batafsil hisobot.`}
                    </p>
                  </div>
                </li>
              )}
            </ol>
          </section>

          {concepts.length > 0 && (
            <section className="tutor-overview__card">
              <h2>Asosiy tushunchalar</h2>
              <div className="tutor-concepts">
                {concepts.map((c) => (
                  <span key={c.id} className={`tutor-concept tutor-concept--${c.difficulty || "medium"}`} title={c.definition}>
                    {c.name}
                  </span>
                ))}
              </div>
              {concepts.some((c) => c.difficulty === "hard") && (
                <p className="tutor-concepts__legend">Qizil ramkali — murakkabroq tushunchalar</p>
              )}
            </section>
          )}
        </div>

        <div className="tutor-overview__side">
          <section className="tutor-overview__card tutor-overview__card--before">
            <h2>Boshlashdan oldin</h2>
            {isClass ? (
              <ul className="tutor-overview__hints">
                <li>
                  <TbClock aria-hidden="true" /> Ustoz mavzuni ~{lectureMinutes} daqiqa davomida butun auditoriyaga tushuntiradi —
                  talabalar istalgan payt mikrofonga kelib savol berishi mumkin.
                </li>
                <li>
                  <TbUsersGroup aria-hidden="true" /> Oxirida {plan.students} ta talaba navbat bilan mikrofonga chiqib, ismini aytadi va{" "}
                  {plan.perStudent} tadan savolga javob beradi. Har biriga alohida baho qo‘yiladi — baholar ekranda emas, sizning
                  hisobotingizda chiqadi.
                </li>
                <li>
                  <TbMicrophone aria-hidden="true" /> Kompyuterni karnayga (yoki proyektorga) ulang, mikrofonni talabalar yaqinlashib
                  gapira oladigan joyga qo‘ying.
                </li>
              </ul>
            ) : (
              <ul className="tutor-overview__hints">
                <li>
                  <TbClock aria-hidden="true" /> Avval ustoz mavzuni ~{lectureMinutes} daqiqa davomida to‘liq tushuntiradi — savolingiz
                  bo‘lsa, istalgan payt to‘xtatib so‘rashingiz mumkin. Dars tugagach savol-javob boshlanadi.
                </li>
                <li>
                  <TbMicrophone aria-hidden="true" />
                  {micOk
                    ? "Mikrofonga ruxsat so‘raladi — ustoz bilan ovozda gaplashasiz. Ruxsat bermasangiz, javoblarni yozib ham yuborishingiz mumkin."
                    : "Bu brauzerda mikrofon ishlamaydi — javoblarni yozib yuborasiz. Ovozli suhbat uchun Chrome, Edge yoki Safari'dan foydalaning."}
                </li>
                <li>
                  <TbHeadphones aria-hidden="true" /> Quloqchin bilan suhbat yanada tabiiy bo‘ladi.
                </li>
              </ul>
            )}
          </section>

          <section className="tutor-overview__card">
            <h2>Materiallar</h2>
            <ul className="tutor-materials">
              {materials.map((m) => (
                <li key={m._id}>
                  <span className={`tutor-file__icon tutor-file__icon--${m.kind}`} aria-hidden="true">
                    {m.kind === "pdf" ? <TbFileTypePdf /> : <TbPresentation />}
                  </span>
                  <span className="tutor-materials__info">
                    <span className="tutor-materials__name" title={m.name}>
                      {m.name}
                    </span>
                    <span className="tutor-materials__meta">
                      {m.unitCount} {m.unitType === "page" ? "sahifa" : "slayd"} · {formatBytes(m.size)}
                    </span>
                  </span>
                  {m.hasOriginal && (
                    <button
                      type="button"
                      className="tutor-icon-btn"
                      onClick={() => downloadOriginal(session._id, m)}
                      aria-label={`${m.name} — yuklab olish`}
                      title="Yuklab olish"
                    >
                      <TbDownload />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </section>

          {lesson.warnings?.length > 0 && (
            <details className="tutor-overview__card tutor-warnings">
              <summary>
                <TbInfoCircle aria-hidden="true" /> Materialdagi e’tiborli joylar ({lesson.warnings.length})
              </summary>
              <ul>
                {lesson.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </details>
          )}
        </div>
      </div>
    </div>
  );
}

/** /oyinlar/ai-tutor/:sessionId — tahlil, dars sharhi, jonli dars va hisobot. */
export default function AiTutorSession() {
  const { sessionId } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const queryKey = useMemo(() => ["aiTutor", "session", sessionId], [sessionId]);
  const [controller, setController] = useState(null);
  const controllerRef = useRef(null);
  const [confirmRestart, setConfirmRestart] = useState(false);
  const [restarting, setRestarting] = useState(false);
  const prevStatus = useRef("");

  const query = useQuery({
    queryKey,
    queryFn: ({ signal }) => getTutorSession(sessionId, { signal }),
    staleTime: 0,
    refetchInterval: (q) => (q.state.data?.session?.status === "analyzing" ? 2500 : false),
  });
  const session = query.data?.session;
  const materials = query.data?.materials || [];
  const status = session?.status;
  const lessonReady = status === "ready" || status === "in_progress";

  // Avvalgi suhbat (o'quvchi qaytganda transkript panelida ko'rinadi)
  const transcriptQuery = useQuery({
    queryKey: ["aiTutor", "transcript", sessionId],
    queryFn: ({ signal }) => getTutorTranscript(sessionId, { signal }),
    enabled: status === "in_progress",
    staleTime: 30_000,
  });

  useEffect(() => {
    if (lessonReady) preloadLiveSdk();
  }, [lessonReady]);

  useEffect(() => {
    if (prevStatus.current === "analyzing" && status === "ready") {
      toast.success("Dars tayyor! Boshlashingiz mumkin 🎉");
      queryClient.invalidateQueries({ queryKey: ["aiTutor", "sessions"] });
    } else if (prevStatus.current === "analyzing" && status === "failed") {
      queryClient.invalidateQueries({ queryKey: ["aiTutor", "sessions"] });
    }
    prevStatus.current = status || "";
  }, [status, queryClient]);

  // Sahifadan chiqilganda jonli dars to'xtatiladi (suhbat va joy saqlanadi)
  useEffect(() => () => controllerRef.current?.destroy(), []);

  const stopLive = useCallback(() => {
    controllerRef.current?.destroy();
    controllerRef.current = null;
    setController(null);
  }, []);

  const handleCompleted = useCallback(
    (updated) => {
      if (updated) queryClient.setQueryData(queryKey, (old) => (old ? { ...old, session: updated } : old));
      queryClient.invalidateQueries({ queryKey: ["aiTutor", "sessions"] });
      queryClient.invalidateQueries({ queryKey: ["aiTutor", "transcript", sessionId] });
      stopLive();
      window.scrollTo({ top: 0 });
    },
    [queryClient, queryKey, sessionId, stopLive],
  );

  /** Foydalanuvchi bosishi ichida: audio konteksti va mikrofon ruxsati shu yerda so'raladi. */
  const startLesson = () => {
    if (!session || controllerRef.current) return;
    const initialLines = (transcriptQuery.data?.messages || [])
      .filter((m) => m.role !== "system")
      .slice(-120)
      .map((m) => ({ role: m.role, text: m.text, mode: m.mode, at: m.at, questionId: m.questionId }));
    const c = new LiveTutorController(session, { onCompleted: handleCompleted, initialLines });
    controllerRef.current = c;
    setController(c);
    c.start();
  };

  const exitLesson = () => {
    stopLive();
    query.refetch();
    queryClient.invalidateQueries({ queryKey: ["aiTutor", "sessions"] });
    queryClient.invalidateQueries({ queryKey: ["aiTutor", "transcript", sessionId] });
  };

  const restart = async () => {
    setRestarting(true);
    try {
      const res = await restartTutorSession(sessionId);
      queryClient.setQueryData(queryKey, (old) => (old ? { ...old, session: res.session } : old));
      queryClient.removeQueries({ queryKey: ["aiTutor", "transcript", sessionId] });
      queryClient.invalidateQueries({ queryKey: ["aiTutor", "sessions"] });
      setConfirmRestart(false);
      window.scrollTo({ top: 0 });
    } catch (err) {
      toast.error(err?.message || "Darsni qayta boshlab bo‘lmadi");
    } finally {
      setRestarting(false);
    }
  };

  if (controller && session) {
    return <LiveLesson controller={controller} session={session} materials={materials} onExit={exitLesson} />;
  }

  let content;
  if (query.isLoading) {
    content = (
      <div className="tutor-page__loading" aria-busy="true">
        <div className="skeleton skeleton--title" />
        <div className="skeleton skeleton--card" />
        <div className="skeleton skeleton--card" />
      </div>
    );
  } else if (query.isError || !session) {
    const notFound = query.error?.status === 404;
    content = (
      <EmptyState
        tone="danger"
        icon={<TbAlertTriangle />}
        title={notFound ? "Dars topilmadi" : "Darsni yuklab bo‘lmadi"}
        description={notFound ? "Bu dars o‘chirilgan yoki sizga tegishli emas." : query.error?.message}
        action={
          <button
            type="button"
            className="ui-btn ui-btn--ghost"
            onClick={() => (notFound ? navigate("/oyinlar/ai-tutor") : query.refetch())}
          >
            {notFound ? "Darslarimga qaytish" : "Qayta urinish"}
          </button>
        }
      />
    );
  } else if (status === "draft" || status === "failed") {
    content = (
      <section className="tutor-panel">
        {status === "failed" && (
          <div className="tutor-failed" role="alert">
            <TbAlertTriangle aria-hidden="true" />
            <div>
              <strong>Tahlil yakunlanmadi</strong>
              <p>{session.error || "Materialni tahlil qilishda xatolik yuz berdi."}</p>
              <p className="tutor-failed__hint">Fayllarni tekshirib (masalan, skanerlangan yoki parolli emasligini), qayta urinib ko‘ring.</p>
            </div>
          </div>
        )}
        <div className="tutor-panel__head">
          <h2>{status === "failed" ? "Materiallar" : "Darsni tayyorlashni davom ettiring"}</h2>
        </div>
        <CreateLessonForm
          key={session._id}
          session={session}
          materials={materials}
          onStarted={() => query.refetch()}
        />
      </section>
    );
  } else if (status === "analyzing") {
    content = <AnalysisProgress session={session} />;
  } else if (status === "completed") {
    content = (
      <LessonReport
        session={session}
        onBack={() => navigate("/oyinlar/ai-tutor")}
        onRestart={() => setConfirmRestart(true)}
      />
    );
  } else if (lessonReady) {
    content = (
      <LessonOverview
        session={session}
        materials={materials}
        onStart={startLesson}
        onRestart={() => setConfirmRestart(true)}
        // Avvalgi suhbat yuklanguncha (bir lahza) — aks holda dars ichidagi "Matn" paneli tarixsiz ochiladi.
        // Darsni boshlash bosish ichida sinxron bo'lishi shart (audio va mikrofon ruxsati), shuning uchun kutib bo'lmaydi.
        preparing={transcriptQuery.isLoading}
      />
    );
  }

  return (
    <div className="tutor-page">
      <header className="tutor-topbar">
        <button type="button" className="tutor-back" onClick={() => navigate("/oyinlar/ai-tutor")}>
          <TbArrowLeft aria-hidden="true" /> <span>AI Tutor</span>
        </button>
        {session && (
          <>
            <span className="tutor-topbar__title">{session.title}</span>
            <span className={`tutor-badge tutor-badge--${status}`}>{STATUS_LABELS[status] || status}</span>
          </>
        )}
      </header>
      <main className="tutor-page__body">{content}</main>

      <ConfirmDialog
        open={confirmRestart}
        title="Darsni boshidan boshlaysizmi?"
        confirmLabel="Ha, boshidan"
        busy={restarting}
        onClose={() => setConfirmRestart(false)}
        onConfirm={restart}
      >
        Suhbat tarixi va imtihon natijalari tozalanadi. Dars rejasi va materiallar saqlanib qoladi.
      </ConfirmDialog>
    </div>
  );
}
