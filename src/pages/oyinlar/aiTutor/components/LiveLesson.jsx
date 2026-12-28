import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  TbAlertTriangle,
  TbArrowLeft,
  TbBadgeCc,
  TbCheck,
  TbFileCertificate,
  TbFlag,
  TbHeadphones,
  TbListDetails,
  TbMessageCircle,
  TbMicrophone,
  TbMicrophone2,
  TbMicrophoneOff,
  TbPlayerPause,
  TbPlayerPlay,
  TbPlayerSkipForward,
  TbPlayerStop,
  TbRefresh,
  TbRepeat,
  TbSend,
  TbVolume,
  TbVolumeOff,
  TbX,
} from "react-icons/tb";
import { Link } from "react-router-dom";
import { isProRequired } from "../../../../api/proApi.js";
import TutorAvatar from "../avatar/TutorAvatar.jsx";
import VisualCard from "./VisualCard.jsx";
import EvaluationCard from "./EvaluationCard.jsx";
import ConfirmDialog from "../../../../components/ConfirmDialog/ConfirmDialog.jsx";
import { formatClock } from "../live/lecturePacing.js";
import { useTelegramBackGuard } from "../../../../hooks/useTelegramBackGuard.js";
import "./LiveLesson.css";

function avatarActivity(s) {
  if (s.tutorSpeaking) return "speaking";
  if (s.status === "connecting" || s.status === "reconnecting") return "connecting";
  if (s.evaluating || s.thinking || s.status === "finishing") return "thinking";
  if (s.paused || s.status !== "live") return "idle";
  return s.micState === "on" ? "listening" : "idle";
}

const inLecturePhase = (s) => s.phase === "overview" || s.phase === "teaching";

function activityLabel(s) {
  if (s.status === "error") return "Xatolik yuz berdi";
  if (s.status === "finishing") return "Natijalar tayyorlanmoqda…";
  if (s.status === "connecting") return "Ustoz bilan bog‘lanilmoqda…";
  if (s.status === "reconnecting") return "Aloqa tiklanmoqda…";
  if (s.status === "offline") return s.tutorSpeaking ? "Aloqa uzildi — tiklanmoqda…" : "Internet kutilmoqda…";
  if (s.paused) return "Dars pauzada";
  if (inLecturePhase(s) && !s.finishRequested) {
    // Ma'ruzada o'quvchidan javob kutilmaydi — u faqat xohlasa savol beradi
    if (s.tutorSpeaking) return "Ustoz dars o‘tmoqda — savolingiz bo‘lsa, gapirib to‘xtating";
    if (s.studentSpeaking) return "Sizni eshityapti…";
    if (s.lectureListening) return "Tinglayapti — savolingiz bo‘lsa, ayting";
    return "Ustoz darsni davom ettirmoqda…";
  }
  if (s.tutorSpeaking) return "Ustoz gapirmoqda — istalgan payt gapirib to‘xtatishingiz mumkin";
  if (s.evaluating) return "Javobingiz baholanmoqda…";
  if (s.thinking) return "O‘ylayapti…";
  if (s.studentSpeaking) return "Sizni eshityapti…";
  if (s.micState === "on") return "Tinglayapti — gapiring";
  return "Javobingizni yozib yuboring";
}

const NO_SECTIONS = [];
const CONNECTION = {
  idle: { tone: "wait", label: "Tayyorlanmoqda" },
  connecting: { tone: "wait", label: "Ulanmoqda" },
  live: { tone: "ok", label: "Jonli" },
  reconnecting: { tone: "wait", label: "Qayta ulanmoqda" },
  offline: { tone: "bad", label: "Aloqa yo‘q" },
  finishing: { tone: "wait", label: "Yakunlanmoqda" },
  ended: { tone: "ok", label: "Yakunlandi" },
  error: { tone: "bad", label: "Xatolik" },
};

/** Subtitr uchun matnning oxirgi qismi (uzun javobda eng so'nggi gaplar). */
function captionTail(text, max = 260) {
  if (text.length <= max) return text;
  const cut = text.slice(-max);
  const firstSpace = cut.indexOf(" ");
  return `…${cut.slice(firstSpace > 0 ? firstSpace + 1 : 0)}`;
}

/** Ma'ruza vaqti (ustoz gapirgan vaqt). Har soniyada faqat shu kichik komponent qayta chiziladi. */
function LectureClock({ controller }) {
  const [seconds, setSeconds] = useState(() => Math.floor(controller.getLectureSeconds()));
  useEffect(() => {
    const t = setInterval(() => setSeconds(Math.floor(controller.getLectureSeconds())), 500);
    return () => clearInterval(t);
  }, [controller]);
  return <span className="live-progress__clock">{formatClock(seconds)}</span>;
}

function MicButton({ controller, s }) {
  const ref = useRef(null);
  useEffect(() => {
    let raf = 0;
    const loop = () => {
      ref.current?.style.setProperty("--level", controller.getMicLevel().toFixed(3));
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [controller]);

  const on = s.micState === "on";
  const unavailable = ["denied", "unsupported", "error", "off"].includes(s.micState);
  const label = on ? "Mikrofonni o‘chirish" : unavailable ? "Mikrofonni yoqishga urinish" : "Mikrofonni yoqish";
  return (
    <button
      ref={ref}
      type="button"
      className={`live-mic ${on ? "is-on" : "is-off"} ${unavailable ? "is-unavailable" : ""} ${s.studentSpeaking ? "is-hearing" : ""}`}
      onClick={() => controller.toggleMic()}
      aria-pressed={on}
      aria-label={label}
      title={`${label} (M)`}
      disabled={s.paused || s.status === "finishing"}
    >
      <span className="live-mic__ring" aria-hidden="true" />
      {on ? <TbMicrophone aria-hidden="true" /> : <TbMicrophoneOff aria-hidden="true" />}
    </button>
  );
}

function DockButton({ icon, label, onClick, disabled, active, className = "", hotkey }) {
  return (
    <button
      type="button"
      className={`live-dock__btn ${active ? "is-active" : ""} ${className}`}
      onClick={onClick}
      disabled={disabled}
      aria-pressed={active === undefined ? undefined : active}
      title={hotkey ? `${label} (${hotkey})` : label}
    >
      <span className="live-dock__icon" aria-hidden="true">
        {icon}
      </span>
      <span className="live-dock__label">{label}</span>
    </button>
  );
}

function Transcript({ lines, onClose }) {
  const endRef = useRef(null);
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [lines.length]);
  const firstLive = lines.findIndex((l) => !l.history);
  return (
    <aside className="live-transcript" aria-label="Suhbat matni">
      <header className="live-transcript__head">
        <h3>Suhbat matni</h3>
        <button type="button" className="tutor-icon-btn" onClick={onClose} aria-label="Yopish">
          <TbX />
        </button>
      </header>
      <div className="live-transcript__list">
        {lines.length === 0 && <p className="live-transcript__empty">Suhbat boshlanishi bilan matni shu yerda paydo bo‘ladi.</p>}
        {lines.map((line, i) => (
          <div key={line.id}>
            {i === firstLive && firstLive > 0 && <div className="live-transcript__divider">Bugungi dars</div>}
            <div className={`live-line live-line--${line.role} ${line.history ? "is-history" : ""}`}>
              <span className="live-line__who">{line.role === "tutor" ? "Ustoz" : line.role === "student" ? "Siz" : "Tizim"}</span>
              <p>{line.text}</p>
            </div>
          </div>
        ))}
        <div ref={endRef} />
      </div>
    </aside>
  );
}

/**
 * Jonli ovozli dars ekrani. Barcha mantiq LiveTutorController'da; bu yerda faqat ko'rinish.
 */
export default function LiveLesson({ controller, session, materials, onExit }) {
  const s = useSyncExternalStore(controller.subscribe, controller.getSnapshot);
  const lesson = session.lesson || {};
  const sections = lesson.sections || NO_SECTIONS;
  const questions = lesson.examQuestions || [];
  const [showTranscript, setShowTranscript] = useState(false);
  const [showText, setShowText] = useState(false);
  const [captions, setCaptions] = useState(true);
  const [text, setText] = useState("");
  const [confirm, setConfirm] = useState(null); // "exit" | "finish"
  const lastVolume = useRef(1);
  const textRef = useRef(null);

  useTelegramBackGuard(s.status !== "ended", {
    message: "Darsdan chiqasizmi? Joyingiz saqlanadi.",
    onConfirm: onExit,
  });

  const micUnavailable = ["denied", "unsupported", "error"].includes(s.micState);
  const textOpen = showText || micUnavailable;

  useEffect(() => {
    if (showText) textRef.current?.focus();
  }, [showText]);

  // Klaviatura: M — mikrofon, Esc — ustozni to'xtatish
  useEffect(() => {
    const onKey = (e) => {
      const tag = e.target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || e.target?.isContentEditable) return;
      if (e.key === "m" || e.key === "M" || e.key === "ь" || e.key === "Ь") {
        e.preventDefault();
        controller.toggleMic();
      } else if (e.key === "Escape" && controller.getSnapshot().tutorSpeaking) {
        controller.interrupt();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [controller]);

  const examAnswered = s.evaluations.filter((e) => questions.some((q) => q.id === e.questionId)).length;
  const examTarget = controller.examTarget;
  const currentQuestion = questions.find((q) => q.id === s.currentQuestionId);
  // Hozir nechanchi savol: javob berilganlar + (joriy savol hali baholanmagan bo'lsa) 1
  const currentUnanswered = currentQuestion && !s.evaluations.some((e) => e.questionId === currentQuestion.id);
  const questionNumber = Math.min(examAnswered + (currentUnanswered ? 1 : 0), examTarget);
  // Joriy savolga javob berib bo'lingan (baholanmoqda yoki baholandi) — ustoz keyingisini beradi
  const currentDone = Boolean(currentQuestion && (!currentUnanswered || s.evaluating === currentQuestion.id));
  const currentSection = sections[s.sectionIndex];
  const inExam = s.phase === "exam";
  const topic = inExam ? "Savol-javob" : s.phase === "teaching" ? currentSection?.title : "Tanishuv";
  const lectureTarget = Math.round(controller.lecturePlan.targetSeconds / 60);
  const lastSection = s.phase === "teaching" && s.sectionIndex >= sections.length - 1;
  const nextLabel = inExam ? "Keyingi savol" : lastSection ? "Savollarga o‘tish" : "Keyingi mavzu";
  const conn = CONNECTION[s.status] || CONNECTION.idle;
  const activity = avatarActivity(s);
  const shownEvaluation = s.lastEvaluation;

  const segments = useMemo(
    () =>
      sections.map((sec, i) => ({
        key: sec.id || i,
        title: sec.title,
        state: s.completedSections.includes(i) ? "done" : s.phase === "teaching" && i === s.sectionIndex ? "current" : "todo",
      })),
    [sections, s.completedSections, s.phase, s.sectionIndex],
  );

  const submitText = (e) => {
    e.preventDefault();
    if (controller.sendText(text)) setText("");
  };

  const toggleMute = () => {
    if (s.volume > 0) {
      lastVolume.current = s.volume;
      controller.setVolume(0);
    } else {
      controller.setVolume(lastVolume.current || 1);
    }
  };

  const busyEnding = s.status === "finishing" || s.status === "ended";

  // Sinf rejimi: kim mikrofonda, kimlar javob berib bo'ldi (ballar proyektorda ko'rsatilmaydi)
  const isClass = controller.isClass;
  const plan = controller.classPlan;
  const classStudents = isClass ? [...controller.classStudents().values()] : [];
  const studentKeyOf = (name) => String(name || "").trim().toLocaleLowerCase("uz");
  const currentStudentAnswered = isClass
    ? classStudents.find((st) => studentKeyOf(st.name) === studentKeyOf(s.currentStudent))?.ids.size || 0
    : 0;
  const waitingForStudent = isClass && (!s.currentStudent || (currentStudentAnswered >= plan.perStudent && !currentQuestion));

  return (
    <div className={`live-lesson ${showTranscript ? "has-transcript" : ""}`}>
      <header className="live-top">
        <button type="button" className="live-top__back" onClick={() => setConfirm("exit")} aria-label="Darsdan chiqish">
          <TbArrowLeft aria-hidden="true" />
          <span>Chiqish</span>
        </button>
        <div className="live-top__title">
          <span className="live-top__lesson">{session.title}</span>
          <span className="live-top__topic" aria-live="polite">
            {inExam ? <TbFileCertificate aria-hidden="true" /> : null}
            <span className="live-top__topic-name">{topic}</span>
            {!inExam && s.phase === "teaching" && sections.length > 0 && (
              <em>
                {s.sectionIndex + 1}/{sections.length}
              </em>
            )}
            {inExam && examTarget > 0 && (
              <em>
                {questionNumber}/{examTarget}
              </em>
            )}
          </span>
        </div>
        <div className="live-top__right">
          <span className={`live-conn live-conn--${conn.tone}`} role="status">
            <span className="live-conn__dot" aria-hidden="true" />
            {conn.label}
          </span>
          <button type="button" className="ui-btn ui-btn--ghost live-top__finish" onClick={() => setConfirm("finish")} disabled={busyEnding}>
            <TbFlag aria-hidden="true" />
            <span>Yakunlash</span>
          </button>
        </div>
      </header>

      <div className="live-progress" aria-label="Dars jarayoni">
        <div className="live-progress__track">
          {segments.map((seg) => (
            <span key={seg.key} className={`live-progress__seg is-${seg.state}`} title={seg.title} />
          ))}
          {examTarget > 0 && (
            <span
              className={`live-progress__seg live-progress__seg--exam ${inExam ? "is-current" : ""} ${examAnswered >= examTarget ? "is-done" : ""}`}
              title="Savol-javob"
              style={{ "--fill": `${Math.min(100, (examAnswered / examTarget) * 100)}%` }}
            />
          )}
        </div>
        <span className="live-progress__text">
          <span className="live-progress__time" title="Ustoz dars o‘tgan vaqt">
            Dars <LectureClock controller={controller} />
            {!inExam && <> / ~{lectureTarget} daq</>}
          </span>
          <span className="live-progress__count">
            {inExam ? `savol-javob ${examAnswered}/${examTarget}` : `${s.completedSections.length}/${sections.length} mavzu`}
          </span>
        </span>
      </div>

      <main className="live-main">
        <section className="live-stage" aria-label="AI ustoz">
          <div className="live-stage__avatar">
            <TutorAvatar
              activity={activity}
              mood={s.mood}
              getAnalyser={controller.getAnalyser}
              getOutputLatency={controller.getOutputLatency}
              getMicLevel={controller.getMicLevel}
              label={`Hatify AI ustoz: ${activityLabel(s)}`}
            />
          </div>
          <p className={`live-stage__status live-stage__status--${activity}`} aria-live="polite">
            {activityLabel(s)}
          </p>

          {captions && (s.tutorCaption || s.studentCaption) && (
            <div className="live-captions" aria-live="off">
              {s.tutorCaption && <p className="live-captions__tutor">{captionTail(s.tutorCaption)}</p>}
              {s.studentCaption && <p className="live-captions__student">{captionTail(s.studentCaption, 160)}</p>}
            </div>
          )}

          <div className="live-stage__toggles">
            <button type="button" className={`live-chip ${captions ? "is-on" : ""}`} onClick={() => setCaptions((v) => !v)} aria-pressed={captions}>
              <TbBadgeCc aria-hidden="true" /> Subtitr
            </button>
            <button
              type="button"
              className={`live-chip ${s.headphones ? "is-on" : ""}`}
              onClick={() => controller.setHeadphones(!s.headphones)}
              aria-pressed={s.headphones}
              title="Quloqchinda ustozni gapirayotganda ham bemalol bo‘lishingiz mumkin"
            >
              <TbHeadphones aria-hidden="true" /> Quloqchin
            </button>
          </div>

          {s.paused && (
            <div className="live-overlay">
              <p>{s.nudgePaused ? "Sizdan javob bo‘lmadi — dars pauzaga qo‘yildi." : "Dars pauzada."}</p>
              <button type="button" className="ui-btn ui-btn--primary" onClick={() => controller.togglePause()}>
                <TbPlayerPlay aria-hidden="true" /> Davom ettirish
              </button>
            </div>
          )}

          {(s.status === "error" || (s.status === "offline" && !s.tutorSpeaking)) && (
            <div className="live-overlay live-overlay--error" role="alert">
              <TbAlertTriangle className="live-overlay__icon" aria-hidden="true" />
              <p>{s.status === "offline" ? "Aloqa uzildi. Tiklanishi bilan ustoz to‘xtagan joyidan o‘zi davom etadi." : s.error?.message}</p>
              <div className="live-overlay__actions">
                {(s.status === "offline" || s.error?.retry) && (
                  <button type="button" className="ui-btn ui-btn--primary" onClick={() => controller.reconnect()}>
                    <TbRefresh aria-hidden="true" /> {s.error?.retry === "complete" ? "Natijani olish" : "Qayta ulanish"}
                  </button>
                )}
                {isProRequired(s.error) && (
                  <Link to="/pro" className="ui-btn ui-btn--primary">
                    Pro haqida
                  </Link>
                )}
                <button type="button" className="ui-btn ui-btn--ghost" onClick={onExit}>
                  Chiqish
                </button>
              </div>
            </div>
          )}

          {s.status === "finishing" && (
            <div className="live-overlay">
              <span className="ui-spinner ui-spinner--lg" aria-hidden="true" />
              <p>Dars yakunlandi. Natijalaringiz tayyorlanmoqda…</p>
            </div>
          )}
        </section>

        <section className="live-panel" aria-label={inExam ? "Savol-javob" : "Mavzu ko‘rgazmasi"}>
          {inExam ? (
            <div className="live-exam">
              {isClass && s.currentStudent && !waitingForStudent && (
                <div className="live-student" role="status">
                  <span className="live-student__avatar" aria-hidden="true">
                    {s.currentStudent.slice(0, 1).toLocaleUpperCase("uz")}
                  </span>
                  <span className="live-student__text">
                    <small>Mikrofonda</small>
                    <strong>{s.currentStudent}</strong>
                  </span>
                  <span className="live-student__count">
                    Savol {Math.min(currentStudentAnswered + (currentUnanswered ? 1 : 0), plan.perStudent) || 1}/{plan.perStudent}
                  </span>
                </div>
              )}
              {isClass && waitingForStudent && (examAnswered > 0 || s.currentStudent) ? (
                <article className="live-exam__question live-exam__question--invite">
                  <span className="live-exam__eyebrow">
                    <TbMicrophone2 aria-hidden="true" /> Navbatdagi talaba · {Math.min(classStudents.length + 1, plan.students)}/{plan.students}
                  </span>
                  <p>Mikrofonga yaqinlashing va ismingizni ayting.</p>
                  <small>Har bir talaba {plan.perStudent} ta savolga javob beradi va alohida baho oladi.</small>
                </article>
              ) : currentQuestion ? (
                <article
                  className={`live-exam__question${currentDone ? " live-exam__question--done" : ""}`}
                  key={`question-${currentQuestion.id}`}
                >
                  <span className="live-exam__eyebrow">
                    <TbFileCertificate aria-hidden="true" /> Savol {questionNumber}/{examTarget}
                    {currentDone && " · javob berildi"}
                  </span>
                  <p>{currentQuestion.question}</p>
                  <small>
                    {currentDone
                      ? "Ustoz javobingiz haqida fikr bildiradi, so‘ng keyingi savolni beradi."
                      : "Javobingizni ovoz bilan ayting — misol keltirsangiz, yanada yaxshi."}
                  </small>
                </article>
              ) : examAnswered > 0 ? (
                <article className="live-exam__question">
                  <span className="live-exam__eyebrow">
                    <TbFileCertificate aria-hidden="true" /> Savol-javob
                  </span>
                  <p>Ustoz keyingi savolni tayyorlamoqda…</p>
                </article>
              ) : (
                <article className="live-exam__question">
                  <span className="live-exam__eyebrow">
                    <TbMessageCircle aria-hidden="true" /> Savol-javob
                  </span>
                  {isClass ? (
                    <>
                      <p>Dars tugadi. Savolingiz bo‘lsa, mikrofonga kelib ustozdan so‘rang.</p>
                      <small>
                        So‘ng {plan.students} ta talaba navbat bilan mikrofonga chiqib, har biri {plan.perStudent} ta savolga javob beradi
                        va alohida baho oladi.
                      </small>
                    </>
                  ) : (
                    <>
                      <p>Dars tugadi. Tushunmagan joyingiz bo‘lsa, ustozdan so‘rang.</p>
                      <small>
                        Savolingiz bo‘lmasa, “savolim yo‘q” deng — ustoz sizga {examTarget} ta savol beradi va javoblaringizni baholaydi.
                      </small>
                    </>
                  )}
                </article>
              )}
              {s.evaluating && (
                <div className="live-exam__evaluating" role="status">
                  <span className="ui-spinner" aria-hidden="true" />{" "}
                  {s.evaluating === currentQuestion?.id ? "Javobingiz baholanmoqda…" : "Oldingi javobingiz baholanmoqda…"}
                </div>
              )}
              {/* Kalitlar savol kartasinikidan farq qilishi shart: aks holda React eski kartani qoldirib yuboradi */}
              {shownEvaluation && (
                <section className="live-exam__result" key={`evaluation-${shownEvaluation.questionId}`}>
                  <h3>{shownEvaluation.questionId === currentQuestion?.id ? "Javob tahlili" : "Oldingi javob tahlili"}</h3>
                  <EvaluationCard evaluation={shownEvaluation} hideScore={isClass} />
                </section>
              )}
              {isClass && classStudents.length > 0 && (
                <ul className="live-students" aria-label="Javob bergan talabalar">
                  {classStudents.map((st) => (
                    <li key={st.name} className={st.ids.size >= plan.perStudent ? "is-done" : ""}>
                      {st.ids.size >= plan.perStudent ? <TbCheck aria-hidden="true" /> : null}
                      {st.name}
                      <small>
                        {st.ids.size}/{plan.perStudent}
                      </small>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : currentSection ? (
            <VisualCard
              section={currentSection}
              index={s.sectionIndex}
              total={sections.length}
              lesson={lesson}
              sessionId={session._id}
              materials={materials}
            />
          ) : (
            <div className="live-panel__intro">
              <h3>{session.title}</h3>
              <p>{lesson.summary}</p>
              <ol>
                {sections.map((sec) => (
                  <li key={sec.id || sec.title}>{sec.title}</li>
                ))}
              </ol>
            </div>
          )}
        </section>

        {showTranscript && <Transcript lines={s.lines} onClose={() => setShowTranscript(false)} />}
      </main>

      {micUnavailable && s.micError && (
        <div className="live-mic-note" role="alert">
          <TbMicrophoneOff aria-hidden="true" />
          <span>{s.micError}</span>
          <button type="button" className="ui-btn ui-btn--ghost" onClick={() => controller.toggleMic()}>
            Qayta urinish
          </button>
        </div>
      )}

      {textOpen && (
        <form className="live-text" onSubmit={submitText}>
          <input
            ref={textRef}
            className="tutor-input"
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              controller.noteTyping();
            }}
            placeholder="Javobingiz yoki savolingizni yozing…"
            maxLength={1000}
            aria-label="Ustozga yozma xabar"
            disabled={s.status !== "live"}
          />
          <button type="submit" className="ui-btn ui-btn--primary" disabled={!text.trim() || s.status !== "live"} aria-label="Yuborish">
            <TbSend aria-hidden="true" />
          </button>
        </form>
      )}

      <nav className="live-dock" aria-label="Dars boshqaruvi">
        <div className="live-dock__group">
          <div className="live-volume">
            <DockButton
              icon={s.volume > 0 ? <TbVolume /> : <TbVolumeOff />}
              label={s.volume > 0 ? "Ovoz" : "Ovozsiz"}
              onClick={toggleMute}
              active={s.volume === 0}
            />
            <div className="live-volume__pop">
              <span className="live-volume__value" aria-hidden="true">
                {Math.round(s.volume * 100)}%
              </span>
              <input
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={s.volume}
                onChange={(e) => controller.setVolume(e.target.value)}
                aria-label="Ustoz ovozi balandligi"
                className="live-volume__range"
              />
            </div>
          </div>
          <DockButton
            icon={<TbRepeat />}
            label="Qayta eshitish"
            onClick={() => controller.replay()}
            disabled={!s.canReplay || s.tutorSpeaking || s.paused}
          />
          <DockButton
            icon={s.paused ? <TbPlayerPlay /> : <TbPlayerPause />}
            label={s.paused ? "Davom" : "Pauza"}
            onClick={() => controller.togglePause()}
            disabled={busyEnding || s.status === "connecting"}
          />
        </div>

        <div className="live-dock__center">
          {s.tutorSpeaking ? (
            <button type="button" className="live-stop" onClick={() => controller.interrupt()} title="Ustozni to‘xtatish (Esc)">
              <TbPlayerStop aria-hidden="true" />
              <span>To‘xtatish</span>
            </button>
          ) : null}
          <MicButton controller={controller} s={s} />
        </div>

        <div className="live-dock__group">
          <DockButton
            icon={<TbPlayerSkipForward />}
            label={nextLabel}
            onClick={() => controller.next()}
            disabled={s.status !== "live" || s.paused}
          />
          <DockButton
            icon={<TbMessageCircle />}
            label="Yozish"
            onClick={() => setShowText((v) => !v)}
            active={textOpen}
            disabled={micUnavailable}
          />
          <DockButton icon={<TbListDetails />} label="Matn" onClick={() => setShowTranscript((v) => !v)} active={showTranscript} />
        </div>
      </nav>

      <ConfirmDialog
        open={confirm === "exit"}
        title="Darsdan chiqasizmi?"
        confirmLabel="Chiqish"
        onClose={() => setConfirm(null)}
        onConfirm={() => {
          setConfirm(null);
          onExit();
        }}
      >
        Hozirgi joyingiz saqlanadi — keyinroq aynan shu yerdan davom ettirasiz.
      </ConfirmDialog>

      <ConfirmDialog
        open={confirm === "finish"}
        title="Darsni yakunlaysizmi?"
        confirmLabel="Ha, yakunlash"
        onClose={() => setConfirm(null)}
        onConfirm={() => {
          setConfirm(null);
          controller.finish();
        }}
      >
        {isClass
          ? classStudents.length
            ? `${classStudents.length} ta talaba javob berdi. Yakunlasangiz, hisobotda har biriga o‘z savollari bo‘yicha baho qo‘yiladi (javob berilmagan savol 0 ball).`
            : "Hali hech bir talaba savollarga javob bermadi — hisobotda baholar bo‘lmaydi."
          : examAnswered < examTarget
          ? `Savol-javobda ${examTarget} ta savoldan ${examAnswered} tasiga javob berdingiz. ${
              examAnswered < Math.min(3, examTarget)
                ? `Hozir yakunlasangiz, baho qo‘yilmaydi — buning uchun kamida ${Math.min(3, examTarget)} ta savolga javob berish kerak.`
                : `Hozir yakunlasangiz, javob berilmagan ${examTarget - examAnswered} ta savol 0 ball hisoblanadi va bahoga ta’sir qiladi.`
            }`
          : "Ustoz qisqa xulosa qilib xayrlashadi, so‘ng hisobotingiz tayyorlanadi."}
      </ConfirmDialog>
    </div>
  );
}
