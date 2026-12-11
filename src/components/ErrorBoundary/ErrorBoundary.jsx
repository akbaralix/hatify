import { Component } from "react";
import "./ErrorBoundary.css";

const CHUNK_ERROR_RE = /Loading chunk|dynamically imported module|Importing a module script/i;
const CHUNK_RELOAD_KEY = "hatify_chunk_reload_at";
// Shu vaqt ichida ikkinchi marta avtomatik yangilanmaydi — cheksiz aylanib qolmaslik uchun
const CHUNK_RELOAD_GUARD_MS = 30 * 1000;

function isChunkLoadError(error) {
  return CHUNK_ERROR_RE.test(String(error?.message || ""));
}

/**
 * Yangi deploydan keyin eski sahifa o'chirilgan faylni so'rasa (yoki dev serverda Vite
 * paketlarni qayta tayyorlasa) — sahifa bir marta o'zi yangilanadi.
 * Yangilangan bo'lsa true qaytaradi.
 */
function reloadOnceForChunkError() {
  try {
    const last = Number(sessionStorage.getItem(CHUNK_RELOAD_KEY)) || 0;
    if (Date.now() - last < CHUNK_RELOAD_GUARD_MS) return false;
    sessionStorage.setItem(CHUNK_RELOAD_KEY, String(Date.now()));
  } catch {
    return false;
  }
  window.location.reload();
  return true;
}

/**
 * Render jarayonidagi kutilmagan xatolarni ushlab, butun ilova "oq ekran" bo'lib
 * qolishining oldini oladi. `resetKey` o'zgarganda (masalan, sahifa almashganda) qayta tiklanadi.
 */
class ErrorBoundary extends Component {
  state = { error: null, resetKey: this.props.resetKey };

  static getDerivedStateFromError(error) {
    return { error };
  }

  static getDerivedStateFromProps(props, state) {
    if (props.resetKey !== state.resetKey) {
      return { error: null, resetKey: props.resetKey };
    }
    return null;
  }

  componentDidCatch(error, info) {
    if (isChunkLoadError(error) && reloadOnceForChunkError()) return;
    console.error("UI xatosi:", error, info?.componentStack);
  }

  handleRetry = () => {
    this.setState({ error: null });
  };

  handleReload = () => {
    window.location.reload();
  };

  render() {
    if (!this.state.error) return this.props.children;

    // Lazy-chunk yangi deploydan keyin topilmasa — sahifani yangilash yordam beradi
    const isChunkError = isChunkLoadError(this.state.error);

    return (
      <div className="error-boundary" role="alert">
        <div className="error-boundary__card">
          <div className="error-boundary__icon" aria-hidden="true">
            !
          </div>
          <h2 className="error-boundary__title">Nimadir noto'g'ri ketdi</h2>
          <p className="error-boundary__text">
            {isChunkError
              ? "Ilovaning yangi versiyasi chiqdi. Davom etish uchun sahifani yangilang."
              : "Sahifani ko'rsatishda kutilmagan xatolik yuz berdi. Qayta urinib ko'ring."}
          </p>
          <div className="error-boundary__actions">
            {!isChunkError && (
              <button
                type="button"
                className="ui-btn ui-btn--ghost"
                onClick={this.handleRetry}
              >
                Qayta urinish
              </button>
            )}
            <button
              type="button"
              className="ui-btn ui-btn--primary"
              onClick={this.handleReload}
            >
              Sahifani yangilash
            </button>
          </div>
        </div>
      </div>
    );
  }
}

export default ErrorBoundary;
