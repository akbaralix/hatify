import "./SegmentedControl.css";

/**
 * Bir nechta variantdan bittasini tanlash. `options`: [{ value, label, icon?, hint? }].
 * `block` — butun kenglikni teng bo'lib egallaydi.
 */
export default function SegmentedControl({ options, value, onChange, label, block = false, className = "" }) {
  return (
    <div className={`segmented ${block ? "segmented--block" : ""} ${className}`.trim()} role="group" aria-label={label}>
      {options.map((option) => {
        const isActive = option.value === value;
        return (
          <button
            key={String(option.value)}
            type="button"
            className={`segmented__item ${isActive ? "is-active" : ""}`.trim()}
            aria-pressed={isActive}
            title={option.hint}
            onClick={() => onChange(option.value)}
          >
            {option.icon}
            <span>{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}
