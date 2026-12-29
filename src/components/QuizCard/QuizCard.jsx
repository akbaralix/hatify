import { TbCalendar, TbEye, TbListNumbers, TbPlayerPlay } from "react-icons/tb";
import { getGameModeMeta } from "./gameModeMeta.js";
import "./QuizCard.css";

const formatDate = (date) => new Date(date).toLocaleDateString("uz-UZ");

/** Karta ostidagi bitta ma'lumot: ikonka va matn. */
export function QuizMeta({ icon, tone, children }) {
  return (
    <span className={`quiz-card__meta-item ${tone ? `is-${tone}` : ""}`.trim()}>
      {icon}
      <span
        style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}
      >
        {children}
      </span>
    </span>
  );
}

/** Boshlash tugmasi. `isResume` — yakunlanmagan o'yin bor, yangisi ochilmaydi, unga qaytiladi. */
export function StartQuizButton({
  isStarting = false,
  isResume = false,
  label = "Boshlash",
  onStart,
}) {
  return (
    <button
      type="button"
      className={`ui-btn ${isResume ? "ui-btn--danger" : "ui-btn--primary"}`}
      onClick={onStart}
      disabled={isStarting}
    >
      {isStarting ? (
        <span className="ui-spinner" aria-hidden="true" />
      ) : (
        <TbPlayerPlay aria-hidden="true" />
      )}
      {isStarting ? "Ochilmoqda..." : isResume ? "Davom etish" : label}
    </button>
  );
}

/**
 * Viktorina yoki baraban kartasi — Ommaviy va Profil sahifalari uchun bitta.
 * `stat` — yuqori o'ngdagi ko'rsatkich (berilmasa necha marta o'ynalgani),
 * `menu` — "uch nuqta" menyusi, `meta` — qo'shimcha QuizMeta'lar, `children` — tugmalar.
 */
export default function QuizCard({
  gameMode,
  title,
  description,
  playCount,
  stat,
  menu,
  date,
  questionCount,
  meta,
  children,
}) {
  const { tone, Icon, label } = getGameModeMeta(gameMode);
  return (
    <article className="quiz-card">
      <div className="quiz-card__top">
        <span
          className={`ui-tile ui-tile--sm ui-tile--${tone}`}
          aria-hidden="true"
        >
          <Icon />
        </span>
        <span className="quiz-card__mode">{label}</span>
        {stat || (
          <QuizMeta icon={<TbEye aria-hidden="true" />}>
            {playCount || 0} marta
          </QuizMeta>
        )}
        {menu}
      </div>

      <div className="quiz-card__body">
        <h3 className="quiz-card__title">{title}</h3>
        {description && <p className="quiz-card__desc">{description}</p>}
      </div>

      <div className="quiz-card__meta">
        {date && (
          <QuizMeta icon={<TbCalendar aria-hidden="true" />}>
            {formatDate(date)}
          </QuizMeta>
        )}
        {Number(questionCount) > 0 && (
          <QuizMeta icon={<TbListNumbers aria-hidden="true" />}>
            {questionCount} ta savol
          </QuizMeta>
        )}
        {meta}
      </div>

      <div className="quiz-card__actions">{children}</div>
    </article>
  );
}

export function QuizGrid({ children }) {
  return <div className="quiz-grid">{children}</div>;
}

export function QuizGridSkeleton({ count = 6 }) {
  return (
    <div className="quiz-grid" role="status" aria-label="Yuklanmoqda">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="quiz-card skeleton quiz-card--skeleton" />
      ))}
    </div>
  );
}
