import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { motion } from "framer-motion";
import { Check, ChevronLeft, ChevronRight, X } from "lucide-react";
import {
  ACCESSORY_SLOTS,
  DEFAULT_AVATAR,
  HERO_COUNT,
  HERO_ORDER,
  HERO_NAMES,
  avatarImageSrc,
  buildAvatarId,
  parseAvatar,
} from "./hatifyAvatar.js";
import "./AvatarStudio.css";

const SLOT_EMOJI = { head: "🧢", face: "🕶️", outfit: "👕" };
const TABS = [
  { key: "hero", title: "Qahramon", emoji: "🙂" },
  ...ACCESSORY_SLOTS.map((slot) => ({ key: slot.key, title: slot.title, emoji: SLOT_EMOJI[slot.key] })),
];

/**
 * Avatar studiyasi: katta jonli ko'rinish, ◀ ▶ bilan qahramon almashtirish va bo'limlar bo'yicha kiyintirish.
 * O'zgarishlar "Tayyor" bosilgandagina saqlanadi — oraliq tanlovlar serverga yuborilmaydi.
 */
export default function AvatarStudio({
  value,
  onSave,
  onClose,
  title = "Avatar studiyasi",
  saveLabel = "Tayyor",
}) {
  const [draft, setDraft] = useState(() => parseAvatar(value) || parseAvatar(DEFAULT_AVATAR));
  const [activeTab, setActiveTab] = useState("hero");
  const draftId = buildAvatarId(draft);

  // Strelkalar studiyadagi tartib bo'yicha yuradi (maskot birinchi)
  const shiftHero = (step) =>
    setDraft((prev) => {
      const pos = HERO_ORDER.indexOf(prev.hero);
      return { ...prev, hero: HERO_ORDER[(pos + step + HERO_COUNT) % HERO_COUNT] };
    });

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowLeft") shiftHero(-1);
      if (e.key === "ArrowRight") shiftHero(1);
    };
    document.addEventListener("keydown", onKeyDown);
    // Studiya ochiq paytida orqa sahifa aylanmasin
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [onClose]);

  const slot = ACCESSORY_SLOTS.find((s) => s.key === activeTab);
  const tiles = slot
    ? [
        { key: "none", label: "Yo'q", selected: !draft[slot.key], next: { ...draft, [slot.key]: null } },
        ...Object.entries(slot.items).map(([key, item]) => ({
          key,
          label: item.label,
          selected: draft[slot.key] === key,
          next: { ...draft, [slot.key]: key },
        })),
      ]
    : HERO_ORDER.map((hero) => ({
        key: String(hero),
        label: HERO_NAMES[hero - 1],
        selected: draft.hero === hero,
        next: { ...draft, hero },
        // Ro'yxatda qahramonlar kiyimsiz: kiyim faqat tanlangan qahramonda ko'rinadi
        preview: buildAvatarId({ hero }),
      }));

  // document.body ga chiqariladi: kech qo'shilishda studiya .player-join-card ichida edi va
  // uning stillari (img balandligi, backdrop-filter tufayli "fixed"ning karta ichida qolishi) buzardi
  return createPortal(
    <div className="avatar-studio-overlay" role="dialog" aria-modal="true" aria-label="Avatar studiyasi">
      <motion.div
        className="avatar-studio"
        initial={{ y: 40, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
      >
        <header className="studio-header">
          <button type="button" className="studio-icon-btn" onClick={onClose} aria-label="Bekor qilish">
            <X size={20} strokeWidth={2.4} />
          </button>
          <h2>{title}</h2>
          <span className="studio-header-spacer" aria-hidden="true" />
        </header>

        <div className="studio-stage">
          <button type="button" className="studio-arrow" onClick={() => shiftHero(-1)} aria-label="Oldingi qahramon">
            <ChevronLeft size={28} strokeWidth={2.6} />
          </button>
          <motion.img
            key={draftId}
            src={avatarImageSrc(draftId)}
            alt="Tanlangan avatar"
            className="studio-preview"
            initial={{ scale: 0.86, opacity: 0.4 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: "spring", stiffness: 380, damping: 22 }}
          />
          <button type="button" className="studio-arrow" onClick={() => shiftHero(1)} aria-label="Keyingi qahramon">
            <ChevronRight size={28} strokeWidth={2.6} />
          </button>
          <span className="studio-counter">
            <strong>{HERO_NAMES[draft.hero - 1]}</strong> · {HERO_ORDER.indexOf(draft.hero) + 1} / {HERO_COUNT}
          </span>
        </div>

        <div className="studio-panel">
          <div className="studio-tabs" role="tablist" aria-label="Bo'limlar">
            {TABS.map((tab) => (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={activeTab === tab.key}
                className={`studio-tab ${activeTab === tab.key ? "active" : ""}`}
                onClick={() => setActiveTab(tab.key)}
              >
                <span className="studio-tab-emoji" aria-hidden="true">
                  {tab.emoji}
                </span>
                <span className="studio-tab-title">{tab.title}</span>
              </button>
            ))}
          </div>

          <div className="studio-grid" role="tabpanel">
            {tiles.map((tile) => (
              <button
                key={tile.key}
                type="button"
                className={`studio-tile ${tile.selected ? "selected" : ""} ${tile.key === "none" ? "is-none" : ""}`}
                onClick={() => setDraft(tile.next)}
                title={tile.label}
                aria-label={tile.label}
                aria-pressed={tile.selected}
              >
                {tile.key === "none" ? (
                  <span className="studio-none-mark" aria-hidden="true">
                    <X size={26} strokeWidth={2.6} />
                  </span>
                ) : (
                  <img src={avatarImageSrc(tile.preview || buildAvatarId(tile.next))} alt="" loading="lazy" />
                )}
                <span className="studio-tile-label">{tile.label}</span>
                {tile.selected && (
                  <span className="studio-tile-check" aria-hidden="true">
                    <Check size={13} strokeWidth={3.4} />
                  </span>
                )}
              </button>
            ))}
          </div>

          <div className="studio-footer">
            <button type="button" className="studio-save-btn" onClick={() => onSave(draftId)}>
              <Check size={19} strokeWidth={2.8} /> {saveLabel}
            </button>
          </div>
        </div>
      </motion.div>
    </div>,
    document.body,
  );
}
