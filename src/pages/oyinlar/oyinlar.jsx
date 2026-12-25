import { Link } from "react-router-dom";
import { TbArrowRight, TbBolt, TbSparkles, TbSquareCheck, TbWheel } from "react-icons/tb";
import PageHeader from "../../components/PageHeader/PageHeader.jsx";
import { StickerCover } from "../../components/Sticker/Sticker.jsx";
import "./oyinlar.css";

// `sticker` va `cover` — muqova (stickers.js), `tile` — ikonka rangi (ui-tile)
const GAMES = [
  {
    id: "ai_tutor",
    title: "Hatify AI Tutor",
    href: "/oyinlar/ai-tutor",
    sticker: "robot",
    cover: "violet",
    Icon: TbSparkles,
    tile: "violet",
    description:
      "Dars materialini yuklang va sinfda yoqing: AI ustoz mavzuni ovozda tushuntiradi, talabalar bilan savol-javob qilib, baho qo‘yadi.",
    tags: ["Sinf uchun", "PDF va PPT", "Savol-javob"],
    badge: "Yangi",
    ctaLabel: "Darsni boshlash",
  },
  {
    id: "quiz",
    title: "Hatify Quiz",
    href: "/quiz/builder",
    sticker: "activeClass",
    cover: "amber",
    Icon: TbBolt,
    tile: "orange",
    description: "Savol-javob o‘yinini tuzing: o‘quvchilar telefonidan javob beradi, natija shu zahoti ekranda chiqadi.",
    tags: ["Jonli o‘yin", "AI yordamida", "Reyting"],
    ctaLabel: "Viktorina yaratish",
  },
  {
    id: "true_false",
    title: "To‘g‘ri / Noto‘g‘ri",
    href: "/quiz/builder?mode=true_false",
    sticker: "correctAnswer",
    cover: "green",
    Icon: TbSquareCheck,
    tile: "green",
    description: "Ikki variantli tezkor viktorina: dars boshida takrorlash yoki mavzuni tekshirish uchun qulay.",
    tags: ["Tezkor", "AI yordamida"],
    ctaLabel: "Viktorina yaratish",
  },
  {
    id: "baraban",
    title: "Aylanuvchi Baraban",
    href: "/oyinlar/baraban/create",
    sticker: "wheel",
    cover: "sky",
    Icon: TbWheel,
    tile: "blue",
    description: "Barabanni aylantirib, navbatdagi o‘quvchini tasodifiy tanlang va unga savol bering.",
    tags: ["Sinf uchun", "Tasodifiy tanlov"],
    ctaLabel: "Baraban yaratish",
  },
];

/** Butun karta — bitta havola. */
function GameCard({ game }) {
  const { Icon } = game;
  return (
    <li>
      <Link to={game.href} className="game-card">
        <StickerCover name={game.sticker} tone={game.cover} className="game-card__cover" eager>
          {game.badge && <span className="game-card__badge">{game.badge}</span>}
        </StickerCover>
        <div className="game-card__body">
          <div className="game-card__heading">
            <span className={`ui-tile ui-tile--sm ui-tile--${game.tile}`} aria-hidden="true">
              <Icon />
            </span>
            <h2 className="game-card__title">{game.title}</h2>
          </div>
          <p className="game-card__desc">{game.description}</p>
          <ul className="game-card__tags" aria-label="Xususiyatlar">
            {game.tags.map((tag) => (
              <li key={tag}>{tag}</li>
            ))}
          </ul>
          <span className="ui-btn ui-btn--primary game-card__cta">
            {game.ctaLabel}
            <TbArrowRight aria-hidden="true" />
          </span>
        </div>
      </Link>
    </li>
  );
}

function Oyinlar() {
  return (
    <div className="ui-page">
      <PageHeader title="O‘yinlar" subtitle="Darsingizga mos o‘yinni tanlang" />
      <ul className="games-grid" role="list">
        {GAMES.map((game) => (
          <GameCard key={game.id} game={game} />
        ))}
      </ul>
    </div>
  );
}

export default Oyinlar;
