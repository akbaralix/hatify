import { TbHourglass, TbPlayerPlay } from "react-icons/tb";
import { Link } from "react-router-dom";
import "./ResumeBanner.css";

/** Sahifadagi ixcham xabar: belgi, matn va bitta amal. */
export function Banner({ icon, action, children, ...props }) {
  return (
    <section className="resume-banner" {...props}>
      <span className="ui-tile ui-tile--orange" aria-hidden="true">
        {icon}
      </span>
      <p className="resume-banner__text">{children}</p>
      {action}
    </section>
  );
}

/** Tugallanmagan o'yinga bir bosishda qaytarish. `children` — qaysi o'yin ekani. */
export default function ResumeBanner({ to, children }) {
  return (
    <Banner
      aria-label="Tugallanmagan o'yin"
      icon={<TbHourglass />}
      action={
        <Link to={to} className="ui-btn ui-btn--primary">
          <TbPlayerPlay aria-hidden="true" />
          Davom etish
        </Link>
      }
    >
      {children}
    </Banner>
  );
}
