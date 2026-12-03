import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { toast } from "react-toastify";
import {
  BadgeCheck,
  BookOpen,
  CircleCheck,
  Eye,
  Globe,
  Layers,
  ListChecks,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  User,
  Users,
  X,
  Zap,
} from "lucide-react";
import { createGameSession, getPublicQuizGames } from "../../api/quizApi.js";
import { getAuthToken } from "../../utils/authSession.js";
import "./ommaviy.css";

const DEFAULT_CATEGORIES = [
  "Barchasi",
  "Matematika",
  "Tarix",
  "Ingliz tili",
  "IT",
  "Biologiya",
  "Mantiq",
  "Umumiy",
];

const MODE_OPTIONS = [
  { id: "all", label: "Barchasi" },
  { id: "quiz", label: "Test" },
  { id: "true_false", label: "To'g'ri / Noto'g'ri" },
  { id: "mixed", label: "Aralash" },
];

const SAFE_MEDIA_URL_RE = /^(https?:\/\/|\/(?!\/)|data:image\/)/i;

function formatSafeAvatar(pic) {
  if (typeof pic !== "string") return "";
  const trimmed = pic.trim();
  return SAFE_MEDIA_URL_RE.test(trimmed) ? trimmed : "";
}

function Ommaviy() {
  const navigate = useNavigate();
  const [searchText, setSearchText] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("Barchasi");
  const [selectedMode, setSelectedMode] = useState("all");
  const [startingQuizId, setStartingQuizId] = useState(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchText.trim());
    }, 240);
    return () => clearTimeout(timer);
  }, [searchText]);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["publicQuizzes", selectedCategory, selectedMode, debouncedSearch],
    queryFn: () =>
      getPublicQuizGames({
        category: selectedCategory,
        mode: selectedMode,
        q: debouncedSearch,
      }),
    staleTime: 1000 * 60 * 2,
  });

  const officialGames = data?.officialGames || [];
  const communityGames = data?.communityGames || [];
  const categories =
    Array.isArray(data?.categories) && data.categories.length > 0
      ? data.categories
      : DEFAULT_CATEGORIES;

  const hasActiveFilter =
    selectedCategory !== "Barchasi" ||
    selectedMode !== "all" ||
    Boolean(debouncedSearch);

  const resetFilters = () => {
    setSearchText("");
    setDebouncedSearch("");
    setSelectedCategory("Barchasi");
    setSelectedMode("all");
  };

  const handleStartLiveQuiz = async (quizId) => {
    if (!getAuthToken()) {
      toast.info("Jonli o'yinni boshlash uchun tizimga kiring");
      navigate("/login");
      return;
    }

    setStartingQuizId(quizId);
    try {
      const res = await createGameSession(quizId);
      if (res?.sessionId) {
        navigate(`/quiz/host/${res.sessionId}`);
      }
    } catch (err) {
      toast.error(err.message || "O'yinni boshlashda xatolik yuz berdi");
    } finally {
      setStartingQuizId(null);
    }
  };

  const handleCreateQuiz = () => {
    if (!getAuthToken()) {
      navigate("/login");
      return;
    }
    navigate("/quiz/builder");
  };

  const renderQuizCard = (quiz, isOfficialSection) => {
    const isTf = quiz.gameMode === "true_false";
    const isMixed = quiz.gameMode === "mixed";
    const modeClass = isTf ? "mode-tf" : isMixed ? "mode-mixed" : "mode-live";
    const ModeIcon = isTf ? CircleCheck : isMixed ? Layers : Zap;
    const modeLabel = isTf
      ? "True / False"
      : isMixed
        ? "Hatify Live · Aralash"
        : "Hatify Live";

    const authorName = quiz.author?.name || "Hatify a'zosi";
    const authorUsername = (quiz.author?.username || "").replace(/^@/, "");
    const authorAvatar = formatSafeAvatar(quiz.author?.profilePic);
    const hasAuthorProfileLink =
      !isOfficialSection && authorUsername && authorUsername !== "user";

    return (
      <article key={quiz._id} className={`ommaviy-quiz-card ${modeClass}`}>
        <div className="ommaviy-card-top">
          <div className="ommaviy-card-identity">
            <span
              className={`ommaviy-mode-icon-box ${modeClass}`}
              aria-hidden="true"
            >
              <ModeIcon size={17} strokeWidth={2.2} />
            </span>
            <span className={`ommaviy-mode-label ${modeClass}`}>
              {modeLabel}
            </span>
          </div>

          <span
            className="ommaviy-play-count"
            title={`${quiz.playCount || 0} marta o'ynalgan`}
          >
            <Eye size={14} strokeWidth={2} aria-hidden="true" />
            <span>{quiz.playCount || 0} marta</span>
          </span>
        </div>

        <div className="ommaviy-card-body">
          <h3 className="ommaviy-quiz-title">{quiz.title}</h3>
          {quiz.description && (
            <p className="ommaviy-quiz-desc">{quiz.description}</p>
          )}
        </div>

        <div className="ommaviy-quiz-meta">
          <span className="ommaviy-meta-item">
            <BookOpen size={14} strokeWidth={2} aria-hidden="true" />
            <span>{quiz.category || "Umumiy"}</span>
          </span>

          {Number(quiz.questionCount) > 0 && (
            <>
              <span className="ommaviy-meta-sep" aria-hidden="true">
                ·
              </span>
              <span className="ommaviy-meta-item">
                <ListChecks size={14} strokeWidth={2} aria-hidden="true" />
                <span>{quiz.questionCount} ta savol</span>
              </span>
            </>
          )}

          <span className="ommaviy-meta-sep" aria-hidden="true">
            ·
          </span>

          {isOfficialSection ? (
            <span className="ommaviy-meta-item official-author">
              <BadgeCheck size={14} strokeWidth={2.2} aria-hidden="true" />
              <span>Hatify Tanlovi</span>
            </span>
          ) : hasAuthorProfileLink ? (
            <Link
              to={`/@${authorUsername}`}
              className="ommaviy-author-link"
              title={`@${authorUsername} profilini ochish`}
            >
              {authorAvatar ? (
                <img
                  src={authorAvatar}
                  alt={authorName}
                  className="ommaviy-author-avatar"
                />
              ) : (
                <User size={14} strokeWidth={2} aria-hidden="true" />
              )}
              <span>{authorName}</span>
            </Link>
          ) : (
            <span className="ommaviy-meta-item">
              <User size={14} strokeWidth={2} aria-hidden="true" />
              <span>{authorName}</span>
            </span>
          )}
        </div>

        <div className="ommaviy-quiz-actions">
          <button
            type="button"
            className="ommaviy-host-btn"
            onClick={() => handleStartLiveQuiz(quiz._id)}
            disabled={startingQuizId === quiz._id}
          >
            {startingQuizId === quiz._id ? (
              <>
                <Loader2
                  size={15}
                  className="ommaviy-btn-spin"
                  aria-hidden="true"
                />
                <span>Ochilmoqda...</span>
              </>
            ) : (
              <>
                <Play size={15} strokeWidth={2.2} aria-hidden="true" />
                <span>Boshlash</span>
              </>
            )}
          </button>
        </div>
      </article>
    );
  };

  return (
    <div className="ommaviy-page">
      <header className="ommaviy-hero-card">
        <div className="ommaviy-header-row">
          <div className="ommaviy-title-group">
            <span className="ommaviy-header-icon" aria-hidden="true">
              <Globe size={22} strokeWidth={2.1} />
            </span>
            <div>
              <h1 className="ommaviy-page-title">Ommaviy viktorinalar</h1>
              <p className="ommaviy-page-subtitle">
                Hatify jamoasi va foydalanuvchilar yaratgan tayyor jonli
                viktorinalarni bir klikda boshlang
              </p>
            </div>
          </div>

          <button
            type="button"
            className="ommaviy-create-btn"
            onClick={handleCreateQuiz}
          >
            <Plus size={16} strokeWidth={2.3} aria-hidden="true" />
            <span>Viktorina yaratish</span>
          </button>
        </div>

        <div className="ommaviy-controls-row">
          <div className="ommaviy-search-box">
            <Search
              size={17}
              strokeWidth={2}
              className="ommaviy-search-icon"
              aria-hidden="true"
            />
            <input
              type="text"
              className="ommaviy-search-input"
              placeholder="Mavzu yoki viktorina nomini qidiring..."
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              aria-label="Viktorina qidirish"
            />
            {searchText && (
              <button
                type="button"
                className="ommaviy-search-clear"
                onClick={() => setSearchText("")}
                aria-label="Qidiruvni tozalash"
              >
                <X size={15} aria-hidden="true" />
              </button>
            )}
          </div>

          <div
            className="ommaviy-mode-filter"
            role="group"
            aria-label="O'yin formati"
          >
            {MODE_OPTIONS.map((mode) => (
              <button
                key={mode.id}
                type="button"
                className={`ommaviy-mode-btn ${selectedMode === mode.id ? "active" : ""}`}
                onClick={() => setSelectedMode(mode.id)}
              >
                {mode.label}
              </button>
            ))}
          </div>
        </div>

        <div
          className="ommaviy-categories-bar"
          role="group"
          aria-label="Fan va mavzular"
        >
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              className={`ommaviy-cat-btn ${selectedCategory === cat ? "active" : ""}`}
              onClick={() => setSelectedCategory(cat)}
            >
              {cat}
            </button>
          ))}
        </div>
      </header>

      {isLoading ? (
        <section className="ommaviy-section" aria-label="Yuklanmoqda">
          <div className="ommaviy-quizzes-grid">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="ommaviy-skeleton-card">
                <div className="ommaviy-skel-line w-40" />
                <div className="ommaviy-skel-line w-85" />
                <div className="ommaviy-skel-line w-65" />
                <div className="ommaviy-skel-line btn" />
              </div>
            ))}
          </div>
        </section>
      ) : isError ? (
        <div className="ommaviy-state-card">
          <span className="ommaviy-state-icon" aria-hidden="true">
            <RefreshCw size={22} />
          </span>
          <h3>Viktorinalarni yuklab bo'lmadi</h3>
          <p>
            Server bilan aloqa uzildi. Iltimos, sahifani qayta yuklab ko'ring.
          </p>
          <button
            type="button"
            className="ommaviy-state-btn primary"
            onClick={() => refetch()}
          >
            <RefreshCw size={15} aria-hidden="true" />
            <span>Qayta urinish</span>
          </button>
        </div>
      ) : (
        <>
          {/* 1. HATIFY TANLOVI */}
          <section className="ommaviy-section">
            <div className="ommaviy-section-header">
              <div className="ommaviy-section-heading">
                <span className="ommaviy-section-icon" aria-hidden="true">
                  <Sparkles size={18} strokeWidth={2.2} />
                </span>
                <h2 className="ommaviy-section-title">Hatify Tanlovi</h2>
              </div>
              <span className="ommaviy-section-count">
                {officialGames.length} ta
              </span>
            </div>

            {officialGames.length > 0 ? (
              <div className="ommaviy-quizzes-grid">
                {officialGames.map((quiz) => renderQuizCard(quiz, true))}
              </div>
            ) : (
              <div className="ommaviy-state-card">
                <h3>Bu filtr bo'yicha rasmiy viktorina topilmadi</h3>
                <p>Boshqa fan yoki qidiruv so'zini tanlab ko'ring.</p>
                {hasActiveFilter && (
                  <button
                    type="button"
                    className="ommaviy-state-btn"
                    onClick={resetFilters}
                  >
                    Filtrlarni tozalash
                  </button>
                )}
              </div>
            )}
          </section>

          {/* 2. JAMOA VIKTORINALARI */}
          <section className="ommaviy-section">
            <div className="ommaviy-section-header">
              <div className="ommaviy-section-heading">
                <span
                  className="ommaviy-section-icon community"
                  aria-hidden="true"
                >
                  <Users size={18} strokeWidth={2.2} />
                </span>
                <h2 className="ommaviy-section-title">Jamoa viktorinalari</h2>
              </div>
              <span className="ommaviy-section-count">
                {communityGames.length} ta
              </span>
            </div>

            {communityGames.length > 0 ? (
              <div className="ommaviy-quizzes-grid">
                {communityGames.map((quiz) => renderQuizCard(quiz, false))}
              </div>
            ) : (
              <div className="ommaviy-state-card">
                <span className="ommaviy-state-icon" aria-hidden="true">
                  <Users size={22} />
                </span>
                <h3>
                  {hasActiveFilter
                    ? "Qidiruv bo'yicha jamoa viktorinalari topilmadi"
                    : "Hozircha ommaviy jamoa viktorinalari yo'q"}
                </h3>
                <p>
                  {hasActiveFilter
                    ? "Filtrlarni tozalab barcha mavjud viktorinalarni ko'rishingiz mumkin."
                    : "O'z viktorinangizni tuzing va profildagi menyu orqali ommaviy qilib boshqalar bilan ulashing."}
                </p>
                {hasActiveFilter ? (
                  <button
                    type="button"
                    className="ommaviy-state-btn"
                    onClick={resetFilters}
                  >
                    Filtrlarni tozalash
                  </button>
                ) : (
                  <button
                    type="button"
                    className="ommaviy-state-btn primary"
                    onClick={handleCreateQuiz}
                  >
                    <Plus size={15} aria-hidden="true" />
                    <span>Birinchi bo'lib ulashing</span>
                  </button>
                )}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}

export default Ommaviy;
