import { useState, useRef, useEffect, useMemo } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  TbArrowLeft,
  TbAward,
  TbBookmark,
  TbCameraPlus,
  TbChartBar,
  TbCheck,
  TbCloudOff,
  TbDiamond,
  TbDeviceGamepad2,
  TbFlame,
  TbListCheck,
  TbLock,
  TbLogout,
  TbPencil,
  TbPlus,
  TbSchool,
  TbShare,
  TbTrash,
  TbTrophy,
  TbUsers,
  TbWheel,
  TbWorld,
  TbX,
} from "react-icons/tb";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "../../components/Toast/toast.js";
import ProBadge from "../../components/ProBadge/ProBadge.jsx";
import ModalOverlay from "../../components/ModalOverlay";
import PageLoader from "../../components/PageLoader/PageLoader.jsx";
import ConfirmDialog from "../../components/ConfirmDialog/ConfirmDialog.jsx";
import EmptyState from "../../components/EmptyState/EmptyState.jsx";
import QuizCard, { QuizGrid, QuizGridSkeleton, QuizMeta, StartQuizButton } from "../../components/QuizCard/QuizCard.jsx";
import { Banner } from "../../components/ResumeBanner/ResumeBanner.jsx";
import SectionHeader from "../../components/SectionHeader/SectionHeader.jsx";
import SegmentedControl from "../../components/SegmentedControl/SegmentedControl.jsx";
import GameHistory from "../natijalar/GameHistory.jsx";
import QuizMenu from "./QuizMenu.jsx";
import "./profil.css";

import {
  getUserProfile,
  getUserProfileById,
  updateProfile,
  checkUsernameAvailability,
} from "../../api/userApi.js";
import { logout } from "../../api/authApi.js";
import {
  getMyQuizGames,
  createGameSession,
  deleteQuizGame,
  toggleQuizVisibility,
  getPublicQuizGames,
} from "../../api/quizApi.js";
import {
  getAuthToken,
  getStoredAuthUser,
  updateStoredAuthUserFields,
} from "../../utils/authSession.js";
import {
  parseStoredJson,
  removeStorageKeys,
} from "../../utils/storageMigration.js";
import {
  DEFAULT_AVATAR_IMAGES,
  DEFAULT_USER_AVATAR as userPic,
} from "../../utils/defaultAvatars.js";
import { STUDY_ROLES, findStudyRole } from "../../utils/studyOptions.js";
import { findCenteredChildIndex } from "../../utils/carousel.js";
import { useActiveHostSession } from "../quiz/activeHostSession.js";
import {
  ACTIVE_BARABAN_KEY,
  BARABAN_LIST_KEY,
  DEFAULT_BARABAN_TITLE,
  getBarabanStorageKey,
} from "../oyinlar/baraban/barabanUtils.js";


const formatAvatarUrl = (pic) => {
  if (!pic || typeof pic !== "string") return userPic;
  const trimmed = pic.trim();
  if (!trimmed) return userPic;
  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    return trimmed;
  }
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    return trimmed;
  }
  return userPic;
};

const USERNAME_DEBOUNCE_MS = 400;
// Eski hisoblarda standart "user" username bo'lgan — u haqiqiy username hisoblanmaydi
const PLACEHOLDER_USERNAME = "user";

const PROFILE_TABS = [
  { value: "quizzes", label: "O'yinlar", icon: <TbDeviceGamepad2 aria-hidden="true" /> },
  { value: "results", label: "Natijalar", icon: <TbChartBar aria-hidden="true" /> },
  { value: "saved", label: "Saqlanganlar", icon: <TbBookmark aria-hidden="true" /> },
];

/**
 * Ma'lumot kelmadi: xato bo'ldi, internet yo'q yoki shu sahifadagi xatodan keyin qayta urinilmoqda
 * (natija ma'lum bo'lguncha xabar o'rnida turadi, ekran sakramaydi).
 */
const isUnavailable = (query) =>
  query.isError || query.isPaused || (query.isPending && query.isFetchedAfterMount);

/** Hali noma'lum qiymat 0 emas, "—" bo'lib ko'rinadi. */
const formatStat = (value, format) => (Number.isFinite(value) ? format(value) : "—");

function RetryButton({ query, onRetry }) {
  return (
    <button type="button" className="ui-btn ui-btn--primary" onClick={onRetry} disabled={query.isFetching}>
      {query.isFetching ? "Yuklanmoqda..." : "Qayta urinish"}
    </button>
  );
}

/** Saqlangan Baraban o'yinlari ro'yxati (eski versiyalarda faqat faol o'yin saqlangan). */
function loadSavedBarabanGames() {
  try {
    const rawList = localStorage.getItem(BARABAN_LIST_KEY);
    const parsedList = parseStoredJson(rawList, []);
    const savedList = Array.isArray(parsedList) ? parsedList : [];
    // Ro'yxat kaliti umuman yo'q bo'lsagina (ro'yxat bo'lmagan eski versiya) faol o'yindan tiklanadi.
    // Bo'sh ro'yxat — foydalanuvchi hammasini o'chirgan, o'chirilgan o'yin qaytib chiqmasin.
    if (rawList === null) {
      const parsed = parseStoredJson(
        localStorage.getItem(ACTIVE_BARABAN_KEY),
        null,
      );
      if (parsed && parsed.title) {
        savedList.push({
          id: parsed.id || "default",
          title: parsed.title,
          namesCount: Array.isArray(parsed.names) ? parsed.names.length : 0,
          questionsCount: Array.isArray(parsed.questions)
            ? parsed.questions.length
            : 0,
          updatedAt: parsed.updatedAt || new Date().toISOString(),
        });
      }
    }
    return savedList;
  } catch {
    return [];
  }
}

function Profil() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { username: rawUsername } = useParams();

  // URL dagi username ni tozalash (masalan "/@akbar" -> "akbar")
  const cleanUsername = useMemo(() => {
    return rawUsername ? rawUsername.replace(/^@/, "").trim() : "";
  }, [rawUsername]);

  // Joriy login qilgan foydalanuvchi (serverdan oxirgi marta kelgan, shu qurilmada saqlangan nusxa)
  const currentLoggedUser = useMemo(() => getStoredAuthUser(), []);

  // Profil egasi menmanmi yoki boshqa foydalanuvchimi?
  const isMe = useMemo(() => {
    if (!cleanUsername || cleanUsername === "me") return true;
    const myUsername = currentLoggedUser?.username;
    const myId = currentLoggedUser?._id || currentLoggedUser?.id;

    if (myId && String(myId) === cleanUsername) return true;
    if (
      myUsername &&
      myUsername !== PLACEHOLDER_USERNAME &&
      myUsername.toLowerCase() === cleanUsername.toLowerCase()
    ) {
      return true;
    }

    return false;
  }, [cleanUsername, currentLoggedUser]);

  // Bo'lim manzilda (?tab=results): hisobotdan "Ortga" qaytganda o'sha ro'yxat ochiladi
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get("tab");
  const activeTab = PROFILE_TABS.some((t) => t.value === tabParam) ? tabParam : "quizzes";
  const setActiveTab = (tab) => setSearchParams(tab === "quizzes" ? {} : { tab }, { replace: true });
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editName, setEditName] = useState("");
  const [editLastName, setEditLastName] = useState("");
  const [editUsername, setEditUsername] = useState("");
  const [usernameStatus, setUsernameStatus] = useState({
    loading: false,
    available: null,
    message: "",
  });
  const [editBio, setEditBio] = useState("");
  const [editStudyPlace, setEditStudyPlace] = useState("");
  const [editCourse, setEditCourse] = useState("");
  const editRole = findStudyRole(editStudyPlace);
  const [editProfilePic, setEditProfilePic] = useState("");

  // Profil rasmini tanlash modali
  const [isPhotoModalOpen, setIsPhotoModalOpen] = useState(false);
  const [isLogoutConfirmOpen, setIsLogoutConfirmOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [activePhotoIndex, setActivePhotoIndex] = useState(0);
  const photoContainerRef = useRef(null);

  // 1. TanStack Query: O'zining profilini olish (agar isMe bo'lsa)
  const myProfileQuery = useQuery({
    queryKey: ["userProfile"],
    queryFn: getUserProfile,
    enabled: isMe,
    staleTime: 1000 * 60 * 5,
  });

  // 2. TanStack Query: Boshqa foydalanuvchi profilini olish (agar !isMe bo'lsa)
  const otherProfileQuery = useQuery({
    queryKey: ["otherUserProfile", cleanUsername],
    queryFn: () => getUserProfileById(cleanUsername),
    enabled: !isMe && Boolean(cleanUsername),
    staleTime: 1000 * 60 * 2,
    // Foydalanuvchi topilmasa (404) qayta urinish befoyda
    retry: (failureCount, err) => err?.status !== 404 && failureCount < 2,
  });
  const profileQuery = isMe ? myProfileQuery : otherProfileQuery;

  // Faol foydalanuvchi ob'ekti. Server javob berguncha o'z profili saqlangan nusxadan ko'rinadi
  const u = profileQuery.data?.user || (isMe ? currentLoggedUser : null);

  const canLoadMyGames =
    isMe && Boolean(getAuthToken() || myProfileQuery.data?.user?._id);

  // TanStack Query orqali foydalanuvchining viktorinalari (faqat o'ziniki bo'lsa)
  const myQuizzesQuery = useQuery({
    queryKey: ["myQuizGames"],
    queryFn: getMyQuizGames,
    enabled: canLoadMyGames,
    staleTime: 1000 * 60 * 2,
  });

  const myQuizzes = isMe ? myQuizzesQuery.data?.games || [] : [];

  const reloadMyProfile = () => {
    myProfileQuery.refetch();
    myQuizzesQuery.refetch();
  };

  // Boshlab, lekin yakunlamay chiqib ketilgan o'yin — o'sha viktorinada "Davom etish" chiqadi
  const activeSession = useActiveHostSession(canLoadMyGames);

  // Boshqa foydalanuvchining faqat OMMAVIY viktorinalari (shaxsiylari server tomonidan chiqarilmaydi)
  const otherUserId = !isMe && u?._id ? String(u._id) : "";
  const otherQuizzesQuery = useQuery({
    queryKey: ["userPublicQuizzes", otherUserId],
    queryFn: () => getPublicQuizGames({ host: otherUserId }),
    enabled: Boolean(otherUserId),
    staleTime: 1000 * 60 * 2,
  });
  // Ikkinchi himoya: faqat shu profil egasining ommaviy viktorinalari qoladi
  const otherPublicQuizzes = (otherQuizzesQuery.data?.games || []).filter((q) => {
    if (q.isPublic === false) return false;
    const ownerId = q.author?._id ?? q.host?._id ?? q.host;
    return ownerId != null && String(ownerId) === otherUserId;
  });
  const [startingQuizId, setStartingQuizId] = useState(null);
  const [confirmDeleteModal, setConfirmDeleteModal] = useState(null); // { type: 'quiz' | 'baraban', id, title }

  const toggleVisibilityMutation = useMutation({
    mutationFn: ({ quizId, nextPublic }) =>
      toggleQuizVisibility(quizId, nextPublic),
    onSuccess: (res) => {
      const isNowPublic = res?.quiz?.isPublic !== false;
      queryClient.invalidateQueries({ queryKey: ["myQuizGames"] });
      queryClient.invalidateQueries({ queryKey: ["publicQuizzes"] });
      toast.success(
        isNowPublic
          ? "Viktorina ommaviy qilindi!"
          : "Viktorina shaxsiy qilindi!",
      );
    },
    onError: (err) => {
      toast.error(err.message || "Holatni o'zgartirishda xatolik yuz berdi");
    },
  });

  // LocalStorage dan Baraban o'yinlarini yuklash
  const [barabanGames, setBarabanGames] = useState(() =>
    isMe ? loadSavedBarabanGames() : [],
  );

  const handleDeleteBaraban = (gameId, title) => {
    setConfirmDeleteModal({
      type: "baraban",
      id: gameId,
      title: title || "Baraban o'yini",
    });
  };

  const handleStartLiveQuiz = async (quizId) => {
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

  const handleDeleteQuiz = (quizId, title) => {
    setConfirmDeleteModal({
      type: "quiz",
      id: quizId,
      title: title || "Viktorina",
    });
  };

  const executeConfirmDelete = async () => {
    if (!confirmDeleteModal) return;
    const { type, id } = confirmDeleteModal;
    setConfirmDeleteModal(null);

    if (type === "baraban") {
      try {
        removeStorageKeys([getBarabanStorageKey(id)]);
        // Faol (oxirgi ochilgan) o'yin shu bo'lsa — u ham o'chiriladi, aks holda qayta ko'rinadi
        const active = parseStoredJson(localStorage.getItem(ACTIVE_BARABAN_KEY), null);
        if (active && String(active.id) === String(id)) {
          removeStorageKeys([ACTIVE_BARABAN_KEY]);
        }
        const updated = barabanGames.filter((g) => g.id !== id);
        localStorage.setItem(BARABAN_LIST_KEY, JSON.stringify(updated));
        setBarabanGames(updated);
        toast.success("Baraban o'yini o'chirildi!");
      } catch {
        toast.error("O'chirishda xatolik yuz berdi");
      }
    } else if (type === "quiz") {
      try {
        await deleteQuizGame(id);
        myQuizzesQuery.refetch();
        queryClient.invalidateQueries({ queryKey: ["publicQuizzes"] });
        toast.success("Viktorina muvaffaqiyatli o'chirildi!");
      } catch (err) {
        toast.error(err.message || "O'chirishda xatolik");
      }
    }
  };

  // Scroll qilinganda markazdagi rasmni aniqlash
  const handlePhotoScroll = () => {
    if (!photoContainerRef.current) return;
    setActivePhotoIndex(
      findCenteredChildIndex(photoContainerRef.current, ".profile-img-btn"),
    );
  };

  useEffect(() => {
    if (isPhotoModalOpen) {
      const idx = DEFAULT_AVATAR_IMAGES.findIndex(
        (img) => img === editProfilePic,
      );
      if (idx !== -1) {
        requestAnimationFrame(() => {
          setActivePhotoIndex(idx);
          if (photoContainerRef.current) {
            const buttons =
              photoContainerRef.current.querySelectorAll(".profile-img-btn");
            if (buttons[idx]) {
              buttons[idx].scrollIntoView({
                behavior: "auto",
                inline: "center",
                block: "nearest",
              });
            }
          }
        });
      } else {
        requestAnimationFrame(() => {
          handlePhotoScroll();
        });
      }
    }
  }, [isPhotoModalOpen, editProfilePic]);

  const studyLabel = findStudyRole(u?.studyPlace)?.profileLabel;
  const studyCourse = u?.studyPlace !== "ustoz" && u?.course ? ` (${u.course})` : "";

  const profileData = {
    // Ism o'rniga hech qachon username ko'rsatilmaydi — username alohida (@handle) chiqadi
    name: `${u?.firstName || ""} ${u?.lastName || ""}`.trim() || "Foydalanuvchi",
    isPro: Boolean(u?.isPro),
    // Faqat serverdan kelgan haqiqiy username (URL dagi matn ishlatilmaydi)
    username: u?.username || "",
    profilePic: formatAvatarUrl(u?.profilePic),
    bio: u?.bio,
    study: studyLabel ? studyLabel + studyCourse : "",
    // Daraja va o'rin serverda hisoblanadi (reytinglar sahifasi bilan bir xil jadval)
    level: u?.level || "",
  };

  const createdGamesCount = isMe
    ? myQuizzesQuery.data && myQuizzes.length + barabanGames.length
    : u?.createdGamesCount;

  // Profilni tahrirlash mutatsiyasi
  const updateProfileMutation = useMutation({
    mutationFn: (data) => updateProfile(data),
    onSuccess: (res) => {
      if (res?.user) {
        queryClient.invalidateQueries({ queryKey: ["userProfile"] });
        queryClient.invalidateQueries({ queryKey: ["otherUserProfile"] });
        updateStoredAuthUserFields((existingUser) => ({
          ...existingUser,
          ...res.user,
        }));
      }
      setIsEditModalOpen(false);
      toast.success("Profil muvaffaqiyatli yangilandi!");
    },
    onError: (err) => {
      toast.error(err.message || "Profilni saqlashda xatolik yuz berdi.");
    },
  });

  // Real vaqtda username mavjudligini tekshirish
  useEffect(() => {
    if (!isEditModalOpen) return;

    const trimmed = editUsername.replace(/^@/, "").trim().toLowerCase();
    const currentClean = (profileData.username || "")
      .replace(/^@/, "")
      .trim()
      .toLowerCase();

    if (!trimmed) {
      setUsernameStatus({ loading: false, available: null, message: "" });
      return;
    }

    if (trimmed.length < 3) {
      setUsernameStatus({
        loading: false,
        available: false,
        message: "Username kamida 3 ta belgidan iborat bo'lishi kerak",
      });
      return;
    }

    const validRegex = /^[a-z0-9_]{3,30}$/;
    if (!validRegex.test(trimmed)) {
      setUsernameStatus({
        loading: false,
        available: false,
        message: "Faqat lotin harflari, raqamlar va pastki chiziq (_) mumkin",
      });
      return;
    }

    if (currentClean && trimmed === currentClean) {
      setUsernameStatus({
        loading: false,
        available: true,
        message: "Bu sizning joriy usernameyingiz",
      });
      return;
    }

    setUsernameStatus({
      loading: true,
      available: null,
      message: "Tekshirilmoqda...",
    });

    const timer = setTimeout(async () => {
      try {
        const res = await checkUsernameAvailability(trimmed);
        if (res.available) {
          setUsernameStatus({
            loading: false,
            available: true,
            message: "Username bo'sh va mavjud",
          });
        } else {
          setUsernameStatus({
            loading: false,
            available: false,
            message: res.message || "Bu band",
          });
        }
      } catch (err) {
        setUsernameStatus({
          loading: false,
          available: false,
          message: err?.message || "Bu band",
        });
      }
    }, USERNAME_DEBOUNCE_MS);

    return () => clearTimeout(timer);
  }, [editUsername, isEditModalOpen, profileData.username]);

  const handleOpenEdit = () => {
    if (!isMe) return;
    const parts = (profileData.name || "").split(" ");
    setEditName(parts[0] || "");
    setEditLastName(parts.slice(1).join(" ") || "");
    const cleanCurrent = (profileData.username || "").replace(/^@/, "");
    setEditUsername(cleanCurrent === PLACEHOLDER_USERNAME ? "" : cleanCurrent);
    setUsernameStatus({ loading: false, available: null, message: "" });
    setEditBio(profileData.bio || "");
    setEditStudyPlace(u?.studyPlace || "");
    // Ro'yxatda yo'q eski qiymat bo'sh ko'rinadi
    setEditCourse(findStudyRole(u?.studyPlace)?.courses.includes(u?.course) ? u.course : "");
    setEditProfilePic(
      profileData.profilePic || DEFAULT_AVATAR_IMAGES[0] || userPic,
    );
    setIsEditModalOpen(true);
  };

  const handleSaveProfile = (e) => {
    e.preventDefault();
    if (!editName.trim()) {
      toast.warning("Iltimos, ismingizni kiriting!");
      return;
    }

    const trimmedUsername = editUsername.replace(/^@/, "").trim().toLowerCase();
    if (trimmedUsername) {
      if (trimmedUsername.length < 3) {
        toast.warning("Username kamida 3 ta belgidan iborat bo'lishi kerak!");
        return;
      }
      if (usernameStatus.available === false) {
        toast.error("Bu username band! Iltimos, boshqa username tanlang.");
        return;
      }
    }

    if (editRole?.courses.length && !editCourse) {
      toast.warning(`${editRole.courseLabel}ingizni tanlang!`);
      return;
    }

    updateProfileMutation.mutate({
      firstName: editName.trim(),
      lastName: editLastName.trim(),
      username: trimmedUsername,
      bio: editBio.trim(),
      studyPlace: editStudyPlace,
      course: editCourse,
      profilePic: editProfilePic,
    });
  };

  const handleLogout = async () => {
    if (isLoggingOut) return;
    setIsLoggingOut(true);
    // Yo'ldagi /me so'rovlari natijasi sessiyani qayta tiklamasligi uchun bekor qilinadi
    await queryClient.cancelQueries();
    await logout();
    queryClient.clear();
    toast.info("Tizimdan chiqdingiz.");
    navigate("/login");
  };

  const profileStats = [
    {
      title: "Yaratilgan o'yinlar",
      value: formatStat(createdGamesCount, (n) => `${n} ta`),
      Icon: TbDeviceGamepad2,
      tile: "violet",
    },
    {
      title: "To'plangan XP",
      value: formatStat(u?.xp, (n) => `${n.toLocaleString("uz-UZ")} XP`),
      Icon: TbFlame,
      tile: "orange",
    },
    {
      title: "Reytingdagi o'rni",
      value: formatStat(u?.rank, (n) => `${n}-o'rin`),
      Icon: TbTrophy,
      tile: "green",
    },
  ];

  // Profil yuklanmaguncha yoki topilmasa soxta ma'lumot ko'rsatmaymiz
  if (!u) {
    const unavailable = isUnavailable(profileQuery);
    if (profileQuery.isPending && !unavailable) {
      return <PageLoader variant="profile" instant />;
    }

    const notFound = !unavailable || profileQuery.error?.status === 404;
    return (
      <div className="ui-page">
        <EmptyState
          sticker="thinking"
          title={notFound ? "Foydalanuvchi topilmadi" : "Profilni yuklab bo'lmadi"}
          description={
            notFound
              ? `@${cleanUsername} nomli foydalanuvchi yo'q yoki username o'zgartirilgan.`
              : "Server bilan bog'lanishda xatolik yuz berdi. Birozdan so'ng qayta urinib ko'ring."
          }
          action={
            <>
              {!notFound && (
                <RetryButton
                  query={profileQuery}
                  onRetry={isMe ? reloadMyProfile : () => otherProfileQuery.refetch()}
                />
              )}
              <button
                type="button"
                className={`ui-btn ${notFound ? "ui-btn--primary" : "ui-btn--ghost"}`}
                onClick={() => navigate("/reytinglar")}
              >
                Reytinglarga o'tish
              </button>
              <button type="button" className="ui-btn ui-btn--ghost" onClick={() => navigate("/")}>
                Bosh sahifa
              </button>
            </>
          }
        />
      </div>
    );
  }

  const handleShareProfile = () => {
    navigator.clipboard
      .writeText(window.location.href)
      .then(() => toast.success("Profil havolasi nusxalandi!"))
      .catch(() => toast.error("Havolani nusxalab bo'lmadi"));
  };

  const renderMissingQuizzes = (query, onRetry) =>
    isUnavailable(query) ? (
      <EmptyState
        tone="danger"
        sticker="thinking"
        title="Viktorinalarni yuklab bo'lmadi"
        description="Server bilan aloqa uzildi. Internetni tekshirib, qayta urinib ko'ring."
        action={<RetryButton query={query} onRetry={onRetry} />}
      />
    ) : (
      <QuizGridSkeleton count={3} />
    );

  const renderOtherQuizzes = () => {
    if (!otherQuizzesQuery.data) {
      return renderMissingQuizzes(otherQuizzesQuery, () => otherQuizzesQuery.refetch());
    }
    if (otherPublicQuizzes.length === 0) {
      return (
        <EmptyState
          sticker="thinking"
          title="Ommaviy viktorinalar yo'q"
          description="Bu foydalanuvchi hali ommaviy viktorina joylamagan."
        />
      );
    }
    return (
      <QuizGrid>
        {otherPublicQuizzes.map((quiz) => (
          <QuizCard
            key={quiz._id}
            gameMode={quiz.gameMode}
            title={quiz.title}
            description={quiz.description}
            playCount={quiz.playCount}
            date={quiz.createdAt}
            questionCount={quiz.questionCount}
          >
            <StartQuizButton isStarting={startingQuizId === quiz._id} onStart={() => handleStartLiveQuiz(quiz._id)} />
          </QuizCard>
        ))}
      </QuizGrid>
    );
  };

  const renderMyQuiz = (quiz) => {
    const isPublic = quiz.isPublic !== false;
    const resumeSessionId = activeSession?.quizId === String(quiz._id) ? activeSession.sessionId : null;
    return (
      <QuizCard
        key={quiz._id}
        gameMode={quiz.gameMode}
        title={quiz.title}
        description={quiz.description}
        playCount={quiz.playCount}
        date={quiz.createdAt}
        questionCount={quiz.questionCount}
        menu={
          <QuizMenu
            title={quiz.title}
            isPublic={isPublic}
            isBusy={toggleVisibilityMutation.isPending}
            onEdit={() => navigate(`/quiz/builder/${quiz._id}`)}
            onToggleVisibility={() => toggleVisibilityMutation.mutate({ quizId: quiz._id, nextPublic: !isPublic })}
            onDelete={() => handleDeleteQuiz(quiz._id, quiz.title)}
          />
        }
        meta={
          <QuizMeta
            tone={isPublic ? "success" : undefined}
            icon={isPublic ? <TbWorld aria-hidden="true" /> : <TbLock aria-hidden="true" />}
          >
            {isPublic ? "Ommaviy" : "Ommaviy emas"}
          </QuizMeta>
        }
      >
        <StartQuizButton
          isStarting={startingQuizId === quiz._id}
          isResume={Boolean(resumeSessionId)}
          onStart={() =>
            resumeSessionId ? navigate(`/quiz/host/${resumeSessionId}`) : handleStartLiveQuiz(quiz._id)
          }
        />
      </QuizCard>
    );
  };

  const renderMyQuizzes = () => {
    if (!myQuizzesQuery.data) return renderMissingQuizzes(myQuizzesQuery, reloadMyProfile);
    if (myQuizzes.length === 0) {
      return (
        <EmptyState
          sticker="stepCreate"
          title="Birinchi viktorinangizni tuzing"
          description="Savollarni o'zingiz yozing yoki AI'dan so'rang, keyin sinfingiz bilan jonli o'ynang."
          action={
            <button type="button" className="ui-btn ui-btn--primary" onClick={() => navigate("/quiz/builder")}>
              <TbPlus aria-hidden="true" />
              Viktorina yaratish
            </button>
          }
        />
      );
    }
    return <QuizGrid>{myQuizzes.map(renderMyQuiz)}</QuizGrid>;
  };

  const renderBaraban = (game) => {
    const title = game.title || DEFAULT_BARABAN_TITLE;
    return (
      <QuizCard
        key={game.id}
        gameMode="baraban"
        title={title}
        description={game.questionsCount > 0 ? "" : "Faqat ismlar bilan tasodifiy tanlash"}
        stat={<QuizMeta icon={<TbUsers aria-hidden="true" />}>{game.namesCount || 0} ta ism</QuizMeta>}
        date={game.updatedAt}
        questionCount={game.questionsCount}
      >
        <StartQuizButton label="O'ynash" onStart={() => navigate(`/oyinlar/baraban/play/${game.id}`)} />
        <button
          type="button"
          className="ui-icon-btn"
          onClick={() => navigate(`/oyinlar/baraban/create?id=${game.id}`)}
          title="Tahrirlash"
          aria-label={`${title} o'yinini tahrirlash`}
        >
          <TbPencil aria-hidden="true" />
        </button>
        <button
          type="button"
          className="ui-icon-btn ui-icon-btn--danger"
          onClick={() => handleDeleteBaraban(game.id, game.title)}
          title="O'chirish"
          aria-label={`${title} o'yinini o'chirish`}
        >
          <TbTrash aria-hidden="true" />
        </button>
      </QuizCard>
    );
  };

  return (
    <div className="ui-page profile-page">
      {isMe && isUnavailable(myProfileQuery) && (
        <Banner
          role="status"
          icon={<TbCloudOff />}
          action={<RetryButton query={myProfileQuery} onRetry={reloadMyProfile} />}
        >
          Ma'lumotlarni yangilab bo'lmadi, oxirgi saqlangan holat ko'rsatilmoqda.
        </Banner>
      )}

      <section className="profile-card">
        <div
          className="profile-avatar"
          onClick={isMe ? handleOpenEdit : undefined}
          style={{ cursor: isMe ? "pointer" : "default" }}
          title={isMe ? "Profil rasmini almashtirish" : profileData.name}
        >
          <img
            src={profileData.profilePic || userPic}
            alt="Profil rasmi"
            onError={(e) => {
              e.target.src = userPic;
            }}
          />
        </div>

        <div className="profile-details">
          <h1 className="profile-fullname">
            {profileData.name}
            {profileData.isPro && <ProBadge />}
          </h1>
          {profileData.username && <span className="profile-handle">@{profileData.username}</span>}
          <div className="profile-chips">
            {profileData.level && (
              <span className="profile-chip">
                <TbAward aria-hidden="true" /> {profileData.level}
              </span>
            )}
            {profileData.study && (
              <span className="profile-chip">
                <TbSchool aria-hidden="true" /> {profileData.study}
              </span>
            )}
          </div>
          {profileData.bio && <p className="profile-bio">{profileData.bio}</p>}
        </div>

        <div className="profile-actions">
          {isMe ? (
            <>
              <button type="button" className="ui-btn ui-btn--soft" onClick={() => navigate("/pro")}>
                <TbDiamond aria-hidden="true" />
                {profileData.isPro ? "Pro obunam" : "Pro olish"}
              </button>
              <button type="button" className="ui-btn ui-btn--ghost" onClick={handleOpenEdit}>
                <TbPencil aria-hidden="true" />
                Tahrirlash
              </button>
              <button
                type="button"
                className="ui-btn ui-btn--danger-soft"
                onClick={() => setIsLogoutConfirmOpen(true)}
              >
                <TbLogout aria-hidden="true" />
                Chiqish
              </button>
            </>
          ) : (
            <button type="button" className="ui-btn ui-btn--ghost" onClick={handleShareProfile}>
              <TbShare aria-hidden="true" />
              Ulashish
            </button>
          )}
        </div>
      </section>

      <dl className="profile-stats">
        {profileStats.map(({ title, value, Icon, tile }) => (
          <div className="profile-stat" key={title}>
            <span className={`ui-tile ui-tile--${tile}`} aria-hidden="true">
              <Icon />
            </span>
            <div>
              <dt>{title}</dt>
              <dd>{value}</dd>
            </div>
          </div>
        ))}
      </dl>

      {!isMe && (
        <section className="profile-section">
          <SectionHeader icon={<TbListCheck />} title="Ommaviy viktorinalar" />
          {renderOtherQuizzes()}
        </section>
      )}

      {isMe && (
        <SegmentedControl block options={PROFILE_TABS} value={activeTab} onChange={setActiveTab} label="Profil bo'limlari" />
      )}

      {isMe && activeTab === "quizzes" && (
        <>
          <section className="profile-section">
            <SectionHeader
              icon={<TbListCheck />}
              title="Viktorinalar"
              count={myQuizzes.length || null}
              action={
                myQuizzes.length > 0 && (
                  <button type="button" className="ui-btn ui-btn--soft" onClick={() => navigate("/quiz/builder")}>
                    <TbPlus aria-hidden="true" />
                    Yaratish
                  </button>
                )
              }
            />
            {renderMyQuizzes()}
          </section>

          <section className="profile-section">
            <SectionHeader
              icon={<TbWheel />}
              tone="orange"
              title="Baraban"
              count={barabanGames.length || null}
              action={
                barabanGames.length > 0 && (
                  <button
                    type="button"
                    className="ui-btn ui-btn--soft"
                    onClick={() => navigate("/oyinlar/baraban/create")}
                  >
                    <TbPlus aria-hidden="true" />
                    Yaratish
                  </button>
                )
              }
            />
            {barabanGames.length > 0 ? (
              <QuizGrid>{barabanGames.map(renderBaraban)}</QuizGrid>
            ) : (
              <EmptyState
                sticker="wheel"
                title="Hali baraban yaratmagansiz"
                description="Ismlarni kiriting va navbatdagi o'quvchini tasodifiy tanlang."
                action={
                  <button
                    type="button"
                    className="ui-btn ui-btn--primary"
                    onClick={() => navigate("/oyinlar/baraban/create")}
                  >
                    <TbPlus aria-hidden="true" />
                    Baraban yaratish
                  </button>
                }
              />
            )}
          </section>
        </>
      )}

      {isMe && activeTab === "results" && <GameHistory />}

      {isMe && activeTab === "saved" && (
        <EmptyState
          sticker="toolkit"
          title="Saqlangan materiallar yo'q"
          description="Sizga yoqqan test yoki o'yinlarni saqlab qo'ying, ular shu yerda ko'rinadi."
        />
      )}

      {/* EDIT PROFILE MODAL (Faqat o'z profili uchun) */}
      {isMe && (
        <ModalOverlay
          isOpen={isEditModalOpen}
          onClose={() => setIsEditModalOpen(false)}
          className="edit-profile-modal-overlay"
        >
          <div className="edit-modal">
            <div className="edit-modal-header">
              <button
                type="button"
                className="ui-icon-btn"
                aria-label="Yopish"
                onClick={() => setIsEditModalOpen(false)}
              >
                <TbArrowLeft />
              </button>
              <h3>Profilni tahrirlash</h3>
              <button
                type="submit"
                form="edit-profile-form"
                className="ui-icon-btn"
                title="Saqlash"
                aria-label="Saqlash"
                disabled={
                  updateProfileMutation.isPending ||
                  usernameStatus.available === false ||
                  usernameStatus.loading
                }
              >
                {updateProfileMutation.isPending ? (
                  <span className="ui-spinner" />
                ) : (
                  <TbCheck />
                )}
              </button>
            </div>

            <form
              id="edit-profile-form"
              onSubmit={handleSaveProfile}
              className="edit-profile-form"
            >
              <div className="edit-avatar-section">
                <div
                  className="profil-set-img"
                  onClick={() => setIsPhotoModalOpen(true)}
                  title="Profil rasmini almashtirish"
                >
                  <img src={editProfilePic || userPic} alt="Profil rasmi" />
                  <button
                    type="button"
                    className="profil-set-img-badge"
                    onClick={(e) => {
                      e.stopPropagation();
                      setIsPhotoModalOpen(true);
                    }}
                    title="Rasmni tanlash"
                  >
                    <TbCameraPlus />
                  </button>
                </div>
                <button
                  type="button"
                  className="ui-btn ui-btn--soft"
                  onClick={() => setIsPhotoModalOpen(true)}
                >
                  Rasmni o'zgartirish
                </button>
              </div>

              <div className="form-field">
                <label>Ism</label>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  placeholder="Ismingizni kiriting..."
                  required
                />

                <label>Familiya (ixtiyoriy)</label>
                <input
                  type="text"
                  value={editLastName}
                  onChange={(e) => setEditLastName(e.target.value)}
                  placeholder="Familiyangizni kiriting..."
                />
              </div>

              <div className="form-field">
                <label>Foydalanuvchi nomi (Username)</label>
                <div className="username-input-wrapper">
                  <span className="username-prefix">@</span>
                  <input
                    type="text"
                    value={editUsername}
                    onChange={(e) =>
                      setEditUsername(
                        e.target.value.replace(/^@/, "").replace(/\s+/g, ""),
                      )
                    }
                    placeholder="foydalanuvchi_nomi"
                    maxLength={30}
                    className={`username-input ${
                      usernameStatus.available === true
                        ? "is-valid"
                        : usernameStatus.available === false
                          ? "is-invalid"
                          : ""
                    }`}
                  />
                  {usernameStatus.loading && (
                    <span className="username-spinner" />
                  )}
                </div>

                {usernameStatus.message && (
                  <div
                    className={`username-status-hint ${
                      usernameStatus.available === true
                        ? "hint-success"
                        : usernameStatus.available === false
                          ? "hint-error"
                          : "hint-loading"
                    }`}
                  >
                    {usernameStatus.available === true && <TbCheck />}
                    {usernameStatus.available === false && <TbX />}
                    <span>{usernameStatus.message}</span>
                  </div>
                )}
              </div>

              <div className="form-field">
                <label htmlFor="edit-role">Siz kimsiz?</label>
                <select
                  id="edit-role"
                  value={editStudyPlace}
                  onChange={(e) => {
                    setEditStudyPlace(e.target.value);
                    setEditCourse("");
                  }}
                >
                  {STUDY_ROLES.map((role) => (
                    <option key={role.value} value={role.value}>
                      {role.label}
                    </option>
                  ))}
                </select>

                {editRole?.courses.length > 0 && (
                  <>
                    <label htmlFor="edit-course">{editRole.courseLabel}</label>
                    <select id="edit-course" value={editCourse} onChange={(e) => setEditCourse(e.target.value)}>
                      <option value="" disabled>
                        Tanlang...
                      </option>
                      {editRole.courses.map((item) => (
                        <option key={item} value={item}>
                          {item}
                        </option>
                      ))}
                    </select>
                  </>
                )}
              </div>

              <div className="form-field">
                <label>Foydalanuvchi ma'lumoti (Bio)</label>
                <textarea
                  value={editBio}
                  onChange={(e) => setEditBio(e.target.value)}
                  placeholder="O'zingiz haqingizda qisqacha ma'lumot..."
                  rows={3}
                />
              </div>

            </form>
          </div>
        </ModalOverlay>
      )}

      {/* PROFIL RASMINI TANLASH MODALI */}
      {isMe && (
        <ModalOverlay
          isOpen={isPhotoModalOpen}
          onClose={() => setIsPhotoModalOpen(false)}
          className="photo-carousel-modal-overlay"
        >
          <div className="profile-carousel-container">
            <div className="profile-carousel-header">
              <h3>Profil rasmini tanlang</h3>
              <button
                type="button"
                className="ui-icon-btn"
                aria-label="Yopish"
                onClick={() => setIsPhotoModalOpen(false)}
              >
                <TbX />
              </button>
            </div>

            <div className="profile-carousel-wrapper">
              <div
                className="profile-all-img"
                ref={photoContainerRef}
                onScroll={handlePhotoScroll}
              >
                {DEFAULT_AVATAR_IMAGES.map((image, index) => {
                  const isActive = index === activePhotoIndex;
                  const isSelected = editProfilePic === image;
                  return (
                    <button
                      key={image}
                      type="button"
                      className={`profile-img-btn ${isActive ? "active-profile" : ""} ${isSelected ? "selected-profile" : ""}`}
                      onClick={() => {
                        setEditProfilePic(image);
                        setIsPhotoModalOpen(false);
                      }}
                    >
                      <img src={image} alt={`Profil rasmi ${index + 1}`} />
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </ModalOverlay>
      )}

      <ConfirmDialog
        open={isMe && Boolean(confirmDeleteModal)}
        title="O'chirishni tasdiqlang"
        tone="danger"
        confirmLabel="Ha, o'chirish"
        onClose={() => setConfirmDeleteModal(null)}
        onConfirm={executeConfirmDelete}
      >
        <strong>{confirmDeleteModal?.title}</strong> o'yini o'chiriladi. Bu amalni ortga qaytarib bo'lmaydi.
      </ConfirmDialog>

      <ConfirmDialog
        open={isMe && isLogoutConfirmOpen}
        title="Tizimdan chiqasizmi?"
        tone="danger"
        confirmLabel="Ha, chiqish"
        busy={isLoggingOut}
        onClose={() => setIsLogoutConfirmOpen(false)}
        onConfirm={handleLogout}
      >
        Hisobingizga qaytish uchun yana tizimga kirishingiz kerak bo'ladi.
      </ConfirmDialog>
    </div>
  );
}

export default Profil;
