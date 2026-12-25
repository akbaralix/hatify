import { useId } from "react";
import ModalOverlay from "../ModalOverlay";
import "./ConfirmDialog.css";

/** Tasdiqlash oynasi (o'chirish, chiqish, qayta boshlash). */
export default function ConfirmDialog({
  open,
  title,
  children,
  confirmLabel,
  cancelLabel = "Bekor qilish",
  tone = "primary",
  busy = false,
  onConfirm,
  onClose,
}) {
  const titleId = useId();
  if (!open) return null;
  return (
    <ModalOverlay isOpen onClose={busy ? undefined : onClose} aria-labelledby={titleId}>
      <div className="confirm-dialog">
        <h3 id={titleId} className="confirm-dialog__title">
          {title}
        </h3>
        <div className="confirm-dialog__text">{children}</div>
        <div className="confirm-dialog__actions">
          <button type="button" className="ui-btn ui-btn--ghost" onClick={onClose} disabled={busy}>
            {cancelLabel}
          </button>
          <button type="button" className={`ui-btn ui-btn--${tone}`} onClick={onConfirm} disabled={busy}>
            {busy && <span className="ui-spinner" aria-hidden="true" />}
            {confirmLabel}
          </button>
        </div>
      </div>
    </ModalOverlay>
  );
}
