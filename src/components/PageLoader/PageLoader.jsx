import "./PageLoader.css";

/**
 * Lazy yuklanayotgan sahifalar uchun skelet. Kontent joylashuviga o'xshash bo'lgani uchun
 * yuklanish tugaganda sahifa "sakramaydi" (layout shift kamayadi).
 */
function PageLoader({ fullScreen = false }) {
  return (
    <div
      className={`page-loader ${fullScreen ? "page-loader--full" : ""}`}
      role="status"
      aria-live="polite"
      aria-busy="true"
    >
      <span className="sr-only">Sahifa yuklanmoqda...</span>
      {fullScreen ? (
        <div className="page-loader__spinner" aria-hidden="true" />
      ) : (
        <div className="page-loader__content" aria-hidden="true">
          <div className="skeleton skeleton--title" />
          <div className="page-loader__grid">
            <div className="skeleton skeleton--card" />
            <div className="skeleton skeleton--card" />
            <div className="skeleton skeleton--card" />
          </div>
          <div className="skeleton skeleton--line" />
          <div className="skeleton skeleton--line skeleton--short" />
        </div>
      )}
    </div>
  );
}

export default PageLoader;
