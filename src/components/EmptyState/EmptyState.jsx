import { Sticker } from "../Sticker/Sticker.jsx";
import "./EmptyState.css";

/**
 * Bo'sh holat (ma'lumot yo'q, qidiruv natijasi topilmadi, xato) uchun yagona komponent.
 * `sticker` — stickers.js'dagi nom; ixcham joylarda uning o'rniga `icon` beriladi.
 */
function EmptyState({ sticker, icon, title, description, action, tone = "neutral" }) {
  return (
    <div className={`empty-state empty-state--${tone}`} role="status">
      {sticker ? (
        <Sticker name={sticker} className="empty-state__sticker" />
      ) : (
        icon && (
          <span className={`ui-tile ui-tile--lg ui-tile--${tone === "danger" ? "red" : "violet"}`} aria-hidden="true">
            {icon}
          </span>
        )
      )}
      {title && <h3 className="empty-state__title">{title}</h3>}
      {description && <p className="empty-state__text">{description}</p>}
      {action && <div className="empty-state__action">{action}</div>}
    </div>
  );
}

export default EmptyState;
