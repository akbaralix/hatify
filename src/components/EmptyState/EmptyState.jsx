import "./EmptyState.css";

/**
 * Bo'sh holat (ma'lumot yo'q, qidiruv natijasi topilmadi, xato) uchun yagona komponent.
 */
function EmptyState({ icon, title, description, action, tone = "neutral" }) {
  return (
    <div className={`empty-state empty-state--${tone}`} role="status">
      {icon && (
        <div className="empty-state__icon" aria-hidden="true">
          {icon}
        </div>
      )}
      {title && <h3 className="empty-state__title">{title}</h3>}
      {description && <p className="empty-state__text">{description}</p>}
      {action && <div className="empty-state__action">{action}</div>}
    </div>
  );
}

export default EmptyState;
