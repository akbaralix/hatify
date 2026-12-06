import { useEffect, useRef } from "react";
import ReactDOM from "react-dom";
import "./ModalOverlay.css";

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

// Ochiq modallar sonini kuzatish (Nested modallarda scroll buzilmasligi uchun)
let activeModalsCount = 0;
let preservedScrollY = 0;

const lockBodyScroll = () => {
  if (activeModalsCount === 0) {
    preservedScrollY = window.scrollY || window.pageYOffset || 0;

    // Scrollbar enini hisoblab olish (sahifa sakrab ketmasligi uchun)
    const scrollbarWidth =
      window.innerWidth - document.documentElement.clientWidth;

    document.documentElement.style.overflow = "hidden";
    document.body.style.overflow = "hidden";

    if (scrollbarWidth > 0) {
      document.body.style.paddingRight = `${scrollbarWidth}px`;
    }
  }
  activeModalsCount++;
};

const unlockBodyScroll = () => {
  activeModalsCount = Math.max(0, activeModalsCount - 1);

  if (activeModalsCount === 0) {
    // Barcha inline stillarni to'liq tozalash
    document.documentElement.style.removeProperty("overflow");
    document.body.style.removeProperty("overflow");
    document.body.style.removeProperty("position");
    document.body.style.removeProperty("top");
    document.body.style.removeProperty("width");
    document.body.style.removeProperty("padding-right");

    // Kafolatli fallback tozalash (ba'zi brauzerlarda removeProperty inline stillarni darhol tozalab ulgurmasligi mumkin)
    document.documentElement.style.overflow = "";
    document.body.style.overflow = "";
    document.body.style.position = "";
    document.body.style.top = "";
    document.body.style.width = "";
    document.body.style.paddingRight = "";

    // Oldingi scroll pozitsiyasini tiklash
    if (preservedScrollY !== undefined && preservedScrollY !== null) {
      window.scrollTo(0, preservedScrollY);
    }
  }
};

function ModalOverlay({
  isOpen = true,
  onClose,
  children,
  className = "",
  style = {},
  closeOnClickOutside = true,
  ...props
}) {
  const onCloseRef = useRef(onClose);
  const overlayRef = useRef(null);

  // onClose o'zgarganda refni yangilab boramiz (useEffectni keraksiz ishga tushirmaslik uchun)
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!isOpen) return;

    lockBodyScroll();

    // Fokusni modal ichiga olib kirish va yopilganda avvalgi elementga qaytarish (a11y)
    const previouslyFocused = document.activeElement;
    const overlay = overlayRef.current;
    // Konteynerning o'zi fokuslanadi: mobil qurilmada klaviatura avtomatik ochilib ketmaydi
    if (overlay && !overlay.contains(document.activeElement)) {
      overlay.focus({ preventScroll: true });
    }

    const handleKeyDown = (e) => {
      if (e.key === "Escape" && onCloseRef.current) {
        onCloseRef.current();
        return;
      }
      // Tab tugmasi bilan fokus modaldan tashqariga chiqib ketmasligi uchun
      if (e.key === "Tab" && overlay) {
        const focusables = Array.from(
          overlay.querySelectorAll(FOCUSABLE_SELECTOR),
        ).filter((el) => el.offsetParent !== null);
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      unlockBodyScroll();
      if (previouslyFocused && typeof previouslyFocused.focus === "function") {
        previouslyFocused.focus({ preventScroll: true });
      }
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const handleOverlayClick = (e) => {
    if (e.target === e.currentTarget && closeOnClickOutside && onCloseRef.current) {
      onCloseRef.current();
    }
  };

  return ReactDOM.createPortal(
    <div
      ref={overlayRef}
      className={`modal-overlay-container ${className}`.trim()}
      style={style}
      onClick={handleOverlayClick}
      role="dialog"
      aria-modal="true"
      tabIndex={-1}
      {...props}
    >
      {children}
    </div>,
    document.body,
  );
}

export default ModalOverlay;
