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
  TbUsersGroup,
} from "react-icons/tb";
import ScoreRing from "./ScoreRing.jsx";
import EvaluationCard from "./EvaluationCard.jsx";
import TutorAvatar from "../avatar/TutorAvatar.jsx";
import { getTutorTranscript } from "../../../../api/aiTutorApi.js";
import { GRADE_BANDS, GRADE_LABELS, formatTutorDate, scoreTone } from "../tutorUtils.js";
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
  // Chegaralar 5 ballik baho bilan bir xil (86 / 71 / 55)
  if (score >= 86) return "Ajoyib natija!";
  if (score >= 71) return "Yaxshi natija!";
  if (score >= 55) return "Yomon emas — yana biroz mashq qilamiz";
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

/** Katta baho belgisi: 2 / 3 / 4 / 5 yoki "baho qo'yilmadi". */
function GradeBadge({ grade }) {
  if (!grade) return null;
  if (grade.grade == null) {
    return (
      <div className="report-grade report-grade--none" role="img" aria-label="Baho qo‘yilmadi">
        <span className="report-grade__caption">Baho</span>
        <strong>—</strong>
        <span className="report-grade__label">qo‘yilmadi</span>
      </div>
    );
  }
  const label = GRADE_LABELS[grade.grade] || "";
  return (
    <div className={`report-grade report-grade--${grade.grade}`} role="img" aria-label={`Baho: ${grade.grade}, ${label}`}>
      <span className="report-grade__caption">Baho</span>
      <strong>{grade.grade}</strong>
      <span className="report-grade__label">{label}</span>
    </div>
  );
}

/** Baho qanday qo'yilgani — o'quvchi va ota-ona uchun shaffof izoh. */
function GradeExplain({ grade }) {
  if (!grade || !grade.answered) return null;
  const missed = Math.max(0, grade.total - grade.answered);
  return (
    <section className="report-grade-explain" aria-label="Baho qanday qo‘yildi">
      <p>
        {grade.grade == null ? (
          <>
            <strong>Baho qo‘yilmadi.</strong> Haqqoniy baho uchun kamida {grade.required} ta savolga javob berish kerak, siz{" "}
            {grade.answered} tasiga javob berdingiz. Darsni qayta o‘tib, savol-javobni oxirigacha topshiring.
          </>
        ) : (
          <>
            Baho savol-javobdagi <strong>{grade.total} ta savolning hammasi</strong> bo‘yicha qo‘yildi: o‘rtacha{" "}
            <strong>{grade.score}/100</strong>.
            {missed > 0 && ` Javob berilmagan ${missed} ta savol 0 ball hisoblandi.`}
          </>
        )}
      </p>
      <ul className="report-grade-explain__scale" aria-label="Baholash shkalasi">
        {GRADE_BANDS.map(([g, range]) => (
          <li key={g} className={grade.grade === g ? "is-current" : ""}>
            <strong>{g}</strong> {range}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Sinf darsi: har bir talabaning bahosi (o'qituvchi uchun). */
function StudentsTable({ students, plan }) {
  const perStudent = plan?.perStudent || 1;
  return (
    <section className="report-students" aria-labelledby="report-students-title">
      <h3 id="report-students-title">
        <TbUsersGroup aria-hidden="true" /> Talabalar natijalari
      </h3>
      {students.length ? (
        <div className="report-students__scroll">
          <table className="report-students__table">
            <thead>
              <tr>
                <th scope="col">Talaba</th>
                <th scope="col">Javoblar</th>
                <th scope="col">Ball</th>
                <th scope="col">Baho</th>
              </tr>
            </thead>
            <tbody>
              {students.map((st) => {
                const g = st.grade || {};
                return (
                  <tr key={st.name}>
                    <th scope="row">{st.name}</th>
                    <td>
                      {st.answered}/{g.total || perStudent}
                    </td>
                    <td>{g.score ?? "—"}</td>
                    <td>
                      {g.grade != null ? (
                        <span className={`report-students__grade report-students__grade--${g.grade}`} title={GRADE_LABELS[g.grade]}>
                          {g.grade}
                          <small>{GRADE_LABELS[g.grade]}</small>
                        </span>
                      ) : (
                        <span className="report-students__grade report-students__grade--none" title="Javoblar yetarli emas">
                          —<small>qo‘yilmadi</small>
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="report-list__empty">Savol-javobda hech bir talaba javob bermadi.</p>
      )}
      <p className="report-students__note">
        Har bir talaba o‘ziga berilgan {perStudent} ta savol bo‘yicha baholandi, javob berilmagan savol 0 ball hisoblanadi.
        Shkala: {GRADE_BANDS.map(([g, range]) => `${g} — ${range}`).join(", ")}.
      </p>
    </section>
  );
}

/** Yakuniy hisobot: umumiy ball, mezonlar, kuchli/zaif mavzular, tavsiyalar, har bir savol tahlili. */
export default function LessonReport({ session, onRestart, onBack }) {
  const report = session.report || {};
  const lesson = session.lesson || {};
  const isClass = report.audience === "class" || session.audience === "class";
  const students = Array.isArray(report.students) ? report.students : [];
  const grade = isClass ? null : report.grade || null;
  // Sinf: baholangan talabalar va ularning o'rtacha bali (bahoga asos bo'lgan ballar)
  const gradedStudents = students.filter((st) => st.grade?.grade != null);
  const classAverage = gradedStudents.length
    ? Math.round(gradedStudents.reduce((sum, st) => sum + st.grade.score, 0) / gradedStudents.length)
    : null;
  // Halqa va sarlavha bahoga asos bo'lgan ball bilan bir xil (javobsiz savollar 0 hisoblangan)
  const score = isClass ? classAverage ?? report.overallScore ?? null : grade?.score ?? report.overallScore ?? null;
  const evaluations = session.evaluations || [];
  const counts = report.counts || {};
  const criteria = report.criteria || {};
  const hasCriteria = CRITERIA.some(([key]) => criteria[key] != null);
  // Baho qo'yilmagan bo'lsa (javob kam), sarlavha va kayfiyat ham baho bermaydi
  const verdictScore = grade ? grade.score : score;
  const mood = verdictScore == null ? "neutral" : verdictScore >= 71 ? "happy" : "supportive";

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
          <h2>{isClass ? "Sinf darsi yakunlandi" : headline(verdictScore)}</h2>
          {report.summary && <p className="report-hero__summary">{report.summary}</p>}
          <div className="report-hero__stats">
            {isClass ? (
              <span>
                <strong>{students.length}</strong> talaba javob berdi
              </span>
            ) : (
              <span>
                <strong>{report.answeredCount ?? 0}</strong>/{report.questionCount ?? 0} savol
              </span>
            )}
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
        <div className="report-hero__result">
          <ScoreRing score={score} label={isClass && classAverage != null ? "o‘rtacha" : "ball"} />
          {isClass ? (
            <div className="report-grade report-grade--class" role="img" aria-label={`${gradedStudents.length} ta talaba baholandi`}>
              <span className="report-grade__caption">Talaba</span>
              <strong>{gradedStudents.length}</strong>
              <span className="report-grade__label">baholandi</span>
            </div>
          ) : (
            <GradeBadge grade={grade} />
          )}
        </div>
      </section>

      {isClass ? <StudentsTable students={students} plan={report.classPlan || session.classPlan} /> : <GradeExplain grade={grade} />}

      {score == null && (
        <p className="report-note">
          <TbAlertCircle aria-hidden="true" />{" "}
          {isClass
            ? "Savol-javob o‘tkazilmadi — talabalar baholanmadi."
            : "Og‘zaki imtihon topshirilmadi. Bilimingizni tekshirish uchun darsni qayta o‘tib, imtihon savollariga javob bering."}
        </p>
      )}

      {hasCriteria && (
        <section className="report-criteria">
          <h3>Mezonlar bo‘yicha natija</h3>
          <div className="report-criteria__list">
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
          </div>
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
          title={isClass ? "Eng kuchli javoblar" : "Eng kuchli javoblaringiz"}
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

      <div className="report-pair">
        <section className="report-reco">
          <h3>
            <TbTargetArrow aria-hidden="true" /> {isClass ? "Keyingi darslar uchun tavsiyalar" : "Shaxsiy tavsiyalar"}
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
      </div>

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
          <TbRefresh aria-hidden="true" /> {isClass ? "Darsni qayta o‘tkazish" : "Darsni qayta o‘tish"}
        </button>
      </div>
    </div>
  );
}
