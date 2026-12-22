import { scoreTone } from "../tutorUtils.js";

/** 100 ballik natija halqasi. score null — imtihon topshirilmagan. */
export default function ScoreRing({ score, size = 132, stroke = 11, label = "ball" }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const value = score == null ? 0 : Math.max(0, Math.min(100, score));
  const tone = scoreTone(score);
  return (
    <div
      className={`tutor-score-ring tutor-score-ring--${tone}`}
      style={{ width: size, height: size }}
      role="img"
      aria-label={score == null ? "Imtihon topshirilmagan" : `Umumiy natija: 100 dan ${value}`}
    >
      <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size} aria-hidden="true">
        <circle className="tutor-score-ring__track" cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} />
        <circle
          className="tutor-score-ring__value"
          cx={size / 2}
          cy={size / 2}
          r={r}
          strokeWidth={stroke}
          strokeDasharray={c}
          strokeDashoffset={c * (1 - value / 100)}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      <div className="tutor-score-ring__label">
        <strong>{score == null ? "—" : value}</strong>
        <span>{score == null ? "imtihonsiz" : `/100 ${label}`}</span>
      </div>
    </div>
  );
}
