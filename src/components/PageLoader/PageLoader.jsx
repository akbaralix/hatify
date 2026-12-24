import "./PageLoader.css";

/**
 * Lazy yuklanayotgan sahifalar uchun skelet. Har bir sahifa turi o'z joylashuviga
 * o'xshash skeletni oladi — yuklanish tugaganda sahifa "sakramaydi" va foydalanuvchi
 * qaysi sahifa ochilayotganini darrov tushunadi.
 */

/** Manzil bo'yicha skelet turini aniqlaydi (router va boshqa joylar uchun umumiy). */
export function getLoaderVariant(pathname = "", token = null) {
  if (pathname.startsWith("/login")) return "login";
  if (pathname.startsWith("/live") || pathname.startsWith("/quiz/host") || pathname.startsWith("/bomba/")) return "live";
  if (pathname.startsWith("/quiz/builder")) return "builder";
  if (pathname.startsWith("/oyinlar/baraban/create")) return "wheelCreate";
  if (pathname.startsWith("/oyinlar/baraban/play")) return "wheel";
  if (pathname.startsWith("/oyinlar/ai-tutor")) return "aiTutor";
  if (pathname.startsWith("/slayd")) return "slides";
  if (pathname.startsWith("/oyinlar")) return "games";
  if (pathname.startsWith("/reytinglar")) return "ranking";
  if (pathname.startsWith("/ommaviy")) return "catalog";
  if (pathname === "/") return token ? "home" : "landing";
  if (["/imkoniyatlar", "/oqituvchilar", "/oquvchilar", "/nega-hatify"].includes(pathname)) {
    return "landing";
  }
  // /profil, /profil/:username, /:username
  return "profile";
}

const LABELS = {
  live: "O'yinga ulanmoqda...",
  login: "Kirish sahifasi yuklanmoqda...",
  builder: "Muharrir ochilmoqda...",
  slides: "Slaydlar yuklanmoqda...",
  wheel: "Baraban tayyorlanmoqda...",
  wheelCreate: "Baraban muharriri ochilmoqda...",
  aiTutor: "AI ustoz tayyorlanmoqda...",
};

const S = ({ className = "", style }) => (
  <div className={`skeleton ${className}`} style={style} />
);

const repeat = (n, render) => Array.from({ length: n }, (_, i) => render(i));

function PageHead({ withSearch = false }) {
  return (
    <div className="pl-head">
      <div className="pl-head__titles">
        <S className="skeleton--title" />
        <S className="skeleton--line pl-w-40" />
      </div>
      {withSearch && <S className="pl-search" />}
    </div>
  );
}

function WheelHeader() {
  return (
    <div className="pl-row">
      <S className="pl-icon pl-icon--lg" />
      <div className="pl-stack pl-grow">
        <S className="skeleton--line pl-w-30" />
        <S className="skeleton--line pl-w-20" />
      </div>
      <S className="pl-btn" />
    </div>
  );
}

const VARIANTS = {
  home: () => (
    <div className="pl-page pl-page--wide">
      <div className="pl-topbar">
        <S className="pl-logo" />
        <div className="pl-row">
          <S className="skeleton--circle pl-icon" />
          <S className="pl-pill" />
        </div>
      </div>
      <div className="pl-panel">
        <S className="skeleton--line pl-w-30" />
        <div className="pl-grid pl-grid--3">
          {repeat(3, (i) => (
            <div key={i} className="pl-card">
              <S className="pl-card__media" style={{ height: 130 }} />
              <S className="skeleton--line pl-w-70" />
              <S className="skeleton--line skeleton--short" />
            </div>
          ))}
        </div>
      </div>
      <S className="pl-banner" />
      <div className="pl-grid pl-grid--2">
        {repeat(2, (i) => (
          <div key={i} className="pl-navcard">
            <S className="pl-icon pl-icon--lg" />
            <div className="pl-stack">
              <S className="skeleton--line pl-w-50" />
              <S className="skeleton--line pl-w-80" />
            </div>
          </div>
        ))}
      </div>
    </div>
  ),

  games: () => (
    <div className="pl-page">
      <PageHead />
      <div className="pl-grid pl-grid--3">
        {repeat(4, (i) => (
          <div key={i} className="pl-card pl-card--game">
            <S className="pl-card__media pl-ratio-16x10" />
            <S className="skeleton--line pl-w-60" />
            <S className="skeleton--line" />
            <S className="skeleton--line skeleton--short" />
            <S className="pl-btn" />
          </div>
        ))}
      </div>
    </div>
  ),

  aiTutor: () => (
    <div className="pl-page">
      <div className="pl-stack pl-gap-4">
        <S style={{ height: 220, borderRadius: 28 }} />
        <S style={{ height: 280, borderRadius: 24 }} />
        {repeat(2, (i) => (
          <S key={i} style={{ height: 84, borderRadius: 24 }} />
        ))}
      </div>
    </div>
  ),

  ranking: () => (
    <div className="pl-page">
      <PageHead withSearch />
      <div className="pl-podium">
        {[
          ["pl-podium__col--2", 124],
          ["pl-podium__col--1", 160],
          ["pl-podium__col--3", 96],
        ].map(([cls, h]) => (
          <div key={cls} className={`pl-podium__col ${cls}`}>
            <S className="skeleton--circle pl-podium__avatar" />
            <S className="skeleton--line pl-w-60" />
            <S className="pl-podium__base" style={{ height: h }} />
          </div>
        ))}
      </div>
      <div className="pl-list">
        {repeat(8, (i) => (
          <div key={i} className="pl-list__row">
            <S className="pl-rank" />
            <S className="skeleton--circle pl-avatar" />
            <div className="pl-stack pl-grow">
              <S className="skeleton--line pl-w-40" />
              <S className="skeleton--line pl-w-25" />
            </div>
            <S className="pl-pill" />
          </div>
        ))}
      </div>
    </div>
  ),

  catalog: () => (
    <div className="pl-page">
      <div className="pl-panel">
        <div className="pl-row">
          <S className="pl-icon pl-icon--lg" />
          <div className="pl-stack pl-grow">
            <S className="skeleton--line pl-w-40" />
            <S className="skeleton--line pl-w-60" />
          </div>
          <S className="pl-btn pl-hide-sm" />
        </div>
        <div className="pl-row pl-wrap">
          <S className="pl-input pl-grow" />
          <S className="pl-segment" />
        </div>
      </div>
      <div className="pl-row">
        <S className="pl-icon" />
        <S className="skeleton--line pl-w-25" />
      </div>
      <div className="pl-grid">
        {repeat(6, (i) => (
          <S key={i} className="pl-quizcard" />
        ))}
      </div>
    </div>
  ),

  profile: () => (
    <div className="pl-page pl-page--narrow">
      <div className="pl-profile">
        <S className="skeleton--circle pl-avatar pl-avatar--xl" />
        <div className="pl-stack pl-grow">
          <S className="skeleton--title" />
          <S className="skeleton--line pl-w-30" />
          <div className="pl-row">
            <S className="pl-pill" />
            <S className="pl-pill" />
          </div>
        </div>
      </div>
      <div className="pl-grid pl-grid--stats">
        {repeat(3, (i) => (
          <div key={i} className="pl-stat">
            <S className="pl-icon" />
            <S className="skeleton--line pl-w-60" />
            <S className="skeleton--line pl-w-40" />
          </div>
        ))}
      </div>
      <S className="pl-tabbar" />
      <div className="pl-grid">
        {repeat(4, (i) => (
          <S key={i} className="pl-quizcard" />
        ))}
      </div>
    </div>
  ),

  slides: () => (
    <div className="pl-page pl-page--slides">
      <div className="pl-stack pl-centered">
        <S className="skeleton--line pl-kicker" />
        <S className="skeleton--title" />
        <S className="skeleton--line pl-w-50" />
      </div>
      <div className="pl-panel pl-composer">
        <div className="pl-row pl-wrap">
          <S className="pl-pill" />
          <S className="pl-pill" />
          <S className="pl-pill" />
        </div>
        <S className="pl-input pl-input--full pl-input--tall" />
        <div className="pl-row pl-wrap">
          {repeat(4, (i) => (
            <S key={i} className="pl-chip" />
          ))}
        </div>
        <S className="pl-btn pl-btn--full" />
      </div>
      <div className="pl-head">
        <S className="skeleton--line pl-w-25" />
        <S className="pl-search" />
      </div>
      <div className="pl-grid">
        {repeat(4, (i) => (
          <div key={i} className="pl-card">
            <S className="pl-card__media pl-ratio-16x9" />
            <S className="skeleton--line pl-w-70" />
          </div>
        ))}
      </div>
    </div>
  ),

  builder: () => (
    <div className="pl-editor">
      <div className="pl-editor__bar">
        <div className="pl-row">
          <S className="pl-icon" />
          <S className="pl-input" />
        </div>
        <div className="pl-row">
          <S className="pl-pill" />
          <S className="pl-btn pl-btn--sm" />
        </div>
      </div>
      <div className="pl-editor__body">
        <aside className="pl-editor__side">
          {repeat(5, (i) => (
            <S key={i} className="pl-thumb" />
          ))}
        </aside>
        <main className="pl-editor__main">
          <S className="pl-canvas" />
          <div className="pl-grid pl-grid--2">
            {repeat(4, (i) => (
              <S key={i} className="pl-option" />
            ))}
          </div>
        </main>
      </div>
    </div>
  ),

  wheel: () => (
    <div className="pl-page pl-page--wide">
      <WheelHeader />
      <div className="pl-arena">
        <div className="pl-wheelbox">
          <S className="skeleton--circle pl-wheel" />
          <S className="pl-btn pl-btn--wide" />
        </div>
        <div className="pl-stack pl-gap-4">
          {[6, 4].map((rows, i) => (
            <div key={i} className="pl-panel">
              <S className="skeleton--line pl-w-40" />
              {repeat(rows, (j) => (
                <S key={j} className="skeleton--line" />
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  ),

  wheelCreate: () => (
    <div className="pl-page pl-page--wide">
      <WheelHeader />
      <div className="pl-wheel-create">
        <div className="pl-panel pl-centered">
          <S className="skeleton--circle pl-wheel pl-wheel--sm" />
          <S className="pl-btn pl-btn--full" />
        </div>
        <div className="pl-stack pl-gap-4">
          {[2, 3, 2].map((rows, i) => (
            <div key={i} className="pl-panel">
              <S className="skeleton--line pl-w-30" />
              {repeat(rows, (j) => (
                <S key={j} className="pl-input pl-input--full" />
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  ),

  live: () => (
    <div className="pl-live">
      <div className="pl-live__logo" aria-hidden="true">
        <span />
        <span />
        <span />
        <span />
      </div>
      <p className="pl-live__text">O'yinga ulanmoqda...</p>
    </div>
  ),

  login: () => (
    <div className="pl-center">
      <div className="pl-auth">
        <S className="pl-logo pl-mx-auto" />
        <S className="skeleton--title pl-mx-auto" />
        <S className="skeleton--line pl-w-70 pl-mx-auto" />
        <S className="pl-btn pl-btn--full" />
        <S className="pl-btn pl-btn--full" />
      </div>
    </div>
  ),

  landing: () => (
    <div className="pl-page pl-page--wide">
      <div className="pl-topbar">
        <S className="pl-logo" />
        <div className="pl-row pl-hide-sm">
          {repeat(4, (i) => (
            <S key={i} className="skeleton--line pl-navlink" />
          ))}
        </div>
        <S className="pl-btn pl-btn--sm" />
      </div>
      <div className="pl-hero">
        <div className="pl-stack pl-gap-4">
          <S className="pl-pill" />
          <S className="pl-hero__title" />
          <S className="pl-hero__title pl-w-70" />
          <S className="skeleton--line pl-w-80" />
          <S className="skeleton--line pl-w-60" />
          <div className="pl-row">
            <S className="pl-btn" />
            <S className="pl-btn" />
          </div>
        </div>
        <S className="pl-hero__preview pl-hide-sm" />
      </div>
      <div className="pl-grid pl-grid--3">
        {repeat(3, (i) => (
          <S key={i} className="pl-tile" />
        ))}
      </div>
    </div>
  ),
};

function PageLoader({ variant = "catalog" }) {
  const render = VARIANTS[variant] || VARIANTS.catalog;
  return (
    <div
      className={`page-loader page-loader--${variant}`}
      role="status"
      aria-live="polite"
      aria-busy="true"
    >
      <span className="sr-only">{LABELS[variant] || "Sahifa yuklanmoqda..."}</span>
      <div className="page-loader__inner" aria-hidden="true">
        {render()}
      </div>
    </div>
  );
}

export default PageLoader;
