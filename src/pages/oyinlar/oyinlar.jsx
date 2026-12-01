import { useNavigate } from "react-router-dom";
import { IoArrowBack } from "react-icons/io5";
import { toast } from "react-toastify";
import quiz from "../../assets/game/quiz.jpg";
import octagon from "../../assets/game/octagon.jpg";
import baraban from "../../assets/game/baraban.jpg";
import arvoh from "../../assets/game/arvoh.jpg";
import trueFalseImg from "../../assets/images/true_false_uz_1795882501921.jpg";

import "./oyinlar.css";
const gamesList = [
  {
    id: "quiz",
    title: "Hatify Quiz",
    href: "/quiz/builder",
    bgimg: quiz,
    description:
      "O‘quvchilar uchun savol-javob o‘yinlarini yarating va bilimlarini sinovdan o‘tkazing.",
    icon: "💡",
    category: "Test va Baholash",
    isReady: true,
  },
  {
    id: "true_false",
    title: "To‘g‘ri / Noto‘g‘ri",
    href: "/quiz/builder?mode=true_false",
    bgimg: trueFalseImg,
    description:
      "Kahoot uslubidagi tezkor To‘g‘ri yoki Noto‘g‘ri viktorinalarini yarating va jonli o‘ynang.",
    icon: "✓✕",
    category: "Tezkor Bellashuv",
    isReady: true,
  },
  {
    id: "oktagon",
    title: "Oktagon (1v1 Duel)",
    href: "/oktagon",
    bgimg: octagon,
    description:
      "Jonli 1v1 aql jangi! Matematika, Tarix va Ingliz tilida raqib bilan 10 ta savol bo‘yicha bellashing, XP to‘plang.",
    icon: "⚔️",
    category: "Jonli Duel",
    isReady: true,
  },
  {
    id: "baraban",
    title: "Aylanuvchi Baraban",
    href: "/oyinlar/baraban/create",
    bgimg: baraban,
    description:
      "Qatnashchilarni aylana barabanda tasodifiy tanlash va ularga test savollarini berish o'yini.",
    icon: "🎡",
    category: "Interaktiv Bellashuv",
    isReady: true,
  },
  {
    id: "arvoh",
    title: "Arvoh",
    bgimg: arvoh,
    href: null,
    description:
      "Tushunchalar va ularning ta’riflarini bir-biriga mos kelishini ta’minlang.",
    icon: "🔗",
    category: "Interaktiv",
    isReady: false,
  },
];

function Oyinlar() {
  const navigate = useNavigate();

  const handleGameClick = (game) => {
    if (game.isReady && game.href) {
      navigate(game.href);
    } else {
      toast.info("Ushbu o'yin tez kunda ishga tushiriladi! 🚀");
    }
  };

  return (
    <div className="hatify-hub-container">
      <header className="hatify-hub-header">
        <div className="hatify-hub-top-bar">
          <button
            type="button"
            className="hatify-hub-back-btn"
            onClick={() => navigate(-1)}
            title="Yaratish sahifasiga qaytish"
          >
            <IoArrowBack />
          </button>
          <div>
            <h1 className="hatify-hub-title">O‘yin yaratish markazi</h1>
          </div>
        </div>
      </header>

      <div className="hatify-games-grid">
        {gamesList.map((game) => (
          <div className="hatify-game-card" key={game.id}>
            <div className="game-imge">
              <img src={game.bgimg} alt={game.title} referrerPolicy="no-referrer" />
            </div>
            <div className="hatify-game-top">
              <span className="hatify-game-category">{game.category}</span>
              <span className="hatify-game-icon">{game.icon}</span>
            </div>

            <div className="hatify-game-content">
              <h3 className="hatify-game-title">{game.title}</h3>
            </div>

            <button
              type="button"
              className={`hatify-game-btn ${!game.isReady ? "disabled" : ""}`}
              onClick={() => handleGameClick(game)}
            >
              {game.isReady ? "Yaratishni boshlash" : "Tez kunda"}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

export default Oyinlar;
