import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { toast } from "../../components/Toast/toast.js";
import {
  Calendar,
  Eye,
  Globe,
  Hourglass,
  ListChecks,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  Search,
  User,
  Users,
  X,
} from "lucide-react";
import { createGameSession, getPublicQuizGames } from "../../api/quizApi.js";
import { getAuthToken } from "../../utils/authSession.js";
import { useAuthToken } from "../../hooks/useAuth.js";
import { getGameModeMeta } from "../quiz/gameModeMeta.js";
import { useActiveHostSession } from "../quiz/activeHostSession.js";
import "./ommaviy.css";
import ProBadge from "../../components/ProBadge/ProBadge.jsx";

const MODE_OPTIONS = [
  { id: "all", label: "Barchasi" },
  { id: "quiz", label: "Test" },
  { id: "true_false", label: "To'g'ri / Noto'g'ri" },
  { id: "mixed", label: "Aralash" },
];

const SEARCH_DEBOUNCE_MS = 240;
const SKELETON_CARD_COUNT = 6;

const SAFE_MEDIA_URL_RE = /^(https?:\/\/|\/(?!\/)|data:image\/)/i;

function formatSafeAvatar(pic) {
  if (typeof pic !== "string") return "";
  const trimmed = pic.trim();
  return SAFE_MEDIA_URL_RE.test(trimmed) ? trimmed : "";
}

/**
 * Boshlab, lekin yakunlamay chiqib ketilgan o'yin. Ommaviy viktorina profilda yo'q va
 * ro'yxatdan topish qiyin bo'lishi mumkin — banner bir bosishda o'yinga qaytaradi.
 */
function ResumeGameBanner({ quizTitle, onResume }) {
  return (
    <section className="ommaviy-resume-banner" aria-label="Tugallanmagan o'yin">
      <span className="ommaviy-resume-icon" aria-hidden="true">
        <Hourglass size={19} strokeWidth={2.1} />
      </span>
      <p className="ommaviy-resume-text">
        <strong>{quizTitle}</strong> o'yini tugallanmagan
      </p>
      <button type="button" className="ommaviy-resume-btn" onClick={onResume}>
        <Play size={15} strokeWidth={2.2} aria-hidden="true" />
        <span>Davom etish</span>
      </button>
    </section>
  );
}

/** Bitta ommaviy viktorina kartochkasi: format, muallif va "Boshlash" tugmasi. */
function PublicQuizCard({ quiz, isStarting, onStart }) {
  const {
    className: modeClass,
    Icon: ModeIcon,
    label: modeLabel,
  } = getGameModeMeta(quiz.gameMode);

  const authorName = quiz.author?.name || "Hatify a'zosi";
  const authorIsPro = Boolean(quiz.author?.isPro);
  const authorUsername = (quiz.author?.username || "").replace(/^@/, "");
  const authorAvatar = formatSafeAvatar(quiz.author?.profilePic);
  const hasAuthorProfileLink = authorUsername && authorUsername !== "user";

  return (
    <article className={`ommaviy-quiz-card ${modeClass}`}>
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
        {quiz.createdAt && (
          <span className="ommaviy-meta-item">
            <Calendar size={14} strokeWidth={2} aria-hidden="true" />
            <span>
              {new Date(quiz.createdAt).toLocaleDateString("uz-UZ")}
            </span>
          </span>
        )}

        {Number(quiz.questionCount) > 0 && (
          <>
            {quiz.createdAt && (
              <span className="ommaviy-meta-sep" aria-hidden="true">
                ●
              </span>
            )}
            <span className="ommaviy-meta-item">
              <ListChecks size={14} strokeWidth={2} aria-hidden="true" />
              <span>{quiz.questionCount} ta savol</span>
            </span>
          </>
        )}

        <span className="ommaviy-meta-sep" aria-hidden="true">
          ●
        </span>

        {hasAuthorProfileLink ? (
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
            {authorIsPro && <ProBadge className="pro-badge--flush" />}
          </Link>
        ) : (
          <span className="ommaviy-meta-item">
            <User size={14} strokeWidth={2} aria-hidden="true" />
            <span>{authorName}</span>
            {authorIsPro && <ProBadge className="pro-badge--flush" />}
          </span>
        )}
      </div>

      <div className="ommaviy-quiz-actions">
        <button
          type="button"
          className="ommaviy-host-btn"
          onClick={() => onStart(quiz._id)}
          disabled={isStarting}
        >
          {isStarting ? (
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
}

function Ommaviy() {
  const navigate = useNavigate();
  // Sahifa mehmonlarga ham ochiq — tugallanmagan o'yin faqat tizimga kirganlarda so'raladi
  const token = useAuthToken();
  const activeSession = useActiveHostSession(Boolean(token));
  const [searchText, setSearchText] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [selectedMode, setSelectedMode] = useState("all");
  const [startingQuizId, setStartingQuizId] = useState(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchText.trim());
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [searchText]);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["publicQuizzes", selectedMode, debouncedSearch],
    queryFn: () =>
      getPublicQuizGames({
        mode: selectedMode,
        q: debouncedSearch,
      }),
    staleTime: 1000 * 60 * 2,
  });

  const publicGames = data?.games || [];
  const hasActiveFilter = selectedMode !== "all" || Boolean(debouncedSearch);

  const resetFilters = () => {
    setSearchText("");
    setDebouncedSearch("");
    setSelectedMode("all");
  };

  const handleStartLiveQuiz = async (quizId) => {
    if (!getAuthToken()) {
      toast.info("Jonli o'yinni boshlash uchun tizimga kiring");
      navigate("/login");
      return;
    }

    // Bitta o'yin yaratilayotganda boshqa "Boshlash" bosilsa e'tiborsiz (ikki parallel o'yin bo'lmasin)
    if (startingQuizId) return;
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

  return (
    <div className="ommaviy-page">
      {activeSession && (
        <ResumeGameBanner
          quizTitle={activeSession.quizTitle}
          onResume={() => navigate(`/quiz/host/${activeSession.sessionId}`)}
        />
      )}

      <header className="ommaviy-hero-card">
        <div className="ommaviy-header-row">
          <div className="ommaviy-title-group">
            <span className="ommaviy-header-icon" aria-hidden="true">
              <Globe size={22} strokeWidth={2.1} />
            </span>
            <div>
              <h1 className="ommaviy-page-title">Ommaviy viktorinalar</h1>
              <p className="ommaviy-page-subtitle">
                Foydalanuvchilar yaratgan ochiq viktorinalarni toping va bir
                klikda jonli o'yinni boshlang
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
              placeholder="Viktorina nomini qidiring..."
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
      </header>

      {isLoading ? (
        <section className="ommaviy-section" aria-label="Yuklanmoqda">
          <div className="ommaviy-quizzes-grid">
            {Array.from({ length: SKELETON_CARD_COUNT }).map((_, idx) => (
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
        <section className="ommaviy-section">
          <div className="ommaviy-section-header">
            <div className="ommaviy-section-heading">
              <span
                className="ommaviy-section-icon community"
                aria-hidden="true"
              >
                <Users size={18} strokeWidth={2.2} />
              </span>
              <h2 className="ommaviy-section-title">Ommaviy viktorinalar</h2>
            </div>
            <span className="ommaviy-section-count">
              {publicGames.length} ta
            </span>
          </div>

          {publicGames.length > 0 ? (
            <div className="ommaviy-quizzes-grid">
              {publicGames.map((quiz) => (
                <PublicQuizCard
                  key={quiz._id}
                  quiz={quiz}
                  isStarting={startingQuizId === quiz._id}
                  onStart={handleStartLiveQuiz}
                />
              ))}
            </div>
          ) : (
            <div className="ommaviy-state-card">
              <span className="ommaviy-state-icon" aria-hidden="true">
                <Users size={22} />
              </span>
              <h3>
                {hasActiveFilter
                  ? "Qidiruv bo'yicha viktorinalar topilmadi"
                  : "Hozircha ommaviy viktorinalar yo'q"}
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
      )}
    </div>
  );
}

export default Ommaviy;
