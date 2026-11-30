import { useState, useRef, useEffect, useMemo } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  FaBook,
  FaEdit,
  FaSignOutAlt,
  FaAward,
  FaFire,
  FaCheckCircle,
} from "react-icons/fa";
import {
  IoExtensionPuzzleOutline,
  IoBookmarkOutline,
  IoClose,
  IoArrowBack,
  IoCheckmark,
  IoShareSocialOutline,
} from "react-icons/io5";
import { MdAddAPhoto, MdOutlineAutoStories, MdSchool } from "react-icons/md";
import { GoTrophy } from "react-icons/go";
import {
  Calendar,
  CircleCheck,
  ClipboardList,
  Disc3,
  Eye,
  Gamepad2,
  Layers,
  ListChecks,
  Loader2,
  Pencil,
  Play,
  Plus,
  Trash2,
  Users,
  Zap,
} from "lucide-react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "react-toastify";
import ModalOverlay from "../../components/ModalOverlay";
import "./profil.css";

import {
  getUserProfile,
  getUserProfileById,
  updateProfile,
  checkUsernameAvailability,
} from "../../api/userApi.js";
import { logout } from "../../api/authApi.js";
import { getRatings } from "../../api/ratingApi.js";
import {
  getMyQuizGames,
  createGameSession,
  deleteQuizGame,
} from "../../api/quizApi.js";
import {
  getAuthToken,
  getStoredAuthUser,
  updateStoredAuthUserFields,
} from "../../utils/authSession.js";
import {
  getMigratedStorageItem,
  migrateStoragePrefix,
  parseStoredJson,
  removeStorageKeys,
} from "../../utils/storageMigration.js";

import userPic from "../../assets/user.jpg";
import coverCosmicWaves from "../../assets/images/cover_cosmic_waves_1795791495161.jpg";
import coverLibraryDusk from "../../assets/images/cover_library_dusk_1795791495760.jpg";
import coverIndigoPeaks from "../../assets/images/cover_indigo_peaks_1795791496631.jpg";
import coverStudioPrisms from "../../assets/images/cover_studio_prisms_1795791497263.jpg";

const COVER_BANNERS = [
  {
    id: "cosmic-waves",
    label: "Koinot to'lqinlari",
    src: coverCosmicWaves,
  },
  {
    id: "library-dusk",
    label: "Tungi kutubxona",
    src: coverLibraryDusk,
  },
  {
    id: "indigo-peaks",
    label: "Tog' ufq chizig'i",
    src: coverIndigoPeaks,
  },
  {
    id: "studio-prisms",
    label: "Geometrik prizmalar",
    src: coverStudioPrisms,
  },
];

const DEFAULT_COVER_ID = "cosmic-waves";

const resolveCoverBanner = (coverId) => {
  return COVER_BANNERS.find((item) => item.id === coverId) || COVER_BANNERS[0];
};

const SAFE_IMAGE_DATA_URL_RE =
  /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i;

const formatAvatarUrl = (pic) => {
  if (!pic || typeof pic !== "string") return userPic;
  const trimmed = pic.trim();
  if (!trimmed) return userPic;
  if (
    trimmed.startsWith("http://") ||
    trimmed.startsWith("https://") ||
    SAFE_IMAGE_DATA_URL_RE.test(trimmed)
  ) {
    return trimmed;
  }
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    return trimmed;
  }
  return userPic;
};

const images = Object.values(
  import.meta.glob("../../assets/user/*.{png,jpg,jpeg,webp}", {
    eager: true,
    import: "default",
  }),
);

function Profil() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { username: rawUsername } = useParams();

  // URL dagi username ni tozalash (masalan "/@akbar" -> "akbar")
  const cleanUsername = useMemo(() => {
    return rawUsername ? rawUsername.replace(/^@/, "").trim() : "";
  }, [rawUsername]);

  // Joriy login qilgan foydalanuvchi
  const currentLoggedUser = useMemo(() => {
    return getStoredAuthUser({}) || {};
  }, []);

  // Profil egasi menmanmi yoki boshqa foydalanuvchimi?
  const isMe = useMemo(() => {
    if (!cleanUsername || cleanUsername === "me") return true;
    const myTg = currentLoggedUser?.telegramUsername;
    const myUsername = currentLoggedUser?.username;
    const myId = currentLoggedUser?._id || currentLoggedUser?.id;

    if (myId && String(myId) === cleanUsername) return true;
    if (
      myUsername &&
      myUsername !== "user" &&
      myUsername.toLowerCase() === cleanUsername.toLowerCase()
    ) {
      return true;
    }
    if (
      myTg &&
      myTg !== "user" &&
      myTg.toLowerCase() === cleanUsername.toLowerCase()
    ) {
      return true;
    }

    return false;
  }, [cleanUsername, currentLoggedUser]);

  const [activeTab, setActiveTab] = useState("quizzes"); // 'quizzes' | 'books' | 'saved'
  const effectiveTab = isMe ? activeTab : "books";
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
  const [editProfilePic, setEditProfilePic] = useState("");
  const [editCoverImage, setEditCoverImage] = useState(DEFAULT_COVER_ID);

  // Profil rasmini tanlash modali
  const [isPhotoModalOpen, setIsPhotoModalOpen] = useState(false);
  const [activePhotoIndex, setActivePhotoIndex] = useState(0);
  const photoContainerRef = useRef(null);

  // 1. TanStack Query: O'zining profilini olish (agar isMe bo'lsa)
  const { data: myProfileResponse } = useQuery({
    queryKey: ["userProfile"],
    queryFn: getUserProfile,
    enabled: isMe,
    staleTime: 1000 * 60 * 5,
  });

  // 2. TanStack Query: Boshqa foydalanuvchi profilini olish (agar !isMe bo'lsa)
  const { data: otherProfileResponse } = useQuery({
    queryKey: ["otherUserProfile", cleanUsername],
    queryFn: () => getUserProfileById(cleanUsername),
    enabled: !isMe && Boolean(cleanUsername),
    staleTime: 1000 * 60 * 2,
  });

  // Faol foydalanuvchi ob'ekti
  const u = isMe ? myProfileResponse?.user : otherProfileResponse?.user;

  // TanStack Query orqali barcha foydalanuvchilar reytingini olish (real rank uchun)
  const { data: ratingsResponse } = useQuery({
    queryKey: ["ratings", "all"],
    queryFn: () => getRatings({ timeframe: "all" }),
    staleTime: 1000 * 60 * 2,
  });

  // TanStack Query orqali foydalanuvchining viktorinalari (faqat o'ziniki bo'lsa)
  const { data: myQuizzesResponse, refetch: refetchQuizzes } = useQuery({
    queryKey: ["myQuizGames"],
    queryFn: getMyQuizGames,
    enabled: isMe && Boolean(getAuthToken() || myProfileResponse?.user?._id),
    staleTime: 1000 * 60 * 2,
  });

  const myQuizzes = isMe ? myQuizzesResponse?.games || [] : [];
  const [startingQuizId, setStartingQuizId] = useState(null);
  const [confirmDeleteModal, setConfirmDeleteModal] = useState(null); // { type: 'quiz' | 'baraban', id, title }

  // LocalStorage dan Baraban o'yinlarini yuklash
  const [barabanGames, setBarabanGames] = useState(() => {
    if (!isMe) return [];
    try {
      migrateStoragePrefix("ziyo_baraban_", "hatify_baraban_");
      const rawList = getMigratedStorageItem(
        "hatify_baraban_list",
        "ziyo_baraban_list",
      );
      const parsedList = parseStoredJson(rawList, []);
      const savedList = Array.isArray(parsedList) ? parsedList : [];
      if (savedList.length === 0) {
        const active = getMigratedStorageItem(
          "hatify_active_baraban",
          "ziyo_active_baraban",
        );
        const parsed = parseStoredJson(active, null);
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
  });

  const handleDeleteBaraban = (gameId, title) => {
    setConfirmDeleteModal({
      type: "baraban",
      id: gameId,
      title: title || "Baraban o'yini",
    });
  };

  const handleStartLiveQuiz = async (quizId) => {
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
        removeStorageKeys([`hatify_baraban_${id}`, `ziyo_baraban_${id}`]);
        const updated = barabanGames.filter((g) => g.id !== id);
        localStorage.setItem("hatify_baraban_list", JSON.stringify(updated));
        localStorage.removeItem("ziyo_baraban_list");
        setBarabanGames(updated);
        toast.success("Baraban o'yini o'chirildi!");
      } catch {
        toast.error("O'chirishda xatolik yuz berdi");
      }
    } else if (type === "quiz") {
      try {
        await deleteQuizGame(id);
        refetchQuizzes();
        toast.success("Viktorina muvaffaqiyatli o'chirildi!");
      } catch (err) {
        toast.error(err.message || "O'chirishda xatolik");
      }
    }
  };

  // Scroll qilinganda markazdagi rasmni aniqlash
  const handlePhotoScroll = () => {
    if (!photoContainerRef.current) return;
    const container = photoContainerRef.current;
    const containerCenter = container.scrollLeft + container.offsetWidth / 2;
    const buttons = container.querySelectorAll(".profile-img-btn");
    let closestIndex = 0;
    let minDistance = Infinity;

    buttons.forEach((btn, index) => {
      const btnCenter = btn.offsetLeft + btn.offsetWidth / 2;
      const distance = Math.abs(containerCenter - btnCenter);
      if (distance < minDistance) {
        minDistance = distance;
        closestIndex = index;
      }
    });

    setActivePhotoIndex(closestIndex);
  };

  useEffect(() => {
    if (isPhotoModalOpen) {
      const idx = images.findIndex((img) => img === editProfilePic);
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

  // Foydalanuvchi to'liq ismi (Faqat shu ochilgan foydalanuvchiniki!)
  const fullName = useMemo(() => {
    if (!isMe) {
      if (u && (u.firstName || u.lastName)) {
        return `${u.firstName || ""} ${u.lastName || ""}`.trim();
      }
      if (u?.telegramUsername) {
        return `@${u.telegramUsername}`;
      }
      return cleanUsername ? `@${cleanUsername}` : "Foydalanuvchi";
    }

    // Faqat o'zimizning profilimiz bo'lsa
    if (u && (u.firstName || u.lastName)) {
      return `${u.firstName || ""} ${u.lastName || ""}`.trim();
    }
    try {
      const p = parseStoredJson(
        getMigratedStorageItem("hatify_user_profile", "ziyo_user_profile"),
        null,
      );
      if (p && p.name) return p.name;
    } catch {}
    return u?.telegramUsername || "Foydalanuvchi";
  }, [u, isMe, cleanUsername]);

  // Reytingdagi aniq o'rni
  const computedRank = useMemo(() => {
    if (u?.rank && typeof u.rank === "number" && u.rank > 0) {
      return u.rank;
    }

    const list = ratingsResponse?.ratings;
    const targetUserId =
      u?._id?.toString() || (isMe ? currentLoggedUser?._id : null);
    const targetUsername = u?.telegramUsername || cleanUsername;

    if (Array.isArray(list) && list.length > 0) {
      const idx = list.findIndex(
        (r) =>
          (targetUserId &&
            (String(r.id) === String(targetUserId) ||
              String(r._id) === String(targetUserId))) ||
          (targetUsername && r.username === targetUsername),
      );

      if (idx !== -1) return idx + 1;

      const myXp = u?.xp || 0;
      const higherCount = list.filter((r) => (r.xp || 0) > myXp).length;
      return higherCount + 1;
    }

    return 1;
  }, [ratingsResponse, u, isMe, currentLoggedUser, cleanUsername]);

  // Ta'lim muassasasi: Maktab yoki Institut
  // Foydalanuvchining ta'lim turi
  const studyPlaceType = (u?.studyPlace || "institut").toLowerCase();

  const isSchool = studyPlaceType === "maktab";
  const isTeacher = studyPlaceType === "ustoz";

  const studyLabel = isTeacher
    ? "Ustoz"
    : isSchool
      ? "Maktab o'quvchisi"
      : "Institut talabasi";

  const studyCourseText = !isTeacher && u?.course ? `(${u.course})` : "";

  const profileData = {
    name: fullName,
    username:
      u?.username ||
      u?.telegramUsername ||
      (cleanUsername.length === 24 ? "us" : cleanUsername) ||
      "user",
    profilePic: formatAvatarUrl(u?.profilePic),
    coverImage: resolveCoverBanner(u?.coverImage).id,
    coverSrc: resolveCoverBanner(u?.coverImage).src,
    bio:
      u?.bio ||
      (isMe
        ? "Kitob mutolaasi va bilimlarni oshirish yo'lidaman."
        : "Hatify platformasi foydalanuvchisi."),
    studyPlace: studyPlaceType,
    studyLabel: `${studyLabel} ${studyCourseText}`.trim(),
    course: isTeacher ? "" : u?.course || (isSchool ? "Maktab" : "1-kurs"),
    level: (u?.xp || 0) > 1000 ? "Usta 🌟" : "Bilimdon ⚡",
    rank: computedRank,
    xp: u?.xp || 0,
    readingBook: u?.readingBook?.currentPage || 0,
  };

  const createdGamesCount = isMe
    ? myQuizzes.length + barabanGames.length
    : u?.createdGamesCount || 0;

  // O'qiyotgan kitoblari ro'yxati (1 ta yoki undan ortiq)
  const readingBooks = useMemo(() => {
    let list = [];
    if (isMe) {
      try {
        const localList = getMigratedStorageItem(
          "hatify_current_reading_books",
          "ziyo_current_reading_books",
        );
        if (localList) {
          const parsed = parseStoredJson(localList, []);
          if (Array.isArray(parsed) && parsed.length > 0) {
            list = parsed.filter((b) => b && b.title);
          }
        }
      } catch {}

      // Agar multiple list bo'sh bo'lsa, eski yagona kalitni tekshiramiz
      if (list.length === 0) {
        try {
          const single = getMigratedStorageItem(
            "hatify_current_reading_book",
            "ziyo_current_reading_book",
          );
          if (single) {
            const parsed = parseStoredJson(single, null);
            if (parsed && parsed.title) {
              list = [parsed];
            }
          }
        } catch {}
      }

      // Agar hali ham bo'sh yoki kam bo'lsa, last_page_ kalitlaridan qidiramiz
      try {
        migrateStoragePrefix("ziyo_last_page_", "hatify_last_page_");
        const knownKeys = Object.keys(localStorage).filter((k) =>
          k.startsWith("hatify_last_page_"),
        );
        knownKeys.forEach((key) => {
          const bookId = key.replace("hatify_last_page_", "");
          if (!list.some((b) => b.bookId === bookId)) {
            const page = parseInt(localStorage.getItem(key), 10);
            if (page > 1) {
              list.push({
                bookId,
                title: bookId.replace(/-/g, " "),
                author: "Muallif",
                img: "/booksimg/O'tgan-kunlar.jpg",
                pages: 100,
                currentPage: page,
                updatedAt: new Date().toISOString(),
              });
            }
          }
        });
      } catch {}
    }

    // Backenddan kelgan readingBook yoki readingBooks bo'lsa
    if (Array.isArray(u?.readingBooks) && u.readingBooks.length > 0) {
      u.readingBooks.forEach((rb) => {
        if (!list.some((b) => b.bookId === rb.bookId)) {
          list.push(rb);
        }
      });
    } else if (u?.readingBook && u.readingBook.bookId) {
      if (!list.some((b) => b.bookId === u.readingBook.bookId)) {
        list.push(u.readingBook);
      }
    }

    return list;
  }, [u, isMe]);

  // O'qib bo'lingan kitoblar ("agar o'qib bo'lgan bo'lsa")
  const finishedBooks = useMemo(() => {
    let list = [];
    if (isMe) {
      try {
        const localFin = getMigratedStorageItem(
          "hatify_finished_books",
          "ziyo_finished_books",
        );
        const parsedFin = parseStoredJson(localFin, []);
        if (Array.isArray(parsedFin)) list = parsedFin;
      } catch {}
    }

    if (Array.isArray(u?.finishedBooks) && u.finishedBooks.length > 0) {
      u.finishedBooks.forEach((fb) => {
        if (!list.some((item) => item.bookId === fb.bookId)) {
          list.push(fb);
        }
      });
    }

    return list;
  }, [u, isMe]);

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
    }, 400);

    return () => clearTimeout(timer);
  }, [editUsername, isEditModalOpen, profileData.username]);

  const handleOpenEdit = () => {
    if (!isMe) return;
    const parts = (profileData.name || "").split(" ");
    setEditName(parts[0] || "");
    setEditLastName(parts.slice(1).join(" ") || "");
    const cleanCurrent = (profileData.username || "").replace(/^@/, "");
    setEditUsername(cleanCurrent === "user" ? "" : cleanCurrent);
    setUsernameStatus({ loading: false, available: null, message: "" });
    setEditBio(profileData.bio || "");
    setEditProfilePic(profileData.profilePic || images[0] || userPic);
    setEditCoverImage(profileData.coverImage || DEFAULT_COVER_ID);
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

    updateProfileMutation.mutate({
      firstName: editName.trim(),
      lastName: editLastName.trim(),
      username: trimmedUsername,
      bio: editBio.trim(),
      profilePic: editProfilePic,
      coverImage: editCoverImage,
    });
  };

  const handleLogout = () => {
    logout();
    queryClient.clear();
    toast.info("Tizimdan chiqdingiz.");
    navigate("/login");
  };

  const profileStats = [
    {
      id: 1,
      title: "O'qilgan kitoblar",
      count: `${finishedBooks.length} ta`,
      icon: <FaBook />,
      color: "#ffffff",
      bgColor: "#5134e4",
    },
    {
      id: 2,
      title: "Yaratilgan o'yinlar",
      count: `${createdGamesCount} ta`,
      icon: <IoExtensionPuzzleOutline />,
      color: "#ffffff",
      bgColor: "#22c55e",
    },
    {
      id: 3,
      title: "To'plangan XP",
      count: `${profileData.xp.toLocaleString()} XP`,
      icon: <FaFire />,
      color: "#ffffff",
      bgColor: "#f59e0b",
    },
    {
      id: 4,
      title: "Reyting o'rni",
      count: `#${profileData.rank} o'rin`,
      icon: <GoTrophy />,
      color: "#ffffff",
      bgColor: "#6f56f2",
    },
  ];

  return (
    <div className="profile-page">
      {/* Profile Header Card */}
      <div className="profile-card">
        <div className="profile-cover-banner">
          <img
            src={profileData.coverSrc}
            alt="Profil muqovasi"
            className="profile-cover-img"
            referrerPolicy="no-referrer"
          />
          <div className="profile-cover-overlay" />
          {isMe && (
            <button
              type="button"
              className="profile-cover-edit-btn"
              onClick={handleOpenEdit}
              title="Muqovani o'zgartirish"
            >
              <MdAddAPhoto />
              <span>Muqova</span>
            </button>
          )}
        </div>

        <div className="profile-header-body">
          <div className="profile-avatar-container">
            <div
              className="profile-avatar-wrapper"
              onClick={isMe ? handleOpenEdit : undefined}
              style={{ cursor: isMe ? "pointer" : "default" }}
              title={isMe ? "Profil rasmini almashtirish" : profileData.name}
            >
              <img
                src={profileData.profilePic || userPic}
                alt="Profil rasmi"
                className="profile-avatar-img"
                onError={(e) => {
                  e.target.src = userPic;
                }}
              />
            </div>
          </div>

          <div className="profile-main-details">
            <div className="profile-user-headline">
              <div className="profile-name-group">
                <h1 className="profile-fullname">{profileData.name}</h1>
                <span className="profile-handle">@{profileData.username}</span>

                {/* DARAJA VA MAKTAB/INSTITUT NISHONLARI */}
                <div className="profile-badges-row">
                  <span className="profile-level-chip">
                    <FaAward /> {profileData.level}
                  </span>

                  <span
                    className={`profile-education-badge ${
                      isTeacher
                        ? "teacher-badge"
                        : isSchool
                          ? "school-badge"
                          : "institute-badge"
                    }`}
                  >
                    <MdSchool className="edu-icon" />
                    <span>{profileData.studyLabel}</span>
                  </span>
                </div>
              </div>

              {/* HARAKAT TUGMALARI */}
              <div className="profile-action-buttons">
                {isMe ? (
                  <>
                    <button
                      type="button"
                      className="profile-btn btn-secondary"
                      onClick={handleOpenEdit}
                    >
                      <FaEdit />
                      <span>Tahrirlash</span>
                    </button>
                    <button
                      type="button"
                      className="profile-btn btn-primary"
                      onClick={() => navigate("/oyinlar")}
                    >
                      <IoExtensionPuzzleOutline />
                      <span>O'yinlar</span>
                    </button>
                    <button
                      type="button"
                      className="profile-btn btn-logout"
                      onClick={handleLogout}
                      title="Chiqish"
                    >
                      <FaSignOutAlt />
                      <span>Chiqish</span>
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      className="profile-btn btn-secondary"
                      onClick={() => {
                        navigator.clipboard
                          .writeText(window.location.href)
                          .then(() => {
                            toast.success("Profil havolasi nusxalandi!");
                          })
                          .catch(() => {
                            toast.error("Havolani nusxalab bo'lmadi");
                          });
                      }}
                      title="Profil havolasini nusxalash"
                    >
                      <IoShareSocialOutline />
                      <span>Ulashish</span>
                    </button>
                  </>
                )}
              </div>
            </div>

            <p className="profile-bio-text">{profileData.bio}</p>
          </div>
        </div>
      </div>

      {/* Statistics Grid */}
      <div className="profile-statistics">
        {profileStats.map((item) => (
          <div className="profile-stat-card" key={item.id}>
            <div
              className="stat-icon-box"
              style={{ color: item.color, backgroundColor: item.bgColor }}
            >
              {item.icon}
            </div>
            <div className="stat-text-box">
              <p className="profile-stat-title">{item.title}</p>
              <h3 className="profile-stat-count">{item.count}</h3>
            </div>
          </div>
        ))}
      </div>

      <div className="profile-tabs-wrapper">
        <div className="profile-nav-tabs">
          {isMe && (
            <button
              type="button"
              className={`profile-tab-btn ${effectiveTab === "quizzes" ? "active" : ""}`}
              onClick={() => setActiveTab("quizzes")}
            >
              <IoExtensionPuzzleOutline />
              <span>O'yinlar</span>
              <span className="tab-count-badge">{createdGamesCount}</span>
            </button>
          )}

          <button
            type="button"
            className={`profile-tab-btn ${effectiveTab === "books" ? "active" : ""}`}
            onClick={() => setActiveTab("books")}
          >
            <FaBook />
            <span>Kitoblar</span>
            <span className="tab-count-badge">
              {readingBooks.length + finishedBooks.length}
            </span>
          </button>

          {isMe && (
            <button
              type="button"
              className={`profile-tab-btn ${effectiveTab === "saved" ? "active" : ""}`}
              onClick={() => setActiveTab("saved")}
            >
              <IoBookmarkOutline />
              <span>Saqlanganlar</span>
            </button>
          )}
        </div>
      </div>
      {effectiveTab === "books" && (
        <div>
          {readingBooks && readingBooks.length > 0 && (
            <div className="profile-reading-card-wrapper">
              <div className="profile-reading-list-header">
                <div className="profile-reading-badge">
                  <span className="reading-pulse-dot" />
                  <span>Hozir mutolaa qilinmoqda ({readingBooks.length})</span>
                </div>
              </div>

              <div className="profile-reading-grid">
                {readingBooks.map((book, idx) => {
                  const pagesTotal = book.pages || 100;
                  const curPage = book.currentPage || 1;
                  const p = Math.round((curPage / pagesTotal) * 100);
                  const percent = Math.min(Math.max(p, 1), 100);
                  const remaining = pagesTotal - curPage;

                  return (
                    <div
                      className="profile-reading-card"
                      key={book.bookId || idx}
                    >
                      <div className="profile-reading-header">
                        <span className="profile-reading-card-index">
                          #{idx + 1} Kitob
                        </span>
                        <span className="profile-reading-percent">
                          {percent}%
                        </span>
                      </div>

                      <div className="profile-reading-content">
                        <div className="profile-book-cover-wrap">
                          <img
                            src={book.img || "/booksimg/O'tgan-kunlar.jpg"}
                            alt={book.title}
                            className="profile-book-cover"
                            onError={(e) => {
                              e.target.src = "/booksimg/O'tgan-kunlar.jpg";
                            }}
                          />
                          <div
                            style={{
                              flex: 1,
                              marginLeft: "12px",
                            }}
                          >
                            <h4 className="profile-book-title">{book.title}</h4>
                            <p className="profile-book-author">{book.author}</p>
                          </div>
                        </div>

                        <div className="profile-book-details">
                          <div className="profile-page-progress-info">
                            <MdOutlineAutoStories className="profile-book-icon" />
                            <span>
                              <strong>{pagesTotal}</strong> / {curPage}-sahifaga
                              kelgan
                            </span>
                          </div>

                          <div className="profile-progress-bar-track">
                            <div
                              className="profile-progress-bar-fill"
                              style={{ width: `${percent}%` }}
                            />
                          </div>

                          <div className="profile-reading-actions">
                            <span className="profile-progress-subtext">
                              {remaining > 0
                                ? `Yana ${remaining} bet qoldi`
                                : "Kitob tugatilish arafasida! 🎉"}
                            </span>
                            {isMe && (
                              <button
                                type="button"
                                className="profile-continue-read-btn"
                                onClick={() =>
                                  navigate("/kutubxona", {
                                    state: { bookId: book.bookId },
                                  })
                                }
                              >
                                Davom ettirish 📖
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
          {finishedBooks && finishedBooks.length > 0 && (
            <div className="profile-finished-section">
              <div className="profile-section-title-row">
                <div className="profile-title-with-icon">
                  <FaBook className="profile-sec-icon" />
                  <h3>O'qib bo'lingan kitoblar</h3>
                </div>
                <span className="profile-count-chip">
                  {finishedBooks.length} ta kitob
                </span>
              </div>

              <div className="profile-finished-slider">
                {finishedBooks.map((book, idx) => (
                  <div
                    key={book.bookId || idx}
                    className="profile-finished-book-card"
                  >
                    <div className="profile-finished-cover-box">
                      <img
                        src={book.img || "/booksimg/O'tgan-kunlar.jpg"}
                        alt={book.title}
                        className="profile-finished-img"
                        onError={(e) => {
                          e.target.src = "/booksimg/O'tgan-kunlar.jpg";
                        }}
                      />
                      <span className="profile-completed-badge">
                        <FaCheckCircle /> O'qib bo'lingan
                      </span>
                    </div>
                    <h5 className="profile-finished-title">{book.title}</h5>
                    <p className="profile-finished-author">{book.author}</p>
                    <span className="profile-finished-pages">
                      {book.pages
                        ? `${book.pages} sahifa to'liq`
                        : "Muvaffaqiyatli mutolaa"}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB CONTENTS: QUIZZES */}
      {isMe && effectiveTab === "quizzes" && (
        <div className="profile-quizzes-section">
          {/* 1. HATIFY LIVE VIKTORINALAR */}
          <div className="profile-posts-header">
            <div className="profile-section-heading">
              <span
                className="profile-section-icon-box quiz-section-icon"
                aria-hidden="true"
              >
                <Gamepad2 size={18} strokeWidth={2.2} />
              </span>
              <div>
                <h3 className="profile-section-title">Viktorinalar</h3>
                <p className="profile-section-subtitle">
                  Jonli test va To&apos;g&apos;ri/Noto&apos;g&apos;ri
                  o&apos;yinlaringiz
                </p>
              </div>
            </div>
            <div className="profile-quiz-header-actions">
              <button
                type="button"
                className="create-new-inline-btn"
                onClick={() => navigate("/quiz/builder")}
              >
                <Plus size={16} strokeWidth={2.3} aria-hidden="true" />
                <span>Yangi viktorina tuzish</span>
              </button>
            </div>
          </div>

          {myQuizzes.length > 0 ? (
            <div className="profile-quizzes-grid">
              {myQuizzes.map((quiz) => {
                const isTf = quiz.gameMode === "true_false";
                const isMixed = quiz.gameMode === "mixed";
                const modeClass = isTf
                  ? "mode-tf"
                  : isMixed
                    ? "mode-mixed"
                    : "mode-live";
                const ModeIcon = isTf ? CircleCheck : isMixed ? Layers : Zap;
                const modeLabel = isTf
                  ? "True / False"
                  : isMixed
                    ? "Hatify Live · Aralash"
                    : "Hatify Live";

                return (
                  <div
                    key={quiz._id}
                    className={`profile-quiz-card ${modeClass}`}
                  >
                    <div className="quiz-card-top">
                      <div className="quiz-card-identity">
                        <span
                          className={`quiz-mode-icon-box ${modeClass}`}
                          aria-hidden="true"
                        >
                          <ModeIcon size={17} strokeWidth={2.2} />
                        </span>
                        <span className={`quiz-mode-label ${modeClass}`}>
                          {modeLabel}
                        </span>
                      </div>
                      <span
                        className="quiz-play-count"
                        title={`${quiz.playCount || 0} marta o'ynalgan`}
                      >
                        <Eye size={14} strokeWidth={2} aria-hidden="true" />
                        <span>{quiz.playCount || 0} marta</span>
                      </span>
                    </div>

                    <div className="quiz-card-body">
                      <h4 className="profile-quiz-title">{quiz.title}</h4>
                      {quiz.description && (
                        <p className="profile-quiz-desc">{quiz.description}</p>
                      )}
                    </div>

                    <div className="profile-quiz-meta">
                      <span className="quiz-meta-item">
                        <Calendar
                          size={14}
                          strokeWidth={2}
                          aria-hidden="true"
                        />
                        <span>
                          {new Date(quiz.createdAt).toLocaleDateString("uz-UZ")}
                        </span>
                      </span>
                      {Number(quiz.questionCount) > 0 && (
                        <>
                          <span className="quiz-meta-sep" aria-hidden="true">
                            ·
                          </span>
                          <span className="quiz-meta-item">
                            <ListChecks
                              size={14}
                              strokeWidth={2}
                              aria-hidden="true"
                            />
                            <span>{quiz.questionCount} ta savol</span>
                          </span>
                        </>
                      )}
                    </div>

                    <div className="profile-quiz-actions">
                      <button
                        type="button"
                        className="quiz-host-btn"
                        onClick={() => handleStartLiveQuiz(quiz._id)}
                        disabled={startingQuizId === quiz._id}
                      >
                        {startingQuizId === quiz._id ? (
                          <>
                            <Loader2
                              size={15}
                              className="quiz-btn-spin"
                              aria-hidden="true"
                            />
                            <span>Ochilmoqda...</span>
                          </>
                        ) : (
                          <>
                            <Play
                              size={15}
                              strokeWidth={2.2}
                              aria-hidden="true"
                            />
                            <span>Boshlash</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        className="quiz-edit-btn"
                        onClick={() => navigate(`/quiz/builder/${quiz._id}`)}
                        title="Tahrirlash"
                        aria-label={`${quiz.title} viktorinasini tahrirlash`}
                      >
                        <Pencil size={15} strokeWidth={2} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="quiz-delete-btn"
                        onClick={() => handleDeleteQuiz(quiz._id, quiz.title)}
                        title="O'chirish"
                        aria-label={`${quiz.title} viktorinasini o'chirish`}
                      >
                        <Trash2 size={15} strokeWidth={2} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="profile-empty-tab quiz-empty-card">
              <div className="empty-tab-icon-box" aria-hidden="true">
                <ClipboardList size={28} strokeWidth={1.8} />
              </div>
              <h4>Hali viktorinalar tuzmagansiz</h4>
              <p>
                O&apos;quvchilaringiz yoki do&apos;stlaringiz uchun qiziqarli
                jonli viktorina yoki To&apos;g&apos;ri/Noto&apos;g&apos;ri
                o&apos;yin yarating!
              </p>
              <button
                type="button"
                className="create-quiz-cta-btn"
                onClick={() => navigate("/quiz/builder")}
              >
                <Plus size={16} strokeWidth={2.3} aria-hidden="true" />
                <span>Viktorina yaratish</span>
              </button>
            </div>
          )}

          {/* 2. AYLANUVCHI BARABAN O'YINLARI (LOCALSTORAGE) */}
          <div className="profile-posts-header" style={{ marginTop: "12px" }}>
            <div className="profile-section-heading">
              <span
                className="profile-section-icon-box baraban-section-icon"
                aria-hidden="true"
              >
                <Disc3 size={18} strokeWidth={2.2} />
              </span>
              <div>
                <h3 className="profile-section-title">
                  Aylanuvchi Baraban o&apos;yinlari
                </h3>
                <p className="profile-section-subtitle">
                  Tasodifiy tanlov va savol-javob g&apos;ildiraklari
                </p>
              </div>
            </div>
            <button
              type="button"
              className="create-new-inline-btn"
              onClick={() => navigate("/oyinlar/baraban/create")}
            >
              <Plus size={16} strokeWidth={2.3} aria-hidden="true" />
              <span>Yangi Baraban yaratish</span>
            </button>
          </div>

          {barabanGames.length > 0 ? (
            <div className="profile-quizzes-grid">
              {barabanGames.map((game) => (
                <div
                  key={game.id}
                  className="profile-quiz-card baraban-profile-card mode-baraban"
                >
                  <div className="quiz-card-top">
                    <div className="quiz-card-identity">
                      <span
                        className="quiz-mode-icon-box mode-baraban"
                        aria-hidden="true"
                      >
                        <Disc3 size={17} strokeWidth={2.2} />
                      </span>
                      <span className="quiz-mode-label mode-baraban">
                        Baraban
                      </span>
                    </div>
                    <span className="quiz-play-count">
                      <Users size={14} strokeWidth={2} aria-hidden="true" />
                      <span>{game.namesCount || 0} ta ism</span>
                    </span>
                  </div>

                  <div className="quiz-card-body">
                    <h4 className="profile-quiz-title">
                      {game.title || "Aylanuvchi Baraban"}
                    </h4>
                    <p className="profile-quiz-desc">
                      {game.questionsCount > 0
                        ? `${game.questionsCount} ta savol biriktirilgan`
                        : "Faqat ismlar bilan tasodifiy tanlash"}
                    </p>
                  </div>

                  <div className="profile-quiz-meta">
                    <span className="quiz-meta-item">
                      <Calendar size={14} strokeWidth={2} aria-hidden="true" />
                      <span>
                        {game.updatedAt
                          ? new Date(game.updatedAt).toLocaleDateString("uz-UZ")
                          : "—"}
                      </span>
                    </span>
                    {Number(game.questionsCount) > 0 && (
                      <>
                        <span className="quiz-meta-sep" aria-hidden="true">
                          ·
                        </span>
                        <span className="quiz-meta-item">
                          <ListChecks
                            size={14}
                            strokeWidth={2}
                            aria-hidden="true"
                          />
                          <span>{game.questionsCount} ta savol</span>
                        </span>
                      </>
                    )}
                  </div>

                  <div className="profile-quiz-actions">
                    <button
                      type="button"
                      className="quiz-host-btn"
                      onClick={() =>
                        navigate(`/oyinlar/baraban/play/${game.id}`)
                      }
                    >
                      <Play size={15} strokeWidth={2.2} aria-hidden="true" />
                      <span>O&apos;ynash</span>
                    </button>
                    <button
                      type="button"
                      className="quiz-edit-btn"
                      onClick={() =>
                        navigate(`/oyinlar/baraban/create?id=${game.id}`)
                      }
                      title="Tahrirlash"
                      aria-label={`${game.title || "Baraban"} o'yinini tahrirlash`}
                    >
                      <Pencil size={15} strokeWidth={2} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="quiz-delete-btn"
                      onClick={() => handleDeleteBaraban(game.id, game.title)}
                      title="O'chirish"
                      aria-label={`${game.title || "Baraban"} o'yinini o'chirish`}
                    >
                      <Trash2 size={15} strokeWidth={2} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="profile-empty-tab quiz-empty-card">
              <div className="empty-tab-icon-box" aria-hidden="true">
                <Disc3 size={28} strokeWidth={1.8} />
              </div>
              <h4>Hali Baraban o&apos;yinlari yaratmagansiz</h4>
              <p>
                O&apos;quvchilar yoki do&apos;stlaringizni tasodifiy tanlash
                uchun aylanuvchi g&apos;ildirak yarating!
              </p>
              <button
                type="button"
                className="create-quiz-cta-btn"
                onClick={() => navigate("/oyinlar/baraban/create")}
              >
                <Plus size={16} strokeWidth={2.3} aria-hidden="true" />
                <span>Baraban yaratish</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* TAB CONTENTS: SAVED */}
      {isMe && effectiveTab === "saved" && (
        <div className="profile-empty-tab">
          <div className="empty-tab-icon">
            <IoBookmarkOutline />
          </div>
          <h4>Saqlangan materiallar yo'q</h4>
          <p>
            Sizga yoqqan kitob yoki testlarni saqlab qo'ying, ular shu yerda
            ko'rinadi.
          </p>
        </div>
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
                className="close-modal-btn"
                onClick={() => setIsEditModalOpen(false)}
              >
                <IoArrowBack />
              </button>
              <h3>Profilni tahrirlash</h3>
            </div>

            <form onSubmit={handleSaveProfile} className="edit-profile-form">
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
                    <MdAddAPhoto />
                  </button>
                </div>
                <button
                  type="button"
                  className="edit-change-photo-btn"
                  onClick={() => setIsPhotoModalOpen(true)}
                >
                  <MdAddAPhoto /> Rasmni o'zgartirish
                </button>
              </div>

              <div className="form-field">
                <label>Profil muqovasi (Banner)</label>
                <div className="cover-picker-grid">
                  {COVER_BANNERS.map((cover) => {
                    const isSelected = editCoverImage === cover.id;
                    return (
                      <button
                        key={cover.id}
                        type="button"
                        className={`cover-picker-option ${isSelected ? "selected" : ""}`}
                        onClick={() => setEditCoverImage(cover.id)}
                        aria-pressed={isSelected}
                      >
                        <img
                          src={cover.src}
                          alt={cover.label}
                          referrerPolicy="no-referrer"
                        />
                        <span className="cover-picker-label">
                          {cover.label}
                        </span>
                        {isSelected && (
                          <span className="cover-picker-check">
                            <IoCheckmark />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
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

                <label>Familiya</label>
                <input
                  type="text"
                  value={editLastName}
                  onChange={(e) => setEditLastName(e.target.value)}
                  placeholder="Familiyangizni kiriting..."
                  required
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
                    {usernameStatus.available === true && <IoCheckmark />}
                    {usernameStatus.available === false && <IoClose />}
                    <span>{usernameStatus.message}</span>
                  </div>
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

              <div className="modal-actions">
                <button
                  type="button"
                  className="cancel-btn"
                  onClick={() => setIsEditModalOpen(false)}
                >
                  Bekor qilish
                </button>
                <button
                  type="submit"
                  className="save-btn"
                  disabled={
                    updateProfileMutation.isPending ||
                    usernameStatus.available === false ||
                    usernameStatus.loading
                  }
                >
                  <IoCheckmark />{" "}
                  {updateProfileMutation.isPending
                    ? "Saqlanmoqda..."
                    : "Saqlash"}
                </button>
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
                className="close-modal-btn"
                onClick={() => setIsPhotoModalOpen(false)}
              >
                <IoClose />
              </button>
            </div>

            <div className="profile-carousel-wrapper">
              <div
                className="profile-all-img"
                ref={photoContainerRef}
                onScroll={handlePhotoScroll}
              >
                {images.map((image, index) => {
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

      {/* O'CHIRISHNI TASDIQLASH MODALI */}
      {isMe && (
        <ModalOverlay
          isOpen={Boolean(confirmDeleteModal)}
          onClose={() => setConfirmDeleteModal(null)}
        >
          <div className="confirm-delete-modal">
            <h3>O'chirishni tasdiqlang</h3>
            <p>
              Rostdan ham{" "}
              <strong>{confirmDeleteModal?.title || "ushbu element"}</strong>{" "}
              o'yinini o'chirmoqchimisiz? Bu amalni ortga qaytarib bo'lmaydi.
            </p>
            <div className="confirm-delete-actions">
              <button
                type="button"
                className="cancel-btn"
                onClick={() => setConfirmDeleteModal(null)}
              >
                Bekor qilish
              </button>
              <button
                type="button"
                className="danger-confirm-btn"
                onClick={executeConfirmDelete}
              >
                Ha, o'chirish
              </button>
            </div>
          </div>
        </ModalOverlay>
      )}
    </div>
  );
}

export default Profil;
