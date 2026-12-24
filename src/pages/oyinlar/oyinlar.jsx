import { useNavigate } from "react-router-dom";
import {
  TbArrowRight,
  TbBolt,
  TbBomb,
  TbGhost2,
  TbLock,
  TbSparkles,
  TbSquareCheck,
  TbWheel,
} from "react-icons/tb";
import { toast } from "../../components/Toast/toast.js";
import AiTutorCardArt from "./aiTutor/AiTutorCardArt.jsx";
import quiz from "../../assets/images/game/quiz.jpg";
import bomba from "../../assets/images/game/bomba.webp";
import baraban from "../../assets/images/game/baraban.jpg";
import arvoh from "../../assets/images/game/arvoh.jpg";
import trueFalseImg from "../../assets/images/quiz/true_false_uz_1795882501921.jpg";

import "./oyinlar.css";

// `accent` — kartaning asosiy rangi (rasm palitrasiga mos).
// Ixtiyoriy: `Art` — rasm o'rniga jonli muqova, `badge` — burchakdagi belgi, `ctaLabel` — tugma matni.
const GAMES = [
  {
    id: "ai_tutor",
    title: "Hatify AI Tutor",
    href: "/oyinlar/ai-tutor",
    Art: AiTutorCardArt,
    description:
      "Dars materialini yuklang va sinfda yoqing: AI ustoz mavzuni ovozda tushuntiradi, talabalar bilan savol-javob qilib, baho qo‘yadi.",
    Icon: TbSparkles,
    category: "AI ustoz",
    tags: ["Sinf uchun", "PDF va PPT", "Savol-javob"],
    accent: "#6161ff",
    badge: "Yangi",
    ctaLabel: "Darsni boshlash",
    isReady: true,
  },
  {
    id: "bomba",
    title: "Bomba",
    href: "/oyinlar/bomba",
    image: bomba,
    description:
      "Bomba kimda bo‘lsa, savol o‘shanga. To‘g‘ri javob bergan uni boshqaga uchiradi, oxirgi qolgan o‘yinchi yutadi.",
    Icon: TbBomb,
    category: "Jonli 3D o‘yin",
    tags: ["PIN bilan", "60 o‘yinchigacha", "Butun sinf"],
    accent: "#e5304a",
    badge: "Yangi",
    ctaLabel: "O‘yinni ochish",
    isReady: true,
  },
  {
    id: "quiz",
    title: "Hatify Quiz",
    href: "/quiz/builder",
    image: quiz,
    description:
      "O‘quvchilar uchun savol-javob o‘yinlarini yarating va bilimlarini jonli bellashuvda sinovdan o‘tkazing.",
    Icon: TbBolt,
    category: "Test va baholash",
    tags: ["Jonli o'yin", "AI yordamida", "Reyting"],
    accent: "#f59e0b",
    isReady: true,
  },
  {
    id: "true_false",
    title: "To‘g‘ri / Noto‘g‘ri",
    href: "/quiz/builder?mode=true_false",
    image: trueFalseImg,
    description:
      "Tezkor To‘g‘ri yoki Noto‘g‘ri viktorinalarini yarating va jonli o‘ynang.",
    Icon: TbSquareCheck,
    category: "Tezkor bellashuv",
    tags: ["Tezkor", "AI yordamida"],
    accent: "#16a34a",
    isReady: true,
  },
  {
    id: "baraban",
    title: "Aylanuvchi Baraban",
    href: "/oyinlar/baraban/create",
    image: baraban,
    description:
      "Qatnashchilarni barabanda tasodifiy tanlang va ularga test savollarini bering.",
    Icon: TbWheel,
    category: "Interaktiv bellashuv",
    tags: ["Sinf uchun", "Tasodifiy tanlov"],
    accent: "#e11d48",
    isReady: true,
  },
  {
    id: "arvoh",
    title: "Arvoh",
    href: null,
    image: arvoh,
    description:
      "Tushunchalar va ularning ta’riflarini bir-biriga moslashtiruvchi o‘yin.",
    Icon: TbGhost2,
    category: "Interaktiv",
    tags: ["Moslashtirish"],
    accent: "#8b5cf6",
    isReady: false,
  },
];

function GameCard({ game, index, onOpen }) {
  const { Icon, Art } = game;
  const ctaLabel = game.ctaLabel || "Yaratishni boshlash";
  const classes = ["game-card", !game.isReady && "game-card--soon"]
    .filter(Boolean)
    .join(" ");

  return (
    <li
      className={classes}
      style={{ "--accent": game.accent, "--delay": `${index * 70}ms` }}
    >
      <div className="game-card__media">
        {Art ? (
          <Art />
        ) : (
          <img
            src={game.image}
            alt=""
            loading={index < 4 ? "eager" : "lazy"}
            decoding="async"
          />
        )}
        <span className="game-card__category">{game.category}</span>
        {game.isReady && game.badge && (
          <span className="game-card__new-badge">
            <TbSparkles aria-hidden="true" />
            {game.badge}
          </span>
        )}
        {!game.isReady && (
          <span className="game-card__soon-badge">
            <TbLock aria-hidden="true" />
            Tez kunda
          </span>
        )}
      </div>

      <div className="game-card__body">
        <div className="game-card__heading">
          <span className="game-card__icon" aria-hidden="true">
            <Icon />
          </span>
          <h2 className="game-card__title">{game.title}</h2>
        </div>

        <p className="game-card__desc">{game.description}</p>

        <ul className="game-card__tags" aria-label="Xususiyatlar">
          {game.tags.map((tag) => (
            <li key={tag} className="game-card__tag">
              {tag}
            </li>
          ))}
        </ul>

        {/* Tugma butun kartani qoplaydi (::after) — karta istalgan joyidan bosiladi */}
        <button
          type="button"
          className="game-card__cta"
          onClick={() => onOpen(game)}
          aria-disabled={!game.isReady}
          aria-label={
            game.isReady
              ? `${game.title}: ${ctaLabel.toLowerCase()}`
              : `${game.title}: tez kunda`
          }
        >
          <span>{game.isReady ? ctaLabel : "Tez kunda"}</span>
          {game.isReady ? (
            <TbArrowRight className="game-card__cta-arrow" aria-hidden="true" />
          ) : (
            <TbLock aria-hidden="true" />
          )}
        </button>
      </div>
    </li>
  );
}

function Oyinlar() {
  const navigate = useNavigate();

  const handleOpen = (game) => {
    if (game.isReady && game.href) {
      navigate(game.href);
    } else {
      toast.info("Ushbu o'yin tez kunda ishga tushiriladi! 🚀");
    }
  };

  return (
    <div className="games-hub">
      <section aria-labelledby="games-list-title">
        <h2 id="games-list-title" className="games-section-title">
          Barcha o‘yinlar
        </h2>
        <ul className="games-grid" role="list">
          {GAMES.map((game, index) => (
            <GameCard
              key={game.id}
              game={game}
              index={index}
              onOpen={handleOpen}
            />
          ))}
        </ul>
      </section>
    </div>
  );
}

export default Oyinlar;
