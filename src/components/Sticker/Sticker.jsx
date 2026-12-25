import { STICKERS } from "./stickers.js";
import "./Sticker.css";

/** Bezak stikeri. Ma'no yonidagi matnda, shuning uchun ekran o'quvchiga ko'rinmaydi. */
export function Sticker({ name, className = "", eager = false }) {
  return (
    <img
      src={STICKERS[name]}
      alt=""
      className={`sticker ${className}`.trim()}
      loading={eager ? "eager" : "lazy"}
      decoding="async"
      draggable="false"
    />
  );
}

/**
 * Karta muqovasi: bir xil fon ustida stiker. `tone` — violet | sky | green | amber.
 * `children` — muqova ustidagi belgilar.
 */
export function StickerCover({ name, tone = "violet", eager, className = "", children }) {
  return (
    <div className={`sticker-cover sticker-cover--${tone} ${className}`.trim()}>
      <Sticker name={name} eager={eager} />
      {children}
    </div>
  );
}
