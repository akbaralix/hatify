import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  TbAlertCircle,
  TbArrowLeft,
  TbBook,
  TbChecklist,
  TbMessageDots,
  TbRefresh,
  TbRosetteDiscountCheck,
  TbStar,
  TbTargetArrow,
  TbTrendingUp,
} from "react-icons/tb";
import ScoreRing from "./ScoreRing.jsx";
import EvaluationCard from "./EvaluationCard.jsx";
import TutorAvatar from "../avatar/TutorAvatar.jsx";
import { getTutorTranscript } from "../../../../api/aiTutorApi.js";
import { formatTutorDate, scoreTone } from "../tutorUtils.js";
import "./LessonReport.css";

const CRITERIA = [
  ["factual", "Faktik to‘g‘rilik"],
  ["understanding", "Tushunish"],
  ["completeness", "To‘liqlik"],
  ["examples", "Misollar"],
  ["clarity", "Aniqlik"],
];

function headline(score) {
  if (score == null) return "Dars yakunlandi";
  if (score >= 85) return "Ajoyib natija!";
  if (score >= 70) return "Yaxshi natija!";
  if (score >= 50) return "Yomon emas — yana biroz mashq qilamiz";
  return "Boshlanish yaxshi — mavzuni birga mustahkamlaymiz";
}

function ListCard({ icon, title, items, tone, empty }) {
  return (
    <section className={`report-list report-list--${tone}`}>
      <h3>
        {icon} {title}
      </h3>
      {items?.length ? (
        <ul>
          {items.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      ) : (
        <p className="report-list__empty">{empty}</p>
      )}
    </section>
  );
}

function TranscriptBlock({ sessionId }) {
  const [open, setOpen] = useState(false);
  const query = useQuery({
    queryKey: ["aiTutor", "transcript", sessionId],
    queryFn: ({ signal }) => getTutorTranscript(sessionId, { signal }),
    enabled: open,
    staleTime: 60_000,
  });
  const messages = query.data?.messages || [];
  return (
    <details className="report-transcript" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        <TbMessageDots aria-hidden="true" /> Suhbat matni
      </summary>
      {query.isLoading && <div className="skeleton skeleton--line" />}
      {query.isError && <p className="report-list__empty">Suhbat matnini yuklab bo‘lmadi.</p>}
      {open && !query.isLoading && !messages.length && !query.isError && (
        <p className="report-list__empty">Suhbat matni saqlanmagan.</p>
      )}
      <div className="report-transcript__list">
        {messages
          .filter((m) => m.role !== "system")
          .map((m, i) => (
            <div key={m._id || i} className={`live-line live-line--${m.role}`}>
              <span className="live-line__who">{m.role === "tutor" ? "Ustoz" : "Siz"}</span>
              <p>{m.text}</p>
            </div>
          ))}
      </div>
    </details>
  );
}

/** Yakuniy hisobot: umumiy ball, mezonlar, kuchli/zaif mavzular, tavsiyalar, har bir savol tahlili. */
export default function LessonReport({ session, onRestart, onBack }) {
  const report = session.report || {};
  const lesson = session.lesson || {};
  const score = report.overallScore ?? null;
  const evaluations = session.evaluations || [];
  const counts = report.counts || {};
  const criteria = report.criteria || {};
  const hasCriteria = CRITERIA.some(([key]) => criteria[key] != null);
  const mood = score == null ? "neutral" : score >= 70 ? "happy" : "supportive";

  return (
    <div className="lesson-report">
      <section className={`report-hero report-hero--${scoreTone(score)}`}>
        <div className="report-hero__avatar">
          <TutorAvatar activity="idle" mood={mood} label="Hatify AI ustoz" />
        </div>
        <div className="report-hero__body">
          <span className="report-hero__eyebrow">
            <TbRosetteDiscountCheck aria-hidden="true" /> Yakuniy hisobot
            {session.completedAt ? ` · ${formatTutorDate(session.completedAt)}` : ""}
          </span>
          <h2>{headline(score)}</h2>
          {report.summary && <p className="report-hero__summary">{report.summary}</p>}
          <div className="report-hero__stats">
            <span>
              <strong>{report.answeredCount ?? 0}</strong>/{report.questionCount ?? 0} savol
            </span>
            <span>
              <strong>{report.sectionsCompleted ?? 0}</strong>/{report.sectionCount ?? lesson.sections?.length ?? 0} mavzu
            </span>
            {report.lectureSeconds >= 60 && (
              <span>
                <strong>{Math.round(report.lectureSeconds / 60)}</strong> daqiqa dars
              </span>
            )}
            {counts.correct > 0 && <span className="is-ok">{counts.correct} to‘g‘ri</span>}
            {counts.partial > 0 && <span className="is-mid">{counts.partial} qisman</span>}
            {counts.incorrect > 0 && <span className="is-bad">{counts.incorrect} noto‘g‘ri</span>}
            {counts.skipped > 0 && <span>{counts.skipped} javobsiz</span>}
          </div>
        </div>
        <ScoreRing score={score} />
      </section>

      {score == null && (
        <p className="report-note">
          <TbAlertCircle aria-hidden="true" /> Og‘zaki imtihon topshirilmadi. Bilimingizni tekshirish uchun darsni qayta o‘tib, imtihon
          savollariga javob bering.
        </p>
      )}

      {hasCriteria && (
        <section className="report-criteria" aria-label="Mezonlar bo‘yicha natija">
          {CRITERIA.map(([key, label]) =>
            criteria[key] == null ? null : (
              <div key={key} className="report-crit">
                <span className="report-crit__label">{label}</span>
                <span className="report-crit__bar" aria-hidden="true">
                  <span className={`is-${scoreTone(criteria[key])}`} style={{ width: `${criteria[key]}%` }} />
                </span>
                <span className="report-crit__val">{criteria[key]}</span>
              </div>
            ),
          )}
        </section>
      )}

      <div className="report-grid">
        <ListCard
          icon={<TbStar aria-hidden="true" />}
          title="Yaxshi o‘zlashtirilgan mavzular"
          items={report.topicsUnderstood}
          tone="ok"
          empty="Imtihon javoblari asosida aniqlanadi."
        />
        <ListCard
          icon={<TbTrendingUp aria-hidden="true" />}
          title="Yaxshilash kerak bo‘lgan mavzular"
          items={report.topicsToImprove}
          tone="improve"
          empty="Zaif mavzular aniqlanmadi."
        />
        <ListCard
          icon={<TbChecklist aria-hidden="true" />}
          title="Eng kuchli javoblaringiz"
          items={report.strongestAnswers}
          tone="ok"
          empty="Hali kuchli javoblar yo‘q — keyingi safar albatta bo‘ladi!"
        />
        <ListCard
          icon={<TbAlertCircle aria-hidden="true" />}
          title="Muhim xatolar"
          items={report.importantMistakes}
          tone="bad"
          empty="Jiddiy xato topilmadi."
        />
      </div>

      <section className="report-reco">
        <h3>
          <TbTargetArrow aria-hidden="true" /> Shaxsiy tavsiyalar
        </h3>
        {report.recommendations?.length ? (
          <ol>
            {report.recommendations.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ol>
        ) : (
          <p className="report-list__empty">Tavsiyalar imtihon javoblari asosida tuziladi.</p>
        )}
        {report.reviewTopics?.length > 0 && (
          <div className="report-review">
            <span>
              <TbBook aria-hidden="true" /> Takrorlash uchun:
            </span>
            {report.reviewTopics.map((t) => (
              <span key={t} className="report-review__chip">
                {t}
              </span>
            ))}
          </div>
        )}
      </section>

      {report.mastery?.length > 0 && (
        <section className="report-mastery">
          <h3>Tushunchalar bo‘yicha o‘zlashtirish</h3>
          <div className="report-mastery__list">
            {report.mastery.map((c) => (
              <div key={c.id} className="report-crit">
                <span className="report-crit__label">{c.name}</span>
                <span className="report-crit__bar" aria-hidden="true">
                  <span className={`is-${scoreTone(c.score)}`} style={{ width: `${c.score ?? 0}%` }} />
                </span>
                <span className="report-crit__val">{c.score ?? "—"}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      {evaluations.length > 0 && (
        <section className="report-questions">
          <h3>Savollar bo‘yicha tahlil</h3>
          <div className="report-questions__list">
            {evaluations.map((e) => (
              <EvaluationCard key={e.questionId} evaluation={e} defaultOpen={false} />
            ))}
          </div>
        </section>
      )}

      <TranscriptBlock sessionId={session._id} />

      {!report.narrativeByAi && report.generatedAt && (
        <p className="report-footnote">Hisobot sharhi baholar asosida avtomatik tuzildi.</p>
      )}

      <div className="report-actions">
        <button type="button" className="ui-btn ui-btn--ghost" onClick={onBack}>
          <TbArrowLeft aria-hidden="true" /> Darslarimga qaytish
        </button>
        <button type="button" className="ui-btn ui-btn--primary" onClick={onRestart}>
          <TbRefresh aria-hidden="true" /> Darsni qayta o‘tish
        </button>
      </div>
    </div>
  );
}
