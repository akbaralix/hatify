import { useEffect, useRef, useState } from "react";
import { TbDotsVertical, TbLock, TbPencil, TbTrash, TbWorld } from "react-icons/tb";
import "./QuizMenu.css";

/** Viktorina kartasidagi "uch nuqta" menyusi: tahrirlash, ommaviylik va o'chirish. */
export default function QuizMenu({ title, isPublic, isBusy, onEdit, onToggleVisibility, onDelete }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const handlePointerDown = (e) => {
      if (!rootRef.current?.contains(e.target)) setOpen(false);
    };
    const handleKeyDown = (e) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const run = (action) => () => {
    setOpen(false);
    action();
  };

  return (
    <div className="quiz-menu" ref={rootRef}>
      <button
        type="button"
        className="quiz-menu__trigger"
        onClick={() => setOpen(!open)}
        aria-label={`${title} amallari`}
        aria-expanded={open}
        aria-haspopup="menu"
      >
        <TbDotsVertical aria-hidden="true" />
      </button>

      {open && (
        <div className="quiz-menu__panel" role="menu">
          <button type="button" role="menuitem" onClick={run(onEdit)}>
            <TbPencil aria-hidden="true" />
            Tahrirlash
          </button>
          <button type="button" role="menuitem" disabled={isBusy} onClick={run(onToggleVisibility)}>
            {isPublic ? <TbLock aria-hidden="true" /> : <TbWorld aria-hidden="true" />}
            {isPublic ? "Ommaviy emas qilish" : "Ommaviy qilish"}
          </button>
          <button type="button" role="menuitem" className="is-danger" onClick={run(onDelete)}>
            <TbTrash aria-hidden="true" />
            O'chirish
          </button>
        </div>
      )}
    </div>
  );
}
