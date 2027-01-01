import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { TbCopy, TbRefresh, TbRosetteDiscountCheck, TbSchool } from "react-icons/tb";
import { copyLibraryQuiz, getLibraryFilters, getLibraryQuizzes } from "../../api/quizApi.js";
import { isProRequired } from "../../api/proApi.js";
import { useAuthUser } from "../../hooks/useAuth.js";
import { getAuthToken } from "../../utils/authSession.js";
import EmptyState from "../../components/EmptyState/EmptyState.jsx";
import ProDialog from "../../components/ProDialog/ProDialog.jsx";
import QuizCard, {
  QuizGrid,
  QuizGridSkeleton,
  QuizMeta,
  StartQuizButton,
} from "../../components/QuizCard/QuizCard.jsx";
import SearchField from "../../components/SearchField/SearchField.jsx";
import SegmentedControl from "../../components/SegmentedControl/SegmentedControl.jsx";
import { toast } from "../../components/Toast/toast.js";
import { libraryDefaultsFor } from "../../utils/studyOptions.js";
import { useDebouncedValue } from "./useDebouncedValue.js";

const LEVEL_OPTIONS = [
  { value: "", label: "Barchasi" },
  { value: "maktab", label: "Maktab" },
  { value: "institut", label: "Institut" },
];
/** "6-sinf", "institut" yoki "maktab va institut" */
const placeOf = ({ grade, level, alsoLevel }) =>
  grade ? `${grade}-sinf` : [level, alsoLevel].filter(Boolean).join(" va ");

const NO_FILTERS = { level: "", subject: "", grade: "" };

const unique = (list) => [...new Set(list)];

/** Hatify tayyorlagan viktorinalar: daraja, fan va sinf bo'yicha tanlanadi. */
export default function LibraryQuizzes({ startingQuizId, onStart }) {
  const navigate = useNavigate();
  const [searchText, setSearchText] = useState("");
  const user = useAuthUser();
  const [filters, setFilters] = useState(() => ({ ...NO_FILTERS, ...libraryDefaultsFor(user) }));
  const [copyingId, setCopyingId] = useState(null);
  const [proMessage, setProMessage] = useState("");
  const q = useDebouncedValue(searchText.trim());

  const { data: filterData } = useQuery({
    queryKey: ["quizLibraryFilters"],
    queryFn: getLibraryFilters,
    staleTime: 1000 * 60 * 10,
  });
  const list = useInfiniteQuery({
    queryKey: ["quizLibrary", filters, q],
    queryFn: ({ pageParam, signal }) => getLibraryQuizzes({ ...filters, q, page: pageParam }, { signal }),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.hasMore ? last.page + 1 : undefined),
    placeholderData: keepPreviousData,
    staleTime: 1000 * 60 * 5,
  });

  const { subjects, grades } = useMemo(() => {
    const inLevel = (filterData?.groups || []).filter((g) => !filters.level || g.level === filters.level);
    const inSubject = inLevel.filter((g) => !filters.subject || g.subject === filters.subject);
    return {
      subjects: unique(inLevel.map((g) => g.subject)),
      grades: unique(inSubject.map((g) => g.grade).filter(Boolean)).sort((a, b) => a - b),
    };
  }, [filterData, filters.level, filters.subject]);

  const games = list.data?.pages.flatMap((page) => page.games) || [];
  const total = list.data?.pages[0]?.total || 0;

  // Daraja yoki fan almashganda unga bog'liq keyingi tanlov tozalanadi
  const changeLevel = (level) => setFilters({ ...NO_FILTERS, level });
  const changeSubject = (subject) => setFilters((prev) => ({ ...prev, subject, grade: "" }));
  const changeGrade = (grade) => setFilters((prev) => ({ ...prev, grade }));
  const resetFilters = () => {
    setSearchText("");
    setFilters(NO_FILTERS);
  };

  const handleCopy = async (quizId) => {
    if (!getAuthToken()) {
      toast.info("Nusxa olish uchun tizimga kiring");
      navigate("/login", { state: { from: "/ommaviy" } });
      return;
    }
    if (copyingId) return;
    setCopyingId(quizId);
    try {
      const res = await copyLibraryQuiz(quizId);
      toast.success("Nusxa viktorinalaringizga qo'shildi");
      navigate(`/quiz/builder/${res.quizId}`);
    } catch (err) {
      if (isProRequired(err)) setProMessage(err.message);
      else toast.error(err.message || "Nusxa olib bo'lmadi");
    } finally {
      setCopyingId(null);
    }
  };

  const renderList = () => {
    if (list.isPending) return <QuizGridSkeleton withCount />;
    if (list.isError && games.length === 0) {
      return (
        <EmptyState
          sticker="offline"
          tone="danger"
          title="Viktorinalarni yuklab bo'lmadi"
          description="Internetni tekshirib, qayta urinib ko'ring."
          action={
            <button type="button" className="ui-btn ui-btn--primary" onClick={() => list.refetch()}>
              <TbRefresh aria-hidden="true" />
              Qayta urinish
            </button>
          }
        />
      );
    }
    if (games.length === 0) {
      return (
        <EmptyState
          sticker="thinking"
          title="Bunday viktorina topilmadi"
          description="Boshqa so'z yozib ko'ring yoki filtrni tozalang."
          action={
            <button type="button" className="ui-btn ui-btn--ghost" onClick={resetFilters}>
              Filtrni tozalash
            </button>
          }
        />
      );
    }
    return (
      <>
        <p className="quiz-count" role="status">
          {total} ta viktorina
        </p>
        <QuizGrid>
          {games.map((quiz) => (
            <QuizCard
              key={quiz._id}
              gameMode={quiz.gameMode}
              icon={quiz.library.icon}
              title={quiz.title}
              description={quiz.description}
              playCount={quiz.playCount}
              questionCount={quiz.library.size ?? quiz.questionCount}
              meta={
                <>
                  <QuizMeta icon={<TbSchool aria-hidden="true" />}>
                    {quiz.library.subject}, {placeOf(quiz.library)}
                  </QuizMeta>
                  <QuizMeta tone="success" icon={<TbRosetteDiscountCheck aria-hidden="true" />}>
                    Hatify
                  </QuizMeta>
                </>
              }
            >
              <button
                type="button"
                className="ui-btn ui-btn--ghost"
                onClick={() => handleCopy(quiz._id)}
                disabled={copyingId === quiz._id}
                title="O'zingizga nusxa olib, tahrirlash"
              >
                {copyingId === quiz._id ? (
                  <span className="ui-spinner" aria-hidden="true" />
                ) : (
                  <TbCopy aria-hidden="true" />
                )}
                Nusxa olish
              </button>
              <StartQuizButton isStarting={startingQuizId === quiz._id} onStart={() => onStart(quiz)} />
            </QuizCard>
          ))}
        </QuizGrid>
        {list.hasNextPage && (
          <button
            type="button"
            className="ui-btn ui-btn--ghost ommaviy-more"
            onClick={() => list.fetchNextPage()}
            disabled={list.isFetchingNextPage}
          >
            {list.isFetchingNextPage ? "Yuklanmoqda..." : "Yana ko'rsatish"}
          </button>
        )}
      </>
    );
  };

  return (
    <>
      <div className="ommaviy-toolbar">
        <SearchField
          value={searchText}
          onChange={setSearchText}
          placeholder="Mavzu yoki fanni qidiring..."
          label="To'plamdan qidirish"
        />
        <SegmentedControl options={LEVEL_OPTIONS} value={filters.level} onChange={changeLevel} label="Daraja" />
        <select
          className="ommaviy-select"
          aria-label="Fan"
          value={filters.subject}
          onChange={(e) => changeSubject(e.target.value)}
        >
          <option value="">Barcha fanlar</option>
          {subjects.map((subject) => (
            <option key={subject} value={subject}>
              {subject}
            </option>
          ))}
        </select>
        {filters.level !== "institut" && (
          <select
            className="ommaviy-select"
            aria-label="Sinf"
            disabled={grades.length === 0}
            value={filters.grade}
            onChange={(e) => changeGrade(e.target.value)}
          >
            <option value="">Barcha sinflar</option>
            {grades.map((grade) => (
              <option key={grade} value={String(grade)}>
                {grade}-sinf
              </option>
            ))}
          </select>
        )}
      </div>
      {renderList()}
      <ProDialog message={proMessage} onClose={() => setProMessage("")} />
    </>
  );
}
