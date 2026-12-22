import {
  TbArrowRight,
  TbCheck,
  TbClock,
  TbDownload,
  TbFileTypePdf,
  TbFileTypePpt,
  TbMaximize,
  TbSparkles,
  TbX,
} from "react-icons/tb";
import TutorLessonMock from "../TutorLessonMock.jsx";

/*
 * Imkoniyatlar sahifasidagi "jonli" UI namunalari (bezak: aria-hidden) — rasm emas, sof HTML/CSS,
 * shuning uchun tez yuklanadi va light/dark mode'da avtomatik moslashadi.
 */

export function LiveQuizMock() {
  const options = [
    { text: "Toshkent", color: "red" },
    { text: "Samarqand", color: "blue", correct: true },
    { text: "Buxoro", color: "orange" },
    { text: "Xiva", color: "green" },
  ];
  return (
    <div className="lp-mock" aria-hidden="true">
      <div className="landing-preview-top">
        <span className="landing-preview-live">
          <span className="landing-live-dot" /> Jonli
        </span>
        <span className="landing-preview-pin">PIN: 274 518</span>
        <span className="landing-preview-timer">
          <TbClock /> 9
        </span>
      </div>
      <p className="landing-preview-meta">Savol 4 / 12 · Tarix</p>
      <p className="lp-mock-question">Amir Temur davlatining poytaxti qaysi shahar edi?</p>
      <div className="landing-preview-options">
        {options.map((o) => (
          <div
            key={o.text}
            className={`landing-option landing-option--${o.color} ${o.correct ? "is-correct" : ""}`}
          >
            <span>{o.text}</span>
            {o.correct && <TbCheck />}
          </div>
        ))}
      </div>
      <div className="lp-mock-progress">
        <span>Javob berdi: 24 / 28</span>
        <span className="lp-mock-bar">
          <span style={{ width: "86%" }} />
        </span>
      </div>
    </div>
  );
}

export function AiMock() {
  const questions = [
    "Fotosintez qaysi organoidda sodir bo'ladi?",
    "Fotosintez uchun qaysi gaz zarur?",
    "Xlorofill qanday rangda bo'ladi?",
  ];
  return (
    <div className="lp-mock" aria-hidden="true">
      <div className="lp-mock-prompt">
        <TbSparkles />
        <span>
          Mavzu: <b>Fotosintez</b> · 7-sinf · 10 ta savol
        </span>
      </div>
      <div className="lp-mock-generated">
        {questions.map((q, i) => (
          <div key={q} className="lp-mock-q" style={{ animationDelay: `${i * 0.25}s` }}>
            <span className="lp-mock-q-num">{i + 1}</span>
            {q}
          </div>
        ))}
        <div className="lp-mock-q lp-mock-q--more" style={{ animationDelay: "0.75s" }}>
          + yana 7 ta savol tayyor
        </div>
      </div>
    </div>
  );
}

export function SourceMock() {
  return (
    <div className="lp-mock lp-mock--source" aria-hidden="true">
      <div className="lp-mock-files">
        <div className="lp-mock-file">
          <span className="landing-tile landing-tile--orange landing-tile--sm">
            <TbFileTypePpt />
          </span>
          <span>
            <b>Fizika 7-dars.pptx</b>
            <small>24 slayd</small>
          </span>
        </div>
        <div className="lp-mock-file">
          <span className="landing-tile landing-tile--red landing-tile--sm">
            <TbFileTypePdf />
          </span>
          <span>
            <b>Darslik bobi.pdf</b>
            <small>8 sahifa</small>
          </span>
        </div>
      </div>
      <div className="lp-mock-arrow">
        <TbArrowRight />
      </div>
      <div className="lp-mock-result">
        <span className="landing-tile landing-tile--violet">
          <TbSparkles />
        </span>
        <b>15 ta savol tayyor</b>
        <small>Variantlar va to'g'ri javoblar bilan</small>
      </div>
    </div>
  );
}

export function WheelMock() {
  const names = ["Aziz", "Madina", "Sardor", "Nilufar", "Bekzod", "Zarina"];
  return (
    <div className="lp-mock lp-mock--wheel" aria-hidden="true">
      <div className="lp-wheel">
        <div className="lp-wheel-disc">
          {names.map((n, i) => (
            <span
              key={n}
              className="lp-wheel-label"
              style={{ "--a": `${i * 60 + 30}deg` }}
            >
              {n}
            </span>
          ))}
        </div>
        <span className="lp-wheel-pin" />
        <span className="lp-wheel-hub" />
      </div>
      <div className="lp-wheel-result">
        Tanlandi: <b>Madina</b> 🎯
      </div>
    </div>
  );
}

export function TrueFalseMock() {
  return (
    <div className="lp-mock" aria-hidden="true">
      <p className="landing-preview-meta">To'g'ri yoki noto'g'ri? · Geografiya</p>
      <p className="lp-mock-question">Amudaryo Orol dengiziga quyiladi.</p>
      <div className="lp-tf">
        <div className="lp-tf-btn lp-tf-btn--true is-correct">
          <TbCheck /> To'g'ri
        </div>
        <div className="lp-tf-btn lp-tf-btn--false">
          <TbX /> Noto'g'ri
        </div>
      </div>
      <div className="lp-mock-progress">
        <span>To'g'ri topdi: 82%</span>
        <span className="lp-mock-bar lp-mock-bar--green">
          <span style={{ width: "82%" }} />
        </span>
      </div>
    </div>
  );
}

export function SlidesMock() {
  return (
    <div className="lp-mock lp-mock--slides" aria-hidden="true">
      <div className="lp-slide">
        <span className="lp-slide-tag">3 / 10</span>
        <b>Sun'iy intellekt ta'limda</b>
        <span className="lp-slide-line" />
        <span className="lp-slide-line lp-slide-line--short" />
        <div className="lp-slide-cols">
          <span />
          <span />
        </div>
      </div>
      <div className="lp-slide-thumbs">
        {[1, 2, 3, 4, 5].map((n) => (
          <span key={n} className={n === 3 ? "is-active" : undefined} />
        ))}
      </div>
      <div className="lp-slide-actions">
        <span className="lp-chip">
          <TbDownload /> PowerPoint
        </span>
        <span className="lp-chip">
          <TbMaximize /> To'liq ekran
        </span>
      </div>
    </div>
  );
}

export function LeaderboardMock() {
  const rows = [
    { name: "Malika", xp: "2 480", change: "+2", up: true, streak: 5 },
    { name: "Jasur", xp: "2 310", change: "−1" },
    { name: "Dilnoza", xp: "2 150", change: "+1", up: true },
    { name: "Otabek", xp: "1 920" },
  ];
  return (
    <div className="lp-mock" aria-hidden="true">
      <p className="landing-preview-meta">Peshqadamlar · 7-savoldan keyin</p>
      <div className="landing-preview-board lp-board">
        {rows.map((r, i) => (
          <div key={r.name} className="landing-board-row">
            <span className={`landing-board-rank rank-${i + 1}`}>{i + 1}</span>
            <span className="landing-board-name">
              {r.name}
              {r.streak && <span className="lp-streak">🔥 {r.streak}</span>}
            </span>
            {r.change && (
              <span className={`lp-rank-change ${r.up ? "is-up" : "is-down"}`}>
                {r.change}
              </span>
            )}
            <span className="landing-board-xp">{r.xp} XP</span>
          </div>
        ))}
      </div>
      <div className="lp-reactions">
        {["🔥", "👏", "🎉", "😮", "🚀"].map((e) => (
          <span key={e}>{e}</span>
        ))}
      </div>
    </div>
  );
}

/** Hatify AI Tutor: jonli ovozli dars (markazda ilovadagi jonli logo). */
export function TutorMock() {
  return <TutorLessonMock tone="light" />;
}
