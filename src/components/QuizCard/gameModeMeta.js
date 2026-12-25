import { TbArrowsShuffle, TbCircleCheck, TbListCheck, TbWheel } from "react-icons/tb";

const QUIZ_META = { tone: "violet", Icon: TbListCheck, label: "Test" };

const GAME_MODE_META = {
  quiz: QUIZ_META,
  true_false: { tone: "green", Icon: TbCircleCheck, label: "To'g'ri / Noto'g'ri" },
  mixed: { tone: "blue", Icon: TbArrowsShuffle, label: "Aralash" },
  baraban: { tone: "orange", Icon: TbWheel, label: "Baraban" },
};

/** O'yin formati bo'yicha ikonka, uning rangi (ui-tile) va yorliq. */
export function getGameModeMeta(gameMode) {
  return Object.hasOwn(GAME_MODE_META, gameMode) ? GAME_MODE_META[gameMode] : QUIZ_META;
}
