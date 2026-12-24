const KEY = "hatify_bomba_player";

/** Oxirgi o'yinchi: { pin, playerId, token, name, avatar }. Sahifa yangilansa joyiga qaytadi. */
export function readBombPlayer() {
  try {
    return JSON.parse(window.localStorage.getItem(KEY)) || {};
  } catch {
    return {};
  }
}

export function writeBombPlayer(patch) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ ...readBombPlayer(), ...patch }));
  } catch {
    // Xotira yopiq (maxfiy rejim) — o'yin baribir ishlaydi, faqat qayta tiklanmaydi
  }
}
