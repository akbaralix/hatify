import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { TbPlus, TbRefresh, TbUser } from "react-icons/tb";
import { toast } from "../../components/Toast/toast.js";
import { createGameSession, getPublicQuizGames } from "../../api/quizApi.js";
import { getAuthToken } from "../../utils/authSession.js";
import { useAuthToken } from "../../hooks/useAuth.js";
import { useActiveHostSession } from "../quiz/activeHostSession.js";
import EmptyState from "../../components/EmptyState/EmptyState.jsx";
import PageHeader from "../../components/PageHeader/PageHeader.jsx";
import ProBadge from "../../components/ProBadge/ProBadge.jsx";
import QuizCard, {
  QuizGrid,
  QuizGridSkeleton,
  QuizMeta,
  StartQuizButton,
} from "../../components/QuizCard/QuizCard.jsx";
import ResumeBanner from "../../components/ResumeBanner/ResumeBanner.jsx";
import SearchField from "../../components/SearchField/SearchField.jsx";
import SegmentedControl from "../../components/SegmentedControl/SegmentedControl.jsx";
import { OMMAVIY_SUBTITLE, OMMAVIY_TITLE } from "./pageText.js";
import LibraryQuizzes from "./LibraryQuizzes.jsx";
import StartSetupDialog from "./StartSetupDialog.jsx";
import { useDebouncedValue } from "./useDebouncedValue.js";
import "./ommaviy.css";

const MODE_OPTIONS = [
  { value: "all", label: "Barchasi" },
  { value: "quiz", label: "Test" },
  { value: "true_false", label: "To'g'ri / Noto'g'ri" },
  { value: "mixed", label: "Aralash" },
];

const TAB_OPTIONS = [
  { value: "library", label: "Hatify to'plami" },
  { value: "users", label: "Foydalanuvchilar" },
];

const SAFE_MEDIA_URL_RE = /^(https?:\/\/|\/(?!\/)|data:image\/)/i;

function formatSafeAvatar(pic) {
  if (typeof pic !== "string") return "";
  const trimmed = pic.trim();
  return SAFE_MEDIA_URL_RE.test(trimmed) ? trimmed : "";
}

/** Viktorina muallifi; username bo'lsa profiliga havola. */
function QuizAuthor({ author }) {
  const name = author?.name || "Hatify a'zosi";
  const username = (author?.username || "").replace(/^@/, "");
  const avatar = formatSafeAvatar(author?.profilePic);
  return (
    <QuizMeta
      icon={
        avatar ? (
          <img src={avatar} alt="" className="quiz-card__avatar" />
        ) : (
          <TbUser aria-hidden="true" />
        )
      }
    >
      {username && username !== "user" ? (
        <Link to={`/${username}`} title={`@${username} profilini ochish`}>
          {name}
        </Link>
      ) : (
        name
      )}
      {author?.isPro && <ProBadge className="pro-badge--flush" />}
    </QuizMeta>
  );
}

function Ommaviy() {
  const navigate = useNavigate();
  // Sahifa mehmonlarga ham ochiq — tugallanmagan o'yin faqat tizimga kirganlarda so'raladi
  const token = useAuthToken();
  const activeSession = useActiveHostSession(Boolean(token));
  const [tab, setTab] = useState("library");
  const [searchText, setSearchText] = useState("");
  const debouncedSearch = useDebouncedValue(searchText.trim());
  const [selectedMode, setSelectedMode] = useState("all");
  const [startingQuizId, setStartingQuizId] = useState(null);
  const [setupQuiz, setSetupQuiz] = useState(null);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["publicQuizzes", selectedMode, debouncedSearch],
    queryFn: () =>
      getPublicQuizGames({
        mode: selectedMode,
        q: debouncedSearch,
      }),
    enabled: tab === "users",
    staleTime: 1000 * 60 * 2,
  });

  const publicGames = data?.games || [];
  const hasActiveFilter = selectedMode !== "all" || Boolean(debouncedSearch);

  const resetFilters = () => {
    setSearchText("");
    setSelectedMode("all");
  };

  const handleStartLiveQuiz = async (quizId, settings) => {
    if (!getAuthToken()) {
      toast.info("Jonli o'yinni boshlash uchun tizimga kiring");
      navigate("/login", { state: { from: "/ommaviy" } });
      return;
    }

    // Bitta o'yin yaratilayotganda boshqa "Boshlash" bosilsa e'tiborsiz (ikki parallel o'yin bo'lmasin)
    if (startingQuizId) return;
    setStartingQuizId(quizId);
    try {
      const res = await createGameSession(quizId, { settings });
      if (res?.sessionId) {
        navigate(`/quiz/host/${res.sessionId}`);
      }
    } catch (err) {
      toast.error(err.message || "O'yinni boshlashda xatolik yuz berdi");
    } finally {
      setStartingQuizId(null);
    }
  };

  // Savollari tasodifiy tanlanadigan viktorinada avval savollar soni, vaqt va ball so'raladi
  const handleStartLibraryQuiz = (quiz) => {
    if (quiz.drawCount && getAuthToken()) {
      if (!startingQuizId) setSetupQuiz(quiz);
      return;
    }
    handleStartLiveQuiz(quiz._id);
  };

  const handleCreateQuiz = () =>
    navigate(getAuthToken() ? "/quiz/builder" : "/login");

  const renderQuizzes = () => {
    if (isLoading) return <QuizGridSkeleton />;
    if (isError) {
      return (
        <EmptyState
          sticker="thinking"
          tone="danger"
          title="Viktorinalarni yuklab bo'lmadi"
          description="Server bilan aloqa uzildi. Internetni tekshirib, qayta urinib ko'ring."
          action={
            <button
              type="button"
              className="ui-btn ui-btn--primary"
              onClick={() => refetch()}
            >
              <TbRefresh aria-hidden="true" />
              Qayta urinish
            </button>
          }
        />
      );
    }
    if (publicGames.length === 0) {
      return hasActiveFilter ? (
        <EmptyState
          sticker="thinking"
          title="Bunday viktorina topilmadi"
          description="Boshqa so'z yozib ko'ring yoki filtrni tozalang."
          action={
            <button
              type="button"
              className="ui-btn ui-btn--ghost"
              onClick={resetFilters}
            >
              Filtrni tozalash
            </button>
          }
        />
      ) : (
        <EmptyState
          sticker="stepCreate"
          title="Hozircha ommaviy viktorinalar yo'q"
          description="Viktorina tuzing va profilingizdagi menyudan uni ommaviy qiling."
          action={
            <button
              type="button"
              className="ui-btn ui-btn--primary"
              onClick={handleCreateQuiz}
            >
              <TbPlus aria-hidden="true" />
              Viktorina yaratish
            </button>
          }
        />
      );
    }
    return (
      <QuizGrid>
        {publicGames.map((quiz) => (
          <QuizCard
            key={quiz._id}
            gameMode={quiz.gameMode}
            title={quiz.title}
            description={quiz.description}
            playCount={quiz.playCount}
            date={quiz.createdAt}
            questionCount={quiz.questionCount}
            meta={<QuizAuthor author={quiz.author} />}
          >
            <StartQuizButton
              isStarting={startingQuizId === quiz._id}
              onStart={() => handleStartLiveQuiz(quiz._id)}
            />
          </QuizCard>
        ))}
      </QuizGrid>
    );
  };

  return (
    <div className="ui-page">
      {activeSession && (
        <ResumeBanner to={`/quiz/host/${activeSession.sessionId}`}>
          <strong>{activeSession.quizTitle}</strong> o'yini tugallanmagan
        </ResumeBanner>
      )}

      <PageHeader
        title={OMMAVIY_TITLE}
        subtitle={OMMAVIY_SUBTITLE}
        actions={
          <button
            type="button"
            className="ui-btn ui-btn--primary"
            onClick={handleCreateQuiz}
          >
            <TbPlus aria-hidden="true" />
            Viktorina yaratish
          </button>
        }
      />

      <SegmentedControl options={TAB_OPTIONS} value={tab} onChange={setTab} label="Viktorinalar manbasi" />

      {tab === "library" ? (
        <LibraryQuizzes startingQuizId={startingQuizId} onStart={handleStartLibraryQuiz} />
      ) : (
        <>
          <div className="ommaviy-toolbar">
            <SearchField
              value={searchText}
              onChange={setSearchText}
              placeholder="Viktorina nomini qidiring..."
              label="Viktorina qidirish"
            />
            <SegmentedControl
              options={MODE_OPTIONS}
              value={selectedMode}
              onChange={setSelectedMode}
              label="O'yin formati"
            />
          </div>

          {renderQuizzes()}
        </>
      )}

      {setupQuiz && (
        <StartSetupDialog
          quiz={setupQuiz}
          busy={Boolean(startingQuizId)}
          onStart={(settings) => handleStartLiveQuiz(setupQuiz._id, settings)}
          onClose={() => setSetupQuiz(null)}
        />
      )}
    </div>
  );
}

export default Ommaviy;
