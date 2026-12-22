import { TbBulb, TbCircleCheck, TbCircleDashed, TbPencil, TbTarget } from "react-icons/tb";
import { VERDICT_LABELS, scoreTone } from "../tutorUtils.js";

const CRITERIA = [
  ["factual", "Faktlar"],
  ["understanding", "Tushunish"],
  ["completeness", "To‘liqlik"],
  ["examples", "Misollar"],
  ["clarity", "Aniqlik"],
];

function List({ icon, title, items, tone }) {
  if (!items?.length) return null;
  return (
    <div className={`eval-list eval-list--${tone}`}>
      <h5>
        {icon} {title}
      </h5>
      <ul>
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Bitta imtihon javobining bahosi: nimasi to'g'ri, nima yetishmadi, nimani yaxshiroq
 * tushuntirish mumkin, yaxshiroq misol va qisqa tavsiya.
 */
export default function EvaluationCard({ evaluation, question, showCriteria = true, defaultOpen = true }) {
  if (!evaluation) return null;
  const tone = evaluation.verdict === "skipped" ? "none" : scoreTone(evaluation.score);
  const body = (
    <div className="eval-card__body">
      {evaluation.feedback && <p className="eval-card__feedback">{evaluation.feedback}</p>}
      {evaluation.answerText && (
        <blockquote className="eval-card__answer">
          <span>Sizning javobingiz</span>
          {evaluation.answerText}
        </blockquote>
      )}
      <List icon={<TbCircleCheck aria-hidden="true" />} title="To‘g‘ri aytilgan" items={evaluation.correctPoints} tone="ok" />
      <List icon={<TbCircleDashed aria-hidden="true" />} title="Yetishmagan" items={evaluation.missingPoints} tone="miss" />
      <List icon={<TbPencil aria-hidden="true" />} title="Yaxshiroq tushuntirish uchun" items={evaluation.improvements} tone="improve" />
      {evaluation.betterExample && (
        <div className="eval-list eval-list--example">
          <h5>
            <TbBulb aria-hidden="true" /> Yaxshiroq misol
          </h5>
          <p>{evaluation.betterExample}</p>
        </div>
      )}
      {evaluation.recommendation && (
        <p className="eval-card__tip">
          <TbTarget aria-hidden="true" /> {evaluation.recommendation}
        </p>
      )}
      {showCriteria && evaluation.verdict !== "skipped" && evaluation.scores && (
        <div className="eval-card__criteria" aria-label="Mezonlar bo‘yicha baho">
          {CRITERIA.map(([key, label]) => {
            const v = evaluation.scores[key];
            if (v === null || v === undefined) return null;
            return (
              <div key={key} className="eval-crit">
                <span>{label}</span>
                <span className="eval-crit__bar" aria-hidden="true">
                  <span style={{ width: `${Math.max(0, Math.min(10, v)) * 10}%` }} />
                </span>
                <span className="eval-crit__val">{v}/10</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );

  const head = (
    <>
      <span className={`eval-card__score eval-card__score--${tone}`}>{evaluation.verdict === "skipped" ? "—" : evaluation.score}</span>
      <span className="eval-card__head-text">
        <span className={`eval-chip eval-chip--${evaluation.verdict}`}>{VERDICT_LABELS[evaluation.verdict] || evaluation.verdict}</span>
        <span className="eval-card__question">{question || evaluation.question}</span>
      </span>
    </>
  );

  if (defaultOpen) {
    return (
      <article className={`eval-card eval-card--${tone}`}>
        <header className="eval-card__head">{head}</header>
        {body}
      </article>
    );
  }
  return (
    <details className={`eval-card eval-card--${tone}`}>
      <summary className="eval-card__head">{head}</summary>
      {body}
    </details>
  );
}
