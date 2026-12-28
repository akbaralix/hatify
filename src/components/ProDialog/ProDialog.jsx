import { useNavigate } from "react-router-dom";
import ConfirmDialog from "../ConfirmDialog/ConfirmDialog.jsx";

/** Bepul limit tugaganda yoki Pro funksiya tanlanganda chiqadigan oyna. `message` bo'sh bo'lsa yopiq. */
export default function ProDialog({ message, onClose, cancelLabel = "Hozir emas" }) {
  const navigate = useNavigate();
  return (
    <ConfirmDialog
      open={Boolean(message)}
      title="Hatify Pro"
      confirmLabel="Pro haqida"
      cancelLabel={cancelLabel}
      onClose={onClose}
      onConfirm={() => {
        onClose();
        navigate("/pro");
      }}
    >
      {message}
    </ConfirmDialog>
  );
}
