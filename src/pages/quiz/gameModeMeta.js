import { CircleCheck, Layers, Radio } from "lucide-react";

const DEFAULT_GAME_MODE_META = {
  className: "mode-live",
  Icon: Radio,
  label: "Hatify Live",
};

const GAME_MODE_META = {
  true_false: { className: "mode-tf", Icon: CircleCheck, label: "True / False" },
  mixed: { className: "mode-mixed", Icon: Layers, label: "Hatify Live · Aralash" },
  quiz: DEFAULT_GAME_MODE_META,
};

/** Viktorina formati (gameMode) bo'yicha kartochka uchun CSS klass, ikonka va yorliq. */
export function getGameModeMeta(gameMode) {
  return Object.hasOwn(GAME_MODE_META, gameMode)
    ? GAME_MODE_META[gameMode]
    : DEFAULT_GAME_MODE_META;
}
