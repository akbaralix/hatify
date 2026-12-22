import ModalOverlay from "../../../../components/ModalOverlay";

/** Tasdiqlash oynasi (o'chirish, darsdan chiqish, qayta boshlash). */
export default function TutorConfirm({ open, title, children, confirmLabel, cancelLabel = "Bekor qilish", tone = "primary", busy = false, onConfirm, onClose }) {
  if (!open) return null;
  return (
    <ModalOverlay isOpen onClose={busy ? undefined : onClose} aria-labelledby="tutor-confirm-title">
      <div className="tutor-confirm">
        <h3 id="tutor-confirm-title" className="tutor-confirm__title">
          {title}
        </h3>
        <div className="tutor-confirm__text">{children}</div>
        <div className="tutor-confirm__actions">
          <button type="button" className="ui-btn ui-btn--ghost" onClick={onClose} disabled={busy}>
            {cancelLabel}
          </button>
          <button
            type="button"
            className={`ui-btn ${tone === "danger" ? "tutor-btn--danger" : "ui-btn--primary"}`}
            onClick={onConfirm}
            disabled={busy}
          >
            {busy ? <span className="tutor-spinner" aria-hidden="true" /> : null}
            {confirmLabel}
          </button>
        </div>
      </div>
    </ModalOverlay>
  );
}
