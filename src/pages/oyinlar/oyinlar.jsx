import { Link } from "react-router-dom";
import { TbArrowRight } from "react-icons/tb";
import PageHeader from "../../components/PageHeader/PageHeader.jsx";
import { StickerCover } from "../../components/Sticker/Sticker.jsx";
import "./oyinlar.css";

// `sticker` va `cover` — muqova (stickers.js)
const GAMES = [
  {
    id: "ai_tutor",
    title: "Hatify AI Tutor",
    href: "/oyinlar/ai-tutor",
    sticker: "aiTeacher",
    cover: "violet",
    badge: "Yangi",
    description: "PDF yoki PPT yuklang: AI ustoz mavzuni ovozda tushuntiradi va baho qo‘yadi.",
    ctaLabel: "Darsni boshlash",
  },
  {
    id: "quiz",
    title: "Hatify Quiz",
    href: "/quiz/builder",
    sticker: "activeClass",
    cover: "amber",
    description: "O‘quvchilar telefonidan javob beradi, natija shu zahoti ekranda chiqadi.",
    ctaLabel: "Viktorina yaratish",
  },
  {
    id: "true_false",
    title: "To‘g‘ri / Noto‘g‘ri",
    href: "/quiz/builder?mode=true_false",
    sticker: "trueFalse",
    cover: "green",
    description: "Ikki variantli tezkor savollar: dars boshida takrorlash uchun qulay.",
    ctaLabel: "Savollar tuzish",
  },
  {
    id: "baraban",
    title: "Aylanuvchi Baraban",
    href: "/oyinlar/baraban/create",
    sticker: "wheel",
    cover: "sky",
    description: "Navbatdagi o‘quvchini tasodifiy tanlang va unga savol bering.",
    ctaLabel: "Baraban yaratish",
  },
];

/** Butun karta — bitta havola. */
function GameCard({ game }) {
  return (
    <li>
      <Link to={game.href} className="game-card">
        <StickerCover name={game.sticker} tone={game.cover} className="game-card__cover" eager>
          {game.badge && <span className="game-card__badge">{game.badge}</span>}
        </StickerCover>
        <div className="game-card__body">
          <h2 className="game-card__title">{game.title}</h2>
          <p className="game-card__desc">{game.description}</p>
          <span className="game-card__cta">
            <span>{game.ctaLabel}</span>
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
      <div className="games-layout">
        <ul className="games-grid" role="list">
          {GAMES.map((game) => (
            <GameCard key={game.id} game={game} />
          ))}
        </ul>
      </div>
    </div>
  );
}

export default Oyinlar;
