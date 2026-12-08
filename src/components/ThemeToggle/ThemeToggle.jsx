import { IoDesktopOutline, IoMoonOutline, IoSunnyOutline } from "react-icons/io5";
import { useTheme } from "../../theme/theme.js";
import "./ThemeToggle.css";

const OPTIONS = [
  { id: "system", label: "Avtomatik", Icon: IoDesktopOutline },
  { id: "light", label: "Yorug'", Icon: IoSunnyOutline },
  { id: "dark", label: "Qorong'i", Icon: IoMoonOutline },
];

const LABELS = Object.fromEntries(OPTIONS.map((o) => [o.id, o.label]));

/**
 * Mavzu tanlagich.
 * - variant="segmented": uchta tugmali panel (Avtomatik / Yorug' / Qorong'i)
 * - variant="icon": bitta ixcham tugma, bosilganda navbatdagi rejimga o'tadi
 */
function ThemeToggle({ variant = "segmented", className = "" }) {
  const { preference, isDark, setPreference, cycle } = useTheme();

  if (variant === "icon") {
    const current = OPTIONS.find((o) => o.id === preference) || OPTIONS[0];
    const CurrentIcon =
      preference === "system"
        ? IoDesktopOutline
        : isDark
          ? IoMoonOutline
          : IoSunnyOutline;
    const nextId =
      OPTIONS[(OPTIONS.indexOf(current) + 1) % OPTIONS.length].id;
    const title = `Mavzu: ${LABELS[preference]} (bosing: ${LABELS[nextId]})`;

    return (
      <button
        type="button"
        className={`theme-toggle-icon ${className}`.trim()}
        onClick={cycle}
        title={title}
        aria-label={title}
      >
        <CurrentIcon aria-hidden="true" />
      </button>
    );
  }

  return (
    <div
      className={`theme-toggle-segmented ${className}`.trim()}
      role="radiogroup"
      aria-label="Mavzu"
    >
      {OPTIONS.map(({ id, label, Icon }) => {
        const active = preference === id;
        return (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={active}
            className={`theme-toggle-option ${active ? "is-active" : ""}`}
            onClick={() => setPreference(id)}
            title={label}
          >
            <Icon aria-hidden="true" />
            <span className="theme-toggle-label">{label}</span>
          </button>
        );
      })}
    </div>
  );
}

export default ThemeToggle;
