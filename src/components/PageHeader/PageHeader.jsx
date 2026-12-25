import { TbArrowLeft } from "react-icons/tb";
import "./PageHeader.css";

/** Sahifa sarlavhasi: orqaga tugmasi, nom, izoh va o'ng tomonda amallar. */
export default function PageHeader({ title, subtitle, onBack, actions }) {
  return (
    <header className="page-header">
      {onBack && (
        <button type="button" className="ui-icon-btn" onClick={onBack} title="Ortga" aria-label="Ortga">
          <TbArrowLeft aria-hidden="true" />
        </button>
      )}
      <div className="page-header__text">
        <h1 className="page-header__title">{title}</h1>
        {subtitle && <p className="page-header__subtitle">{subtitle}</p>}
      </div>
      {actions && <div className="page-header__actions">{actions}</div>}
    </header>
  );
}
