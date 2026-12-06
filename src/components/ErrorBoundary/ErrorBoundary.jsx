import { Component } from "react";
import "./ErrorBoundary.css";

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
    const isChunkError = /Loading chunk|dynamically imported module|Importing a module script/i.test(
      String(this.state.error?.message || ""),
    );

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
