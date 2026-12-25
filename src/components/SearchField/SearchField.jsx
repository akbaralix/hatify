import { TbSearch, TbX } from "react-icons/tb";
import "./SearchField.css";

/** Qidiruv maydoni. `onChange` tayyor matnni oladi. */
export default function SearchField({ value, onChange, placeholder, label, className = "" }) {
  return (
    <div className={`search-field ${className}`.trim()} role="search">
      <TbSearch className="search-field__icon" aria-hidden="true" />
      <input
        type="text"
        inputMode="search"
        enterKeyHint="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={label}
      />
      {value && (
        <button type="button" className="search-field__clear" onClick={() => onChange("")} aria-label="Qidiruvni tozalash">
          <TbX aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
