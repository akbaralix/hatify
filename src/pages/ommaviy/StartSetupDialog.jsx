import { useId, useRef, useState } from "react";
import ConfirmDialog from "../../components/ConfirmDialog/ConfirmDialog.jsx";
import SegmentedControl from "../../components/SegmentedControl/SegmentedControl.jsx";

const toOptions = (values) => values.map((value) => ({ value, label: String(value) }));

// Server ham shu chegaraga amal qiladi (server/utils/quizSnapshot.js)
const MIN_QUESTIONS = 5;
const MAX_QUESTIONS = 25;
const DEFAULT_TIME = 20;

/** Mavzuning o'z vaqti tanlovlar orasida doim bor. */
function choicesOf({ library }) {
  const time = library?.timeLimit ?? DEFAULT_TIME;
  const times = [...new Set([10, 20, 30, 60, time])].sort((a, b) => a - b);
  return [
    { key: "timeLimit", label: "Har savolga vaqt, soniya", options: toOptions(times) },
    { key: "points", label: "Har savolga ball", options: toOptions([50, 100, 200]) },
  ];
}

/**
 * Savollari tasodifiy tanlanadigan viktorina (quiz.drawCount) boshlanishidan oldingi sozlamalar.
 * Faqat ochilganda chiziladi — har safar standart qiymatlardan boshlanadi.
 */
export default function StartSetupDialog({ quiz, busy, onStart, onClose }) {
  const countId = useId();
  const countRef = useRef(null);
  // Matn sifatida saqlanadi: yozish paytida maydon bo'sh ham bo'la oladi
  const [count, setCount] = useState(String(quiz.drawCount));
  const [settings, setSettings] = useState({
    timeLimit: quiz.library?.timeLimit ?? DEFAULT_TIME,
    points: 100,
  });

  // Bazadagi savollardan ko'p so'rab bo'lmaydi
  const max = Math.min(quiz.library?.size ?? MAX_QUESTIONS, MAX_QUESTIONS);
  const questionCount = Number(count);
  const isCountValid = questionCount >= MIN_QUESTIONS && questionCount <= max;

  const start = () => {
    if (busy) return;
    if (isCountValid) onStart({ questionCount, ...settings });
    else countRef.current?.select();
  };

  return (
    <ConfirmDialog open title={quiz.title} confirmLabel="Boshlash" busy={busy} onConfirm={start} onClose={onClose}>
      <div className="start-setup">
        <div className="start-setup__field">
          <label htmlFor={countId}>Savollar soni</label>
          <input
            ref={countRef}
            id={countId}
            className="start-setup__count"
            type="text"
            inputMode="numeric"
            autoComplete="off"
            enterKeyHint="go"
            maxLength={2}
            value={count}
            onChange={(e) => setCount(e.target.value.replace(/\D/g, ""))}
            onFocus={(e) => e.target.select()}
            onKeyDown={(e) => e.key === "Enter" && start()}
            aria-invalid={!isCountValid}
            aria-describedby={`${countId}-hint`}
          />
          <small id={`${countId}-hint`} className={`start-setup__hint ${isCountValid ? "" : "is-error"}`.trim()}>
            {MIN_QUESTIONS} dan {max} gacha raqam kiriting
          </small>
        </div>
        {choicesOf(quiz).map(({ key, label, options }) => (
          <div key={key} className="start-setup__field">
            <span aria-hidden="true">{label}</span>
            <SegmentedControl
              block
              options={options}
              value={settings[key]}
              onChange={(value) => setSettings((prev) => ({ ...prev, [key]: value }))}
              label={label}
            />
          </div>
        ))}
      </div>
    </ConfirmDialog>
  );
}
