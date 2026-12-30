import { createElement, useId, useState } from "react";
import { IoAdd, IoClose } from "react-icons/io5";
import ModalOverlay from "../../components/ModalOverlay";
import SearchField from "../../components/SearchField/SearchField.jsx";
import {
  ICON_NAMES,
  NO_ICON,
  getIconComponent,
  getIconLabel,
} from "./slideIcons.js";
import "./SlideIcon.css";

function Glyph({ name }) {
  return createElement(getIconComponent(name), {
    strokeWidth: 1.75,
    "aria-hidden": true,
  });
}

function IconPicker({ value, onSelect, onClose }) {
  const titleId = useId();
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const names = q
    ? ICON_NAMES.filter((n) => getIconLabel(n).toLowerCase().includes(q))
    : ICON_NAMES;
  const select = (name) => {
    onSelect(name);
    onClose();
  };

  return (
    <ModalOverlay isOpen onClose={onClose} aria-labelledby={titleId}>
      <div className="icon-picker">
        <div className="icon-picker__head">
          <h3 id={titleId}>Ikonkani tanlang</h3>
          <button
            type="button"
            className="ui-icon-btn"
            onClick={onClose}
            aria-label="Yopish"
          >
            <IoClose />
          </button>
        </div>
        <SearchField
          value={query}
          onChange={setQuery}
          placeholder="Masalan: kitob, suv, energiya"
          label="Ikonka qidirish"
        />
        <div className="icon-picker__grid">
          {names.map((name) => (
            <button
              key={name}
              type="button"
              className={name === value ? "is-selected" : ""}
              aria-pressed={name === value}
              onClick={() => select(name)}
            >
              <Glyph name={name} />
              <span>{getIconLabel(name)}</span>
            </button>
          ))}
          {names.length === 0 && <p>Bunday ikonka topilmadi.</p>}
        </div>
        {value && (
          <button
            type="button"
            className="ui-btn ui-btn--ghost"
            onClick={() => select(NO_ICON)}
          >
            Ikonkani olib tashlash
          </button>
        )}
      </div>
    </ModalOverlay>
  );
}

/** Slayddagi ikonka. `onChange` berilsa bosib almashtiriladi. */
export default function SlideIcon({
  name,
  onChange,
  className = "",
  label = "Ikonka",
}) {
  const [isPicking, setIsPicking] = useState(false);
  if (!onChange) {
    return name ? (
      <span className={`slide-icon ${className}`} aria-hidden="true">
        <Glyph name={name} />
      </span>
    ) : null;
  }
  return (
    <>
      <button
        type="button"
        className={`slide-icon ${className} ${name ? "" : "is-empty"}`}
        onClick={() => setIsPicking(true)}
        title="Ikonkani almashtirish"
        aria-label={`${label}: ${name ? getIconLabel(name) : "yo'q"}. Almashtirish`}
      >
        {name ? <Glyph name={name} /> : <IoAdd />}
      </button>
      {isPicking && (
        <IconPicker
          value={name}
          onSelect={onChange}
          onClose={() => setIsPicking(false)}
        />
      )}
    </>
  );
}
