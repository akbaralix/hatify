import "./SectionHeader.css";

/** Bo'lim sarlavhasi: rangli ikonka, nom, soni va ixtiyoriy amal. `tone` — ui-tile rangi. */
export default function SectionHeader({ icon, tone = "violet", title, count, action, id }) {
  return (
    <div className="section-header">
      {icon && (
        <span className={`ui-tile ui-tile--${tone}`} aria-hidden="true">
          {icon}
        </span>
      )}
      <h2 className="section-header__title" id={id}>
        {title}
      </h2>
      {count != null && <span className="section-header__count">{count}</span>}
      {action && <div className="section-header__action">{action}</div>}
    </div>
  );
}
