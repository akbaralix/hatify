import { useEffect, useRef } from "react";
import { setTelegramBackGuard } from "../telegram/telegramWebApp.js";

/**
 * active bo'lganda Telegram'dagi orqaga tugmasi (va Android tizim tugmasi)
 * bosilsa, avval tasdiqlash so'raladi. Oddiy brauzerda hech narsa qilmaydi.
 *
 * @param {boolean} active
 * @param {{ message: string, onConfirm?: () => void }} options
 */
export function useTelegramBackGuard(active, { message, onConfirm }) {
  // onConfirm har renderda yangi bo'lishi mumkin — eng so'nggisini chaqiramiz
  const onConfirmRef = useRef(onConfirm);
  useEffect(() => {
    onConfirmRef.current = onConfirm;
  });

  useEffect(() => {
    if (!active) return;
    return setTelegramBackGuard({
      message,
      // true — sahifa chiqishni o'zi bajardi; false — odatdagidek orqaga qaytiladi
      onConfirm: () => {
        if (!onConfirmRef.current) return false;
        onConfirmRef.current();
        return true;
      },
    });
  }, [active, message]);
}
