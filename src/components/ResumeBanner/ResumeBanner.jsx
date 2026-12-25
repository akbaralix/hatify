import { TbHourglass, TbPlayerPlay } from "react-icons/tb";
import { Link } from "react-router-dom";
import "./ResumeBanner.css";

/** Tugallanmagan o'yinga bir bosishda qaytarish. `children` — qaysi o'yin ekani. */
export default function ResumeBanner({ to, children }) {
  return (
    <section className="resume-banner" aria-label="Tugallanmagan o'yin">
      <span className="ui-tile ui-tile--orange" aria-hidden="true">
        <TbHourglass />
      </span>
      <p className="resume-banner__text">{children}</p>
      <Link to={to} className="ui-btn ui-btn--primary">
        <TbPlayerPlay aria-hidden="true" />
        Davom etish
      </Link>
    </section>
  );
}
