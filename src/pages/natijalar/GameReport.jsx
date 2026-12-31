import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate, useParams } from "react-router-dom";
import { TbCheck, TbFileSpreadsheet, TbMinus, TbX } from "react-icons/tb";
import { fetchReportExcel, getGameReport } from "../../api/reportApi.js";
import { isProRequired } from "../../api/proApi.js";
import EmptyState from "../../components/EmptyState/EmptyState.jsx";
import PageHeader from "../../components/PageHeader/PageHeader.jsx";
import ProDialog from "../../components/ProDialog/ProDialog.jsx";
import SectionHeader from "../../components/SectionHeader/SectionHeader.jsx";
import SegmentedControl from "../../components/SegmentedControl/SegmentedControl.jsx";
import { toast } from "../../components/Toast/toast.js";
import { formatDateTime } from "../../utils/format.js";
import "./natijalar.css";

const HISTORY_PATH = "/profil?tab=results";
// Yarmidan kami to'g'ri topgan savol qayta tushuntirishga loyiq
const HARD_QUESTION_BELOW = 50;

const TABS = [
  { value: "questions", label: "Savollar" },
  { value: "players", label: "O'quvchilar" },
];

function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

const fileNameOf = (title) => `${title.replace(/[\\/:*?"<>|]+/g, " ").trim() || "Hisobot"} - natijalar.xlsx`;

function QuestionRow({ question, number }) {
  const { text, image, options, correctIndex, optionCounts, unanswered, accuracy } = question;
  return (
    <li className="report-question">
      <div className="report-question__head">
        {image && <img className="report-question__image" src={image} alt="Savol rasmi" loading="lazy" />}
        <h3>
          {number}. {text}
        </h3>
        <strong className={accuracy < HARD_QUESTION_BELOW ? "is-low" : undefined}>{accuracy}%</strong>
      </div>
      <ul className="report-options">
        {options.map((option, i) => (
          <li key={i} className={i === correctIndex ? "is-correct" : undefined}>
            <span>
              {i === correctIndex && <TbCheck role="img" aria-label="To'g'ri javob" />}
              {option}
            </span>
            <span>{optionCounts[i]}</span>
          </li>
        ))}
        {unanswered > 0 && (
          <li>
            <span>Javob bermagan</span>
            <span>{unanswered}</span>
          </li>
        )}
      </ul>
    </li>
  );
}

function AnswerMark({ answer, number }) {
  const [Icon, tone, label] = !answer
    ? [TbMinus, "none", "javobsiz"]
    : answer.isCorrect
      ? [TbCheck, "ok", "to'g'ri"]
      : [TbX, "bad", "xato"];
  return (
    <span className={`report-mark report-mark--${tone}`} role="img" aria-label={`${number}-savol: ${label}`} title={`${number}-savol: ${label}`}>
      <Icon aria-hidden="true" />
    </span>
  );
}

function PlayerRow({ player }) {
  return (
    <li className="report-player">
      <span className="report-player__rank">{player.rank}</span>
      <div className="report-player__main">
        <h3>{player.name}</h3>
        <div className="report-player__marks">
          {player.answers.map((answer, i) => (
            <AnswerMark key={i} answer={answer} number={i + 1} />
          ))}
        </div>
      </div>
      <div className="report-player__result">
        <strong>{player.accuracy}%</strong>
        <span>{player.score} ball</span>
      </div>
    </li>
  );
}

function ReportContent({ report }) {
  const [tab, setTab] = useState("questions");
  const hard = report.questions.filter((q) => q.accuracy < HARD_QUESTION_BELOW).length;
  const questions = report.questions
    .map((question, i) => ({ question, number: i + 1 }))
    .sort((a, b) => a.question.accuracy - b.question.accuracy);

  return (
    <>
      <dl className="report-summary">
        <div>
          <dt>Sinf natijasi</dt>
          <dd>{report.accuracy}%</dd>
        </div>
        <div>
          <dt>O'yinchilar</dt>
          <dd>{report.players.length}</dd>
        </div>
        <div>
          <dt>Qiyin savollar</dt>
          <dd>
            {hard} / {report.questions.length}
          </dd>
        </div>
      </dl>

      <SegmentedControl block options={TABS} value={tab} onChange={setTab} label="Hisobot bo'limi" />

      {tab === "questions" ? (
        <section className="report-section">
          <SectionHeader title="Eng qiyinidan boshlab" />
          <ol className="report-items" role="list">
            {questions.map(({ question, number }) => (
              <QuestionRow key={number} question={question} number={number} />
            ))}
          </ol>
        </section>
      ) : (
        <ol className="report-items" role="list" aria-label="O'quvchilar">
          {report.players.map((player, i) => (
            <PlayerRow key={i} player={player} />
          ))}
        </ol>
      )}
    </>
  );
}

/** /natijalar/:id — bitta o'yin hisoboti (faqat boshlovchi uchun). */
export default function GameReport() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [proMessage, setProMessage] = useState("");
  const [downloading, setDownloading] = useState(false);
  const query = useQuery({
    queryKey: ["gameReports", id],
    queryFn: ({ signal }) => getGameReport(id, { signal }),
    // Tugagan o'yin o'zgarmaydi
    staleTime: Infinity,
    retry: (count, err) => err?.status !== 404 && count < 2,
  });
  const report = query.data?.report;

  const download = async () => {
    setDownloading(true);
    try {
      downloadBlob(await fetchReportExcel(id), fileNameOf(report.title));
    } catch (err) {
      if (isProRequired(err)) setProMessage(err.message);
      else toast.error(err?.message || "Hisobotni yuklab bo'lmadi");
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="ui-page report-page">
      <PageHeader
        title={report?.title || "O'yin hisoboti"}
        subtitle={report && formatDateTime(report.playedAt)}
        onBack={() => navigate(HISTORY_PATH)}
        actions={
          report && (
            <button type="button" className="ui-btn ui-btn--soft" onClick={download} disabled={downloading}>
              {downloading ? <span className="ui-spinner" aria-hidden="true" /> : <TbFileSpreadsheet aria-hidden="true" />}
              Excel
            </button>
          )
        }
      />
      {report ? (
        <ReportContent report={report} />
      ) : query.isError ? (
        <EmptyState
          tone="danger"
          sticker="thinking"
          title="Hisobotni ochib bo'lmadi"
          description={query.error?.message}
          action={
            <button type="button" className="ui-btn ui-btn--ghost" onClick={() => query.refetch()}>
              Qayta urinish
            </button>
          }
        />
      ) : (
        <div className="report-list" aria-busy="true">
          {[0, 1, 2].map((i) => (
            <div key={i} className="skeleton report-list__skeleton" />
          ))}
        </div>
      )}
      <ProDialog message={proMessage} onClose={() => setProMessage("")} />
    </div>
  );
}
