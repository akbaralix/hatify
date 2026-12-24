import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  TbAlertTriangle,
  TbArrowLeft,
  TbBrain,
  TbCheck,
  TbChevronRight,
  TbFileUpload,
  TbHourglass,
  TbMicrophone2,
  TbPencil,
  TbPlayerPlay,
  TbReportAnalytics,
  TbSchool,
  TbSparkles,
  TbTrash,
} from "react-icons/tb";
import TutorAvatar from "./avatar/TutorAvatar.jsx";
import CreateLessonForm from "./components/CreateLessonForm.jsx";
import TutorConfirm from "./components/TutorConfirm.jsx";
import EmptyState from "../../../components/EmptyState/EmptyState.jsx";
import { toast } from "../../../components/Toast/toast.js";
import { deleteTutorSession, listTutorSessions } from "../../../api/aiTutorApi.js";
import { GRADE_LABELS, STATUS_LABELS, formatTutorDate, languageLabel, lessonProgress, levelLabel } from "./tutorUtils.js";
import "./aiTutor.css";
import "./AiTutorHub.css";

const STATUS_ICON = {
  draft: TbPencil,
  analyzing: TbHourglass,
  ready: TbPlayerPlay,
  in_progress: TbMicrophone2,
  completed: TbCheck,
  failed: TbAlertTriangle,
};

const ACTION_LABEL = {
  draft: "Davom ettirish",
  failed: "Ko‘rish",
  analyzing: "Kuzatish",
  ready: "Darsni boshlash",
  in_progress: "Davom ettirish",
  completed: "Hisobot",
};

function SessionRow({ s, onOpen, onDelete }) {
  const Icon = STATUS_ICON[s.status] || TbSchool;
  // Foiz faqat davom etayotgan darsda ma'noli: tayyor darsda doim 0%, yakunlanganda 100% — holat belgisi yetarli
  const showProgress = s.status === "in_progress" && s.sectionCount > 0;
  const progress = sessionProgress(s);
  return (
    <li className={`tutor-session tutor-session--${s.status}`}>
      <button type="button" className="tutor-session__main" onClick={() => onOpen(s)}>
        <span className="tutor-session__icon" aria-hidden="true">
          <Icon />
        </span>
        <span className="tutor-session__info">
          <span className="tutor-session__title">{s.title}</span>
          <span className="tutor-session__meta">
            {[levelLabel(s.level), languageLabel(s.language), formatTutorDate(s.updatedAt)]
              .filter(Boolean)
              .join(" · ")}
          </span>
          {showProgress && (
            <span className="tutor-session__progress">
              <span className="tutor-session__bar" aria-hidden="true">
                <span style={{ width: `${progress}%` }} />
              </span>
              <span className="tutor-session__pct">{progress}%</span>
            </span>
          )}
          {s.status === "failed" && s.error && <span className="tutor-session__error">{s.error}</span>}
        </span>
        <span className="tutor-session__side">
          {s.status === "completed" && s.audience === "class" ? (
            <span className="tutor-session__class-grades" title="Talabalarning baholari">
              {s.classGrades?.length ? (
                s.classGrades.map((g, i) => (
                  <strong key={i} className={`tutor-session__mini-grade tutor-session__mini-grade--${g ?? "none"}`}>
                    {g ?? "—"}
                  </strong>
                ))
              ) : (
                <span>Baholanmadi</span>
              )}
            </span>
          ) : s.status === "completed" ? (
            s.grade != null ? (
              <span className={`tutor-session__grade tutor-session__grade--${s.grade}`} title={GRADE_LABELS[s.grade]}>
                Baho <strong>{s.grade}</strong>
              </span>
            ) : (
              <span
                className="tutor-session__grade tutor-session__grade--none"
                title="Baho qo‘yilmadi: savol-javobda kamida 3 ta savolga javob berish kerak"
              >
                Baho <strong>—</strong>
              </span>
            )
          ) : (
            <span className={`tutor-badge tutor-badge--${s.status}`}>{STATUS_LABELS[s.status] || s.status}</span>
          )}
          <span className="tutor-session__action">
            {ACTION_LABEL[s.status] || "Ochish"} <TbChevronRight aria-hidden="true" />
          </span>
        </span>
      </button>
      <button
        type="button"
        className="tutor-icon-btn tutor-session__delete"
        onClick={() => onDelete(s)}
        aria-label={`“${s.title}” darsini o‘chirish`}
        title="O‘chirish"
      >
        <TbTrash />
      </button>
    </li>
  );
}

function sessionProgress(s) {
  return lessonProgress({
    sectionCount: s.sectionCount,
    completedSections: s.completedSections,
    answeredCount: s.answeredCount,
    questionCount: s.questionCount,
    status: s.status,
  });
}

/** Tugallanmagan dars — sahifa tepasida, bir bosishda davom ettirish. */
function ResumeCard({ s, onOpen }) {
  const started = s.status === "in_progress";
  const progress = sessionProgress(s);
  return (
    <section className="tutor-resume" aria-label="Tugallanmagan dars">
      <span className="tutor-resume__icon" aria-hidden="true">
        {started ? <TbMicrophone2 /> : <TbPlayerPlay />}
      </span>
      <div className="tutor-resume__info">
        <span className="tutor-resume__label">{started ? "Tugallanmagan dars" : "Dars tayyor"}</span>
        <span className="tutor-resume__title">{s.title}</span>
        {started && s.sectionCount > 0 && (
          <span className="tutor-session__progress">
            <span className="tutor-session__bar" aria-hidden="true">
              <span style={{ width: `${progress}%` }} />
            </span>
            <span className="tutor-session__pct">{progress}%</span>
          </span>
        )}
      </div>
      <button type="button" className="ui-btn ui-btn--primary tutor-resume__btn" onClick={() => onOpen(s)}>
        <TbPlayerPlay aria-hidden="true" />
        {started ? "Davom ettirish" : "Darsni boshlash"}
      </button>
    </section>
  );
}

/** /oyinlar/ai-tutor — yangi dars yaratish va o'quvchining darslar tarixi. */
export default function AiTutorHub() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [toDelete, setToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const sessionsQuery = useQuery({
    queryKey: ["aiTutor", "sessions"],
    queryFn: ({ signal }) => listTutorSessions({ signal }),
    staleTime: 10_000,
    refetchInterval: (query) =>
      query.state.data?.sessions?.some((s) => s.status === "analyzing") ? 5000 : false,
  });
  const sessions = sessionsQuery.data?.sessions || [];
  // Eng so'nggi tugallanmagan dars (davom etayotgani ustun) — bir bosishda davom ettirish uchun
  const resumable =
    sessions.find((s) => s.status === "in_progress") || sessions.find((s) => s.status === "ready") || null;

  const openSession = (s) => navigate(`/oyinlar/ai-tutor/${s._id}`);

  const confirmDelete = async () => {
    if (!toDelete) return;
    setDeleting(true);
    try {
      await deleteTutorSession(toDelete._id);
      queryClient.setQueryData(["aiTutor", "sessions"], (old) =>
        old ? { ...old, sessions: old.sessions.filter((s) => s._id !== toDelete._id) } : old,
      );
      queryClient.removeQueries({ queryKey: ["aiTutor", "session", toDelete._id] });
      toast.success("Dars o‘chirildi");
      setToDelete(null);
    } catch (err) {
      toast.error(err?.message || "Darsni o‘chirib bo‘lmadi");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="tutor-hub">
      <button type="button" className="tutor-back tutor-hub__back" onClick={() => navigate("/oyinlar")}>
        <TbArrowLeft aria-hidden="true" /> O‘yinlar
      </button>
      <header className="tutor-hero">
        <div className="tutor-hero__text">
          <span className="tutor-hero__eyebrow">
            <TbSparkles aria-hidden="true" /> Sinf uchun AI ustoz
          </span>
          <h1 className="tutor-hero__title">Hatify AI Tutor</h1>
          <p className="tutor-hero__lead">
            Dars materialini yuklang va darsda yoqib qo‘ying: AI ustoz mavzuni butun sinfga ovozda tushuntiradi, oxirida talabalar bilan savol-javob o‘tkazib, har birini baholaydi.
          </p>
          <ol className="tutor-hero__steps">
            <li>
              <TbFileUpload aria-hidden="true" /> Material yuklang
            </li>
            <li>
              <TbBrain aria-hidden="true" /> AI uni o‘rganadi
            </li>
            <li>
              <TbMicrophone2 aria-hidden="true" /> Sinfda ovozli dars
            </li>
            <li>
              <TbReportAnalytics aria-hidden="true" /> Savol-javob va baholar
            </li>
          </ol>
        </div>
        <div className="tutor-hero__avatar">
          <TutorAvatar activity="idle" label="Hatify AI ustoz" />
        </div>
      </header>

      {resumable && <ResumeCard s={resumable} onOpen={openSession} />}

      <section className="tutor-panel" aria-labelledby="tutor-new-title">
        <div className="tutor-panel__head">
          <h2 id="tutor-new-title">Yangi dars</h2>
          <p>Materialni yuklang, daraja va tilni tanlang — qolganini ustoz o‘zi tayyorlaydi.</p>
        </div>
        <CreateLessonForm onStarted={(id) => navigate(`/oyinlar/ai-tutor/${id}`)} />
      </section>

      <section className="tutor-history" aria-labelledby="tutor-history-title">
        <div className="tutor-history__head">
          <h2 id="tutor-history-title">Darslarim</h2>
          {sessions.length > 0 && <span className="tutor-history__count">{sessions.length}</span>}
        </div>

        {sessionsQuery.isLoading ? (
          <div className="tutor-history__skeleton" aria-hidden="true">
            {[0, 1, 2].map((i) => (
              <div key={i} className="skeleton tutor-history__skeleton-row" />
            ))}
          </div>
        ) : sessionsQuery.isError ? (
          <EmptyState
            tone="danger"
            icon={<TbAlertTriangle />}
            title="Darslarni yuklab bo‘lmadi"
            description={sessionsQuery.error?.message}
            action={
              <button type="button" className="ui-btn ui-btn--ghost" onClick={() => sessionsQuery.refetch()}>
                Qayta urinish
              </button>
            }
          />
        ) : sessions.length === 0 ? (
          <EmptyState
            icon={<TbSchool />}
            title="Hali darslar yo‘q"
            description="Birinchi materialingizni yuklang — AI ustoz uni o‘rganib, sinfingizga ovozli dars o‘tadi va talabalarni baholaydi."
          />
        ) : (
          <ul className="tutor-sessions" role="list">
            {sessions.map((s) => (
              <SessionRow key={s._id} s={s} onOpen={openSession} onDelete={setToDelete} />
            ))}
          </ul>
        )}
      </section>

      <TutorConfirm
        open={Boolean(toDelete)}
        title="Darsni o‘chirasizmi?"
        tone="danger"
        confirmLabel="Ha, o‘chirish"
        busy={deleting}
        onClose={() => setToDelete(null)}
        onConfirm={confirmDelete}
      >
        <strong>“{toDelete?.title}”</strong> darsi, uning materiallari, suhbat tarixi va natijalari butunlay o‘chiriladi. Bu amalni ortga
        qaytarib bo‘lmaydi.
      </TutorConfirm>
    </div>
  );
}
