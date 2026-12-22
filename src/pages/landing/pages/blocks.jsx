import { Link } from "react-router-dom";
import { TbArrowRight, TbCheck, TbChevronDown } from "react-icons/tb";

/** Ikonka plitkasi (landing.css'dagi Telegram uslubidagi ranglar). */
export function Tile({ Icon, tile = "violet", size }) {
  return (
    <span
      className={`landing-tile landing-tile--${tile} ${size ? `landing-tile--${size}` : ""}`.trim()}
      aria-hidden="true"
    >
      <Icon />
    </span>
  );
}

export function CheckList({ items }) {
  return (
    <ul className="lp-checklist">
      {items.map((item) => (
        <li key={item}>
          <TbCheck aria-hidden="true" />
          {item}
        </li>
      ))}
    </ul>
  );
}

/**
 * Katta "ko'rgazma" qatori: bir tomonda matn, ikkinchi tomonda jonli UI namunasi.
 * Qatorlar navbatma-navbat chap/o'ngga almashadi.
 */
export function Showcase({ items }) {
  return (
    <div className="lp-showcase">
      {items.map(({ id, Icon, tile, eyebrow, badge, title, text, points, link, Mock }, i) => (
        <article
          key={title}
          id={id}
          className={`lp-showcase-row ${i % 2 ? "is-reversed" : ""}`.trim()}
        >
          <div className="lp-showcase-text">
            <div className="lp-showcase-label">
              <Tile Icon={Icon} tile={tile} />
              <span className="landing-eyebrow">{eyebrow}</span>
              {badge && <span className="lp-showcase-new">{badge}</span>}
            </div>
            <h3>{title}</h3>
            <p>{text}</p>
            {points && <CheckList items={points} />}
            {link && (
              <Link to={link.to} className="landing-link lp-showcase-link">
                {link.label}
                <TbArrowRight aria-hidden="true" />
              </Link>
            )}
          </div>
          <Mock />
        </article>
      ))}
    </div>
  );
}

/** Kichik kartochkalar to'ri (3 yoki 4 ustun). */
export function CardGrid({ items, columns = 3 }) {
  return (
    <div className={`lp-grid lp-grid--${columns}`}>
      {items.map(({ Icon, tile, title, text }) => (
        <article key={title} className="landing-card lp-card">
          <Tile Icon={Icon} tile={tile} />
          <h3>{title}</h3>
          <p>{text}</p>
        </article>
      ))}
    </div>
  );
}

/** Raqamli qadamlar (landing'dagi "Qanday ishlaydi" uslubida). */
export function Steps({ items }) {
  return (
    <ol className={`landing-steps lp-steps--${items.length}`}>
      {items.map((s, i) => (
        <li
          key={s.title}
          className={`landing-card landing-step ${s.art ? "has-art" : ""}`.trim()}
        >
          <span className="landing-step-num" aria-hidden="true">
            {i + 1}
          </span>
          {s.art && (
            <img
              className="lp-step-art"
              src={s.art}
              alt=""
              aria-hidden="true"
              loading="lazy"
              decoding="async"
            />
          )}
          <h3>{s.title}</h3>
          <p>{s.text}</p>
        </li>
      ))}
    </ol>
  );
}

/** Ko'p so'raladigan savollar — JS'siz ochiluvchi <details> ro'yxati. */
export function Faq({ items }) {
  return (
    <div className="lp-faq">
      {items.map(({ q, a }) => (
        <details key={q} className="lp-faq-item">
          <summary>
            {q}
            <TbChevronDown className="lp-faq-chevron" aria-hidden="true" />
          </summary>
          <p>{a}</p>
        </details>
      ))}
    </div>
  );
}

/** Qisqa faktlar qatori (raqam/sarlavha + izoh). */
export function FactStrip({ items }) {
  return (
    <dl className="lp-facts">
      {items.map(({ value, label }) => (
        <div key={label} className="lp-fact">
          <dt>{value}</dt>
          <dd>{label}</dd>
        </div>
      ))}
    </dl>
  );
}
