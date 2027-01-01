import { useState } from "react";
import ConfirmDialog from "../../components/ConfirmDialog/ConfirmDialog.jsx";
import SegmentedControl from "../../components/SegmentedControl/SegmentedControl.jsx";

const toOptions = (values, unit = "") => values.map((value) => ({ value, label: `${value}${unit}` }));

const MAX_QUESTIONS = 25;
const DEFAULT_TIME = 20;

/** Tanlovlar viktorinaga mos: bazadagidan ko'p savol taklif qilinmaydi, mavzuning o'z vaqti doim bor. */
function fieldsOf({ library }) {
  const max = Math.min(library?.size ?? MAX_QUESTIONS, MAX_QUESTIONS);
  const time = library?.timeLimit ?? DEFAULT_TIME;
  const counts = [5, 10, 15, 20, 25].filter((n) => n < max);
  const times = [...new Set([10, 20, 30, 60, time])].sort((a, b) => a - b);
  return [
    { key: "questionCount", label: "Savollar soni", options: toOptions([...counts, max]) },
    { key: "timeLimit", label: "Har savolga vaqt, soniya", options: toOptions(times) },
    { key: "points", label: "Har savolga ball", options: toOptions([50, 100, 200]) },
  ];
}

/**
 * Savollari tasodifiy tanlanadigan viktorina (quiz.drawCount) boshlanishidan oldingi sozlamalar.
 * Faqat ochilganda chiziladi — har safar standart qiymatlardan boshlanadi.
 */
export default function StartSetupDialog({ quiz, busy, onStart, onClose }) {
  const [settings, setSettings] = useState({
    questionCount: quiz.drawCount,
    timeLimit: quiz.library?.timeLimit ?? DEFAULT_TIME,
    points: 100,
  });
  return (
    <ConfirmDialog
      open
      title={quiz.title}
      confirmLabel="Boshlash"
      busy={busy}
      onConfirm={() => onStart(settings)}
      onClose={onClose}
    >
      <div className="start-setup">
        {fieldsOf(quiz).map(({ key, label, options }) => (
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
