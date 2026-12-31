import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { IoChevronBack, IoChevronForward, IoClose, IoCheckmark } from "react-icons/io5";
import { findCenteredChildIndex } from "../../utils/carousel.js";
import { AVATAR_CHOICES } from "../../utils/defaultAvatars.js";
import ModalOverlay from "../ModalOverlay/ModalOverlay.jsx";
import "./AvatarPicker.css";

const ITEM_SELECTOR = ".profile-img-btn";
const DRAG_THRESHOLD_PX = 6;
const WHEEL_STEP_DELAY_MS = 220;

/**
 * Profil rasmini tanlash karuseli: ro'yxatdan o'tish va profilni tahrirlash uchun bitta.
 * - Barmoq bilan surish (mobil), sichqoncha bilan sudrash, g'ildirak va strelka tugmalari,
 *   klaviaturadagi ← → tugmalari.
 * - Markazdagi rasm "faol": "Tanlash" uni saqlaydi. Chetdagi rasm bosilsa avval markazga keladi.
 */
function AvatarCarousel({ images, value, onSelect, onClose }) {
  const containerRef = useRef(null);
  const dragRef = useRef(null);
  const suppressClickRef = useRef(false);
  const lastWheelRef = useRef(0);
  const initialIndex = Math.max(0, images.indexOf(value));
  const [activeIndex, setActiveIndex] = useState(initialIndex);
  const [isDragging, setIsDragging] = useState(false);

  const scrollToIndex = useCallback((index, behavior = "smooth") => {
    const container = containerRef.current;
    if (!container) return;
    const items = container.querySelectorAll(ITEM_SELECTOR);
    const clamped = Math.min(Math.max(index, 0), items.length - 1);
    const item = items[clamped];
    if (!item) return;
    container.scrollTo({
      left: item.offsetLeft + item.offsetWidth / 2 - container.clientWidth / 2,
      behavior,
    });
    setActiveIndex(clamped);
  }, []);

  // Ochilganda hozir tanlangan rasm markazda tursin
  useLayoutEffect(() => {
    scrollToIndex(initialIndex, "instant");
    // faqat birinchi ochilishda
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleScroll = () => {
    if (!containerRef.current || dragRef.current) return;
    setActiveIndex(findCenteredChildIndex(containerRef.current, ITEM_SELECTOR));
  };

  // Sichqoncha g'ildiragi: vertikal aylantirish bitta rasmga suradi.
  // passive: false — sahifa o'rniga karusel aylanishi uchun.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;
    const onWheel = (e) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return; // trackpad gorizontal — o'zi suriladi
      e.preventDefault();
      const now = Date.now();
      if (now - lastWheelRef.current < WHEEL_STEP_DELAY_MS) return;
      lastWheelRef.current = now;
      const current = findCenteredChildIndex(container, ITEM_SELECTOR);
      scrollToIndex(current + (e.deltaY > 0 ? 1 : -1));
    };
    container.addEventListener("wheel", onWheel, { passive: false });
    return () => container.removeEventListener("wheel", onWheel);
  }, [scrollToIndex]);

  // Sichqoncha bilan sudrash (barmoq uchun brauzerning o'z surishi ishlaydi)
  const onPointerDown = (e) => {
    if (e.pointerType !== "mouse" || e.button !== 0) return;
    dragRef.current = {
      startX: e.clientX,
      startScroll: containerRef.current.scrollLeft,
      moved: false,
    };
  };

  const onPointerMove = (e) => {
    const drag = dragRef.current;
    if (!drag) return;
    const dx = e.clientX - drag.startX;
    if (!drag.moved && Math.abs(dx) < DRAG_THRESHOLD_PX) return;
    if (!drag.moved) {
      drag.moved = true;
      setIsDragging(true);
      containerRef.current.setPointerCapture?.(e.pointerId);
    }
    containerRef.current.scrollLeft = drag.startScroll - dx;
  };

  const endDrag = () => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (!drag?.moved) return;
    // Sudrash tugagach brauzer yuboradigan "click" rasmni tanlab yubormasin.
    // Belgi shu zahoti (keyingi tick'da) o'chadi — click bo'sh joyga tushsa ham
    // keyingi haqiqiy bosish yutilib ketmaydi.
    suppressClickRef.current = true;
    setTimeout(() => {
      suppressClickRef.current = false;
    }, 0);
    setIsDragging(false);
    scrollToIndex(findCenteredChildIndex(containerRef.current, ITEM_SELECTOR));
  };

  const onItemClick = (index) => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    if (index === activeIndex) onSelect(images[index]);
    else scrollToIndex(index);
  };

  const onKeyDown = (e) => {
    if (e.key === "ArrowRight") {
      e.preventDefault();
      scrollToIndex(activeIndex + 1);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      scrollToIndex(activeIndex - 1);
    } else if (e.key === "Enter") {
      e.preventDefault();
      onSelect(images[activeIndex]);
    }
  };

  const isFirst = activeIndex <= 0;
  const isLast = activeIndex >= images.length - 1;

  return (
    <div
      className="profile-carousel-container"
      role="dialog"
      aria-modal="true"
      aria-labelledby="avatar-picker-title"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="profile-carousel-header">
        <div>
          <h3 id="avatar-picker-title">Profil rasmini tanlang</h3>
          <p>Suring yoki strelkalar bilan almashtiring</p>
        </div>
        <button
          type="button"
          className="profile-carousel-close"
          onClick={onClose}
          aria-label="Yopish"
        >
          <IoClose />
        </button>
      </div>

      <div className="profile-carousel-wrapper">
        <button
          type="button"
          className="profile-carousel-arrow prev"
          onClick={() => scrollToIndex(activeIndex - 1)}
          disabled={isFirst}
          aria-label="Oldingi rasm"
        >
          <IoChevronBack />
        </button>

        <div
          className={`profile-all-img${isDragging ? " dragging" : ""}`}
          ref={containerRef}
          onScroll={handleScroll}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onKeyDown={onKeyDown}
          tabIndex={0}
          role="listbox"
          aria-label="Profil rasmlari"
          aria-activedescendant={`avatar-option-${activeIndex}`}
        >
          {images.map((image, index) => {
            const isActive = index === activeIndex;
            const isCurrent = image === value;
            return (
              <button
                key={image}
                id={`avatar-option-${index}`}
                type="button"
                role="option"
                aria-selected={isActive}
                tabIndex={-1}
                className={`profile-img-btn${isActive ? " active-profile" : ""}`}
                onClick={() => onItemClick(index)}
              >
                <img src={image} alt={`Profil rasmi ${index + 1}`} draggable={false} />
                {isCurrent && (
                  <span className="profile-img-current" aria-label="Hozirgi rasm">
                    <IoCheckmark />
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          className="profile-carousel-arrow next"
          onClick={() => scrollToIndex(activeIndex + 1)}
          disabled={isLast}
          aria-label="Keyingi rasm"
        >
          <IoChevronForward />
        </button>
      </div>

      <div className="profile-carousel-dots" aria-hidden="true">
        {images.map((image, index) => (
          <span key={image} className={index === activeIndex ? "active" : ""} />
        ))}
      </div>

      <div className="profile-carousel-actions">
        <button type="button" className="profile-carousel-cancel" onClick={onClose}>
          Bekor qilish
        </button>
        <button
          type="button"
          className="profile-carousel-select"
          onClick={() => onSelect(images[activeIndex])}
        >
          Tanlash
        </button>
      </div>
    </div>
  );
}

export default function AvatarPicker({ isOpen, value, onSelect, onClose }) {
  return (
    <ModalOverlay isOpen={isOpen} onClose={onClose} className="avatar-picker-overlay">
      <AvatarCarousel images={AVATAR_CHOICES} value={value} onSelect={onSelect} onClose={onClose} />
    </ModalOverlay>
  );
}
