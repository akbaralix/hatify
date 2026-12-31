import { useState } from "react";
import ConfirmDialog from "../../components/ConfirmDialog/ConfirmDialog.jsx";
import SegmentedControl from "../../components/SegmentedControl/SegmentedControl.jsx";

const toOptions = (values, unit = "") => values.map((value) => ({ value, label: `${value}${unit}` }));

const FIELDS = [
  { key: "questionCount", label: "Savollar soni", options: toOptions([5, 10, 15, 20, 25]) },
  { key: "timeLimit", label: "Har savolga vaqt, soniya", options: toOptions([10, 20, 30, 60]) },
  { key: "points", label: "Har savolga ball", options: toOptions([50, 100, 200]) },
];

/**
 * Savollari tasodifiy tanlanadigan viktorina (quiz.drawCount) boshlanishidan oldingi sozlamalar.
 * Faqat ochilganda chiziladi — har safar standart qiymatlardan boshlanadi.
 */
export default function StartSetupDialog({ quiz, busy, onStart, onClose }) {
  const [settings, setSettings] = useState({ questionCount: quiz.drawCount, timeLimit: 20, points: 100 });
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
        {FIELDS.map(({ key, label, options }) => (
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
