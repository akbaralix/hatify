import {
  useState,
  useEffect,
  useLayoutEffect,
  useRef,
  useCallback,
} from "react";
import { useNavigate } from "react-router-dom";
import { resolveApiUrl } from "../../config/env.js";
import { toast } from "react-toastify";
import {
  IoArrowBack,
  IoChevronDown,
  IoChevronBack,
  IoChevronForward,
  IoSparkles,
  IoDownloadOutline,
  IoAdd,
  IoTrashOutline,
  IoColorPaletteOutline,
  IoPrintOutline,
  IoArrowUpOutline,
  IoArrowDownOutline,
  IoRefreshOutline,
  IoClose,
  IoPlayOutline,
  IoCheckmarkOutline,
  IoSearchOutline,
  IoFolderOpenOutline,
  IoDocumentsOutline,
  IoLockClosedOutline,
  IoDiamondOutline,
} from "react-icons/io5";
import { generateAiSlides } from "../../api/quizApi.js";
import { shouldSuppressApiConsoleError } from "../../api/apiError.js";
import { getMe } from "../../api/authApi.js";
import {
  createSlideDeck,
  deleteSlideDeck,
  getMySlideDecks,
  getSlideDeckById,
  searchSlideImages,
  updateSlideDeck,
} from "../../api/slideApi.js";
import {
  getAuthToken,
  getStoredAuthUser,
  subscribeAuthToken,
  updateStoredAuthUserFields,
} from "../../utils/authSession.js";
import { removeStorageKeys } from "../../utils/storageMigration.js";
import {
  buildDeckSyncSignature,
  getActiveSlideIndexAfterDelete,
} from "./slideStateUtils.js";
import slideTechImg from "../../assets/images/slide_tech_innovation_1795968808009.jpg";
import slideStrategyImg from "../../assets/images/slide_strategy_growth_1795968807755.jpg";
import slideScienceImg from "../../assets/images/slide_science_research_1795968810312.jpg";
import slideEducationImg from "../../assets/images/slide_education_clarity_1795968807899.jpg";
import coverIndigoImg from "../../assets/images/cover_indigo_peaks_1795791496631.jpg";
import coverStudioImg from "../../assets/images/cover_studio_prisms_1795791497263.jpg";
import coverCosmicImg from "../../assets/images/cover_cosmic_waves_1795791495161.jpg";
import coverLibraryImg from "../../assets/images/cover_library_dusk_1795791495760.jpg";
import "./slayd.css";

const DRAFT_KEY = "hatify_slayd_draft";

const SLIDE_IMAGE_MAP = {
  tech: slideTechImg,
  strategy: slideStrategyImg,
  science: slideScienceImg,
  education: slideEducationImg,
  studio: coverStudioImg,
  indigo: coverIndigoImg,
  cosmic: coverCosmicImg,
  library: coverLibraryImg,
};

const SLIDE_IMAGE_KEYS = Object.keys(SLIDE_IMAGE_MAP);

const SLIDE_IMAGES = SLIDE_IMAGE_KEYS.map((k) => SLIDE_IMAGE_MAP[k]);

const THEMES = [
  {
    id: "hatify-purple",
    name: "Hatify",
    isDark: false,
    titleFont: '"Plus Jakarta Sans", sans-serif',
    bg: "#ffffff",
    cardBg: "#f7f8fc",
    cardBorder: "#e2e5f1",
    titleColor: "#0f172a",
    accent: "#4f46e5",
    accentSoft: "rgba(79, 70, 229, 0.08)",
    accentBorder: "rgba(79, 70, 229, 0.28)",
    textColor: "#334155",
    mutedColor: "#64748b",
    hairline: "rgba(15, 23, 42, 0.09)",
  },
  {
    id: "dark-pro",
    name: "Tungi Pro",
    isDark: true,
    titleFont: '"Plus Jakarta Sans", sans-serif',
    bg: "#0b1120",
    cardBg: "#131c31",
    cardBorder: "#24324d",
    titleColor: "#f8fafc",
    accent: "#38bdf8",
    accentSoft: "rgba(56, 189, 248, 0.12)",
    accentBorder: "rgba(56, 189, 248, 0.35)",
    textColor: "#cbd5e1",
    mutedColor: "#94a3b8",
    hairline: "rgba(148, 163, 184, 0.16)",
  },
  {
    id: "warm-cream",
    name: "Editorial Krem",
    isDark: false,
    titleFont: '"Playfair Display", Georgia, serif',
    bg: "#faf7f2",
    cardBg: "#f2ece1",
    cardBorder: "#e2d7c5",
    titleColor: "#1c1917",
    accent: "#b45309",
    accentSoft: "rgba(180, 83, 9, 0.09)",
    accentBorder: "rgba(180, 83, 9, 0.3)",
    textColor: "#44403c",
    mutedColor: "#78716c",
    hairline: "rgba(28, 25, 23, 0.1)",
  },
  {
    id: "emerald",
    name: "Zumrad",
    isDark: false,
    titleFont: '"Plus Jakarta Sans", sans-serif',
    bg: "#f6fbf8",
    cardBg: "#ffffff",
    cardBorder: "#cbe7d6",
    titleColor: "#064e3b",
    accent: "#047857",
    accentSoft: "rgba(4, 120, 87, 0.08)",
    accentBorder: "rgba(4, 120, 87, 0.28)",
    textColor: "#1f2937",
    mutedColor: "#4b6b5c",
    hairline: "rgba(6, 78, 59, 0.1)",
  },
  {
    id: "graphite",
    name: "Grafit",
    isDark: false,
    titleFont: '"Plus Jakarta Sans", sans-serif',
    bg: "#f4f4f5",
    cardBg: "#ffffff",
    cardBorder: "#dcdce0",
    titleColor: "#18181b",
    accent: "#dc2626",
    accentSoft: "rgba(220, 38, 38, 0.08)",
    accentBorder: "rgba(220, 38, 38, 0.28)",
    textColor: "#3f3f46",
    mutedColor: "#71717a",
    hairline: "rgba(24, 24, 27, 0.09)",
  },
];

const LAYOUT_LABELS = {
  cover: "Muqova",
  cards: "Kartalar",
  stats: "Statistika",
  split: "Matn va Surat",
  process: "Bosqichlar",
  comparison: "Taqqoslash",
  conclusion: "Xulosa",
};

const SUGGESTED_SLIDE_TOPICS = [
  "Sun'iy intellekt kelajagi",
  "Startap va investitsiya rejasi",
  "Kriptovalyuta va blokcheyn",
  "Zamonaviy ta'lim metodlari",
  "Raqamli marketing strategiyasi",
  "Koinot va zamonaviy fizika",
];

function pickContextualSlideImageKey(slide, index) {
  const hint =
    `${slide?.imageKeyword || ""} ${slide?.title || ""}`.toLowerCase();
  if (
    hint.includes("ai") ||
    hint.includes("tech") ||
    hint.includes("digital") ||
    hint.includes("block") ||
    hint.includes("cyber") ||
    hint.includes("intellekt") ||
    hint.includes("dastur")
  ) {
    return index === 0 ? "studio" : "tech";
  }
  if (
    hint.includes("science") ||
    hint.includes("physics") ||
    hint.includes("space") ||
    hint.includes("math") ||
    hint.includes("lab") ||
    hint.includes("koinot") ||
    hint.includes("fizika")
  ) {
    return index === 0 ? "cosmic" : "science";
  }
  if (
    hint.includes("business") ||
    hint.includes("market") ||
    hint.includes("growth") ||
    hint.includes("finance") ||
    hint.includes("invest") ||
    hint.includes("startap") ||
    hint.includes("strateg")
  ) {
    return index === 0 ? "indigo" : "strategy";
  }
  if (
    hint.includes("educat") ||
    hint.includes("book") ||
    hint.includes("study") ||
    hint.includes("ta'lim") ||
    hint.includes("kitob") ||
    hint.includes("maktab")
  ) {
    return index === 0 ? "library" : "education";
  }
  return SLIDE_IMAGE_KEYS[index % SLIDE_IMAGE_KEYS.length];
}

function isRemoteProxyImageUrl(url) {
  return (
    typeof url === "string" &&
    url.startsWith("/api/slides/images/proxy?url=") &&
    url.length <= 1000
  );
}

function inferImageKeyFromUrl(url) {
  if (!url || typeof url !== "string") return "";
  const found = SLIDE_IMAGE_KEYS.find((k) => SLIDE_IMAGE_MAP[k] === url);
  return found || "";
}

function resolveSlideImage(slide, index) {
  const contextualKey = pickContextualSlideImageKey(slide, index);
  const validKey =
    slide?.imageKey && SLIDE_IMAGE_MAP[slide.imageKey]
      ? slide.imageKey
      : contextualKey;

  if (isRemoteProxyImageUrl(slide?.imageUrl)) {
    return {
      imageKey: validKey,
      imageUrl: slide.imageUrl,
    };
  }

  if (slide?.imageKey && SLIDE_IMAGE_MAP[slide.imageKey]) {
    return {
      imageKey: slide.imageKey,
      imageUrl: SLIDE_IMAGE_MAP[slide.imageKey],
    };
  }
  const inferred = inferImageKeyFromUrl(slide?.imageUrl);
  if (inferred) {
    return { imageKey: inferred, imageUrl: SLIDE_IMAGE_MAP[inferred] };
  }
  if (
    typeof slide?.imageUrl === "string" &&
    slide.imageUrl.length > 0 &&
    !slide.imageUrl.includes("unsplash.com") &&
    !slide.imageUrl.includes("picsum.photos")
  ) {
    return { imageKey: validKey, imageUrl: slide.imageUrl };
  }
  return { imageKey: validKey, imageUrl: SLIDE_IMAGE_MAP[validKey] };
}

function hydrateSlidesFromDb(rawSlides = []) {
  return rawSlides.map((s, idx) => {
    const { imageKey, imageUrl } = resolveSlideImage(s, idx);
    return {
      ...s,
      id: s.id || Date.now() + idx,
      layout: s.layout || (idx === 0 ? "cover" : "split"),
      bullets: Array.isArray(s.bullets) ? s.bullets : [],
      cards: Array.isArray(s.cards) ? s.cards : [],
      stats: Array.isArray(s.stats) ? s.stats : [],
      steps: Array.isArray(s.steps) ? s.steps : [],
      columns: Array.isArray(s.columns) ? s.columns : [],
      imageKey,
      imageUrl,
    };
  });
}

function serializeSlidesForDb(slidesList = []) {
  return slidesList.map((s, idx) => {
    const imageKey =
      (s.imageKey && SLIDE_IMAGE_MAP[s.imageKey] ? s.imageKey : "") ||
      inferImageKeyFromUrl(s.imageUrl) ||
      pickContextualSlideImageKey(s, idx);
    const persistedImageUrl = isRemoteProxyImageUrl(s.imageUrl)
      ? s.imageUrl
      : "";
    return {
      id: s.id,
      layout: s.layout || (idx === 0 ? "cover" : "split"),
      badge: s.badge || "",
      title: s.title || "",
      subtitle: s.subtitle || "",
      bullets: Array.isArray(s.bullets) ? s.bullets : [],
      cards: Array.isArray(s.cards) ? s.cards : [],
      stats: Array.isArray(s.stats) ? s.stats : [],
      steps: Array.isArray(s.steps) ? s.steps : [],
      columns: Array.isArray(s.columns) ? s.columns : [],
      quote: s.quote || "",
      imageKeyword: s.imageKeyword || "",
      imageKey,
      imageUrl: persistedImageUrl,
    };
  });
}

function formatDeckDate(dateValue) {
  if (!dateValue) return "";
  const dt = new Date(dateValue);
  if (Number.isNaN(dt.getTime())) return "";
  const now = new Date();
  const isToday =
    dt.getFullYear() === now.getFullYear() &&
    dt.getMonth() === now.getMonth() &&
    dt.getDate() === now.getDate();
  const timeStr = dt.toLocaleTimeString("uz-UZ", {
    hour: "2-digit",
    minute: "2-digit",
  });
  if (isToday) return `Bugun, ${timeStr}`;
  const months = [
    "yan",
    "fev",
    "mar",
    "apr",
    "may",
    "iyn",
    "iyl",
    "avg",
    "sen",
    "okt",
    "noy",
    "dek",
  ];
  return `${dt.getDate()}-${months[dt.getMonth()]}`;
}

function getThemeVars(theme) {
  return {
    "--s-bg": theme.bg,
    "--s-card-bg": theme.cardBg,
    "--s-card-border": theme.cardBorder,
    "--s-title": theme.titleColor,
    "--s-text": theme.textColor,
    "--s-muted": theme.mutedColor,
    "--s-accent": theme.accent,
    "--s-accent-soft": theme.accentSoft,
    "--s-accent-border": theme.accentBorder,
    "--s-hairline": theme.hairline,
    "--s-title-font": theme.titleFont,
  };
}

function readSavedSlideDraft() {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const draft = JSON.parse(raw);
    if (draft?.slides?.length > 0) {
      draft.slides = hydrateSlidesFromDb(draft.slides);
      return draft;
    }
  } catch {
    // Draft o'qib bo'lmasa null qaytaramiz
  }
  return null;
}

function AutoTextarea({
  value,
  onChange,
  className = "",
  placeholder = "",
  readOnly = false,
  ariaLabel,
}) {
  const ref = useRef(null);

  const resize = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, []);

  useLayoutEffect(() => {
    resize();
  }, [value, resize]);

  useEffect(() => {
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, [resize]);

  return (
    <textarea
      ref={ref}
      rows={1}
      value={value}
      onChange={onChange}
      readOnly={readOnly}
      placeholder={placeholder}
      aria-label={ariaLabel}
      className={`auto-textarea ${className}`}
    />
  );
}

function SlideVisualFrame({
  src,
  fallbackSrc = "",
  alt,
  onSwap,
  isSwapping = false,
  readOnly = false,
}) {
  const [failedPrimary, setFailedPrimary] = useState(false);
  const [failedFallback, setFailedFallback] = useState(false);

  useEffect(() => {
    setFailedPrimary(false);
    setFailedFallback(false);
  }, [src, fallbackSrc]);

  const activeSrc =
    !failedPrimary && src
      ? src
      : !failedFallback && fallbackSrc
        ? fallbackSrc
        : "";

  const handleImgError = () => {
    if (!failedPrimary && src && fallbackSrc && fallbackSrc !== src) {
      setFailedPrimary(true);
    } else {
      setFailedFallback(true);
    }
  };

  return (
    <>
      {activeSrc ? (
        <img
          src={resolveApiUrl(activeSrc)}
          alt={alt}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          className="gamma-styled-image"
          onError={handleImgError}
        />
      ) : (
        <div className="slide-visual-fallback">
          <svg
            width="44"
            height="44"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            aria-hidden="true"
          >
            <rect x="3" y="4" width="18" height="16" rx="3" />
            <circle cx="8.5" cy="9.5" r="1.5" />
            <path d="M21 15l-4.5-4.5a1.5 1.5 0 0 0-2.1 0L7 18" />
          </svg>
          <span style={{ fontSize: 13, fontWeight: 600 }}>{alt}</span>
        </div>
      )}
      {!readOnly && onSwap && (
        <button
          type="button"
          className="visual-swap-btn"
          onClick={onSwap}
          disabled={isSwapping}
          title="Mavzuga mos boshqa rasm topish"
        >
          <IoRefreshOutline className={isSwapping ? "spin-icon" : ""} />{" "}
          {isSwapping ? "Izlanmoqda..." : "Rasmni almashtirish"}
        </button>
      )}
    </>
  );
}

function SavedDeckPreviewThumb({ imageUrl, fallbackUrl, alt, borderColor }) {
  const [useFallback, setUseFallback] = useState(false);
  const resolved = !useFallback && imageUrl ? imageUrl : fallbackUrl;
  if (!resolved) return null;
  return (
    <div className="saved-preview-thumb" style={{ borderColor }}>
      <img
        src={resolveApiUrl(resolved)}
        alt={alt}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => {
          if (!useFallback && fallbackUrl && resolved !== fallbackUrl) {
            setUseFallback(true);
          }
        }}
      />
    </div>
  );
}

async function imageUrlToDataUri(url) {
  if (!url) return null;
  if (url.startsWith("data:")) return url;
  try {
    const res = await fetch(resolveApiUrl(url));
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

function SlaydYaratish() {
  const navigate = useNavigate();
  const [initialDraft] = useState(() => readSavedSlideDraft());
  const [slaydText, setSlaydText] = useState(
    () => initialDraft?.slaydText || "",
  );
  const [showSlideList, setShowSlideList] = useState(false);
  const [selectedCount, setSelectedCount] = useState(8);
  const [loading, setLoading] = useState(false);
  const [loadingStep, setLoadingStep] = useState("");
  const [isExporting, setIsExporting] = useState(false);

  const [slides, setSlides] = useState(() => initialDraft?.slides || null);
  const [activeDeckId, setActiveDeckId] = useState(
    () => initialDraft?.deckId || null,
  );
  const [saveStatus, setSaveStatus] = useState(() =>
    initialDraft?.deckId ? "saved" : "idle",
  );
  const [hasAuth, setHasAuth] = useState(() => Boolean(getAuthToken()));
  const [userIsPro, setUserIsPro] = useState(() =>
    Boolean(getStoredAuthUser()?.isPro),
  );
  const [showProModal, setShowProModal] = useState(false);
  const [swappingSlideIndex, setSwappingSlideIndex] = useState(null);
  const [savedDecks, setSavedDecks] = useState([]);
  const [decksLoading, setDecksLoading] = useState(false);
  const [decksError, setDecksError] = useState("");
  const [deckSearch, setDeckSearch] = useState("");
  const [openingDeckId, setOpeningDeckId] = useState(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [deletingDeckId, setDeletingDeckId] = useState(null);

  const [activeSlideIndex, setActiveSlideIndex] = useState(0);
  const [currentTheme, setCurrentTheme] = useState(
    () => THEMES.find((t) => t.id === initialDraft?.themeId) || THEMES[0],
  );
  const [isPresenting, setIsPresenting] = useState(false);
  const [presentIndex, setPresentIndex] = useState(0);

  const dropdownRef = useRef(null);
  const draftNotifiedRef = useRef(false);
  const lastSyncedSignatureRef = useRef(
    initialDraft?.slides
      ? buildDeckSyncSignature(
          initialDraft.slaydText || "",
          initialDraft.themeId || THEMES[0].id,
          serializeSlidesForDb(initialDraft.slides),
        )
      : null,
  );
  const saveTimerRef = useRef(null);
  const imageSearchCacheRef = useRef(new Map());

  useEffect(() => {
    return subscribeAuthToken((token) => {
      setHasAuth(Boolean(token));
    });
  }, []);

  useEffect(() => {
    if (!hasAuth) {
      setUserIsPro(false);
      return;
    }
    let cancelled = false;
    getMe()
      .then((res) => {
        if (cancelled || !res?.user) return;
        const activePro = Boolean(res.user.isPro);
        setUserIsPro(activePro);
        if (!activePro) {
          setSelectedCount((prev) => (prev > 12 ? 8 : prev));
        }
        updateStoredAuthUserFields((u) => ({
          ...u,
          isPro: activePro,
          proUntil: res.user.proUntil || null,
        }));
      })
      .catch(() => {
        // Offline yoki token yangilanmagan bo'lsa stored qiymat qoladi
      });
    return () => {
      cancelled = true;
    };
  }, [hasAuth]);

  useEffect(() => {
    if (!showProModal) return;
    const onKey = (e) => {
      if (e.key === "Escape") setShowProModal(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [showProModal]);

  const loadSavedDecks = useCallback(async () => {
    if (!getAuthToken()) {
      setSavedDecks([]);
      setDecksLoading(false);
      setDecksError("");
      return;
    }
    setDecksLoading(true);
    setDecksError("");
    try {
      const res = await getMySlideDecks();
      setSavedDecks(Array.isArray(res?.decks) ? res.decks : []);
    } catch (err) {
      setDecksError(err?.message || "Saqlangan taqdimotlarni yuklab bo'lmadi");
    } finally {
      setDecksLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!slides) {
      loadSavedDecks();
    }
  }, [slides, hasAuth, loadSavedDecks]);

  useEffect(() => {
    if (initialDraft?.slides?.length > 0 && !draftNotifiedRef.current) {
      draftNotifiedRef.current = true;
      toast.info("Oldingi tayyorlangan taqdimotingiz tiklandi", {
        autoClose: 2500,
      });
    }
  }, [initialDraft]);

  useEffect(() => {
    if (!slides) return;
    try {
      localStorage.setItem(
        DRAFT_KEY,
        JSON.stringify({
          deckId: activeDeckId,
          slides,
          slaydText,
          themeId: currentTheme.id,
        }),
      );
    } catch {
      // Storage kvotasi to'lsa jim o'tkazamiz
    }
  }, [activeDeckId, slides, slaydText, currentTheme]);

  // MongoDB ga tahrirlarni avtomatik saqlash (debounce)
  const syncDeckToCloud = useCallback(
    async (slidesToSave, titleToSave, themeIdToSave, deckIdToUpdate) => {
      if (
        !getAuthToken() ||
        !Array.isArray(slidesToSave) ||
        slidesToSave.length === 0
      ) {
        return null;
      }
      const serialized = serializeSlidesForDb(slidesToSave);
      const nextSignature = buildDeckSyncSignature(
        titleToSave || "",
        themeIdToSave || "hatify-purple",
        serialized,
      );
      setSaveStatus("saving");
      try {
        const payload = {
          title:
            (titleToSave || "").trim() || slidesToSave[0]?.title || "Taqdimot",
          themeId: themeIdToSave || "hatify-purple",
          slides: serialized,
        };
        if (deckIdToUpdate) {
          const res = await updateSlideDeck(deckIdToUpdate, payload);
          lastSyncedSignatureRef.current = nextSignature;
          setSaveStatus("saved");
          return res?.deck?._id || deckIdToUpdate;
        }
        const res = await createSlideDeck(payload);
        const createdId = res?.deck?._id || null;
        if (createdId) {
          setActiveDeckId(createdId);
        }
        lastSyncedSignatureRef.current = nextSignature;
        setSaveStatus("saved");
        return createdId;
      } catch (err) {
        if (!shouldSuppressApiConsoleError(err)) {
          console.error("MongoDB ga saqlashda xatolik:", err);
        }
        setSaveStatus("error");
        return null;
      }
    },
    [],
  );

  useEffect(() => {
    if (!slides || !hasAuth) return;
    const currentSignature = buildDeckSyncSignature(
      slaydText,
      currentTheme.id,
      serializeSlidesForDb(slides),
    );
    if (lastSyncedSignatureRef.current === currentSignature) {
      return;
    }

    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
    }
    setSaveStatus("saving");
    saveTimerRef.current = setTimeout(() => {
      saveTimerRef.current = null;
      syncDeckToCloud(slides, slaydText, currentTheme.id, activeDeckId);
    }, 900);

    return () => {
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
      }
    };
  }, [slides, slaydText, currentTheme, activeDeckId, hasAuth, syncDeckToCloud]);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setShowSlideList(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Namoyish (Presentation) klaviatura boshqaruvi
  useEffect(() => {
    if (!isPresenting || !slides?.length) return;
    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        setIsPresenting(false);
      } else if (e.key === "ArrowRight" || e.key === " " || e.key === "Enter") {
        e.preventDefault();
        setPresentIndex((prev) => Math.min(slides.length - 1, prev + 1));
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        setPresentIndex((prev) => Math.max(0, prev - 1));
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isPresenting, slides]);

  const slideOptions = [
    { id: 1, num: 5, note: "Tezkor", proOnly: false },
    { id: 2, num: 8, note: "Tavsiya", proOnly: false },
    { id: 3, num: 10, note: "Standart", proOnly: false },
    { id: 4, num: 12, note: "Batafsil", proOnly: false },
    { id: 5, num: 15, note: "PRO", proOnly: true },
    { id: 6, num: 20, note: "PRO", proOnly: true },
  ];

  const handleCreateSlayd = async () => {
    if (!slaydText.trim()) {
      toast.info("Iltimos, taqdimot mavzusini kiriting!");
      return;
    }
    if (selectedCount > 12 && !userIsPro) {
      setShowProModal(true);
      return;
    }
    setLoading(true);
    setLoadingStep("Mavzu tarkibi va mos rasmlar tayyorlanmoqda...");

    try {
      const res = await generateAiSlides({
        topic: slaydText.trim(),
        count: selectedCount,
      });

      const parsed = res?.slides;
      if (Array.isArray(parsed) && parsed.length > 0) {
        const normalized = parsed.map((s, idx) => {
          const layout = s.layout || (idx === 0 ? "cover" : "split");
          const bullets = Array.isArray(s.bullets) ? s.bullets : [];
          let cards = Array.isArray(s.cards) ? s.cards : [];
          let stats = Array.isArray(s.stats) ? s.stats : [];
          let steps = Array.isArray(s.steps) ? s.steps : [];
          let columns = Array.isArray(s.columns) ? s.columns : [];

          if (layout === "cards" && cards.length === 0 && bullets.length > 0) {
            cards = bullets.slice(0, 3).map((b, bi) => ({
              title: `${bi + 1}-Yo'nalish`,
              desc: b,
            }));
          }
          if (layout === "stats" && stats.length === 0) {
            stats = [
              {
                value: "85%",
                label: "Samaradorlik",
                desc: bullets[0] || "Asosiy ko'rsatkich",
              },
              {
                value: "2.4x",
                label: "O'sish sur'ati",
                desc: bullets[1] || "Dinamik rivojlanish",
              },
              {
                value: "100+",
                label: "Natijalar",
                desc: bullets[2] || "Amaliy qamrov",
              },
            ];
          }
          if (
            layout === "process" &&
            steps.length === 0 &&
            bullets.length > 0
          ) {
            steps = bullets.slice(0, 3).map((b, si) => ({
              step: String(si + 1).padStart(2, "0"),
              title: `${si + 1}-Bosqich`,
              desc: b,
            }));
          }
          if (layout === "comparison" && columns.length === 0) {
            columns = [
              {
                title: "An'anaviy yondashuv",
                points: bullets.slice(0, 2).length
                  ? bullets.slice(0, 2)
                  : ["Cheklangan tezlik"],
              },
              {
                title: "Zamonaviy yondashuv",
                points: bullets.slice(2, 4).length
                  ? bullets.slice(2, 4)
                  : ["Yuqori samaradorlik"],
              },
            ];
          }

          const imageKey = pickContextualSlideImageKey(s, idx);
          const remoteImageUrl = isRemoteProxyImageUrl(s.imageUrl)
            ? s.imageUrl
            : "";
          return {
            id: s.id || Date.now() + idx,
            layout,
            badge: s.badge || `Bo'lim ${idx + 1}`,
            title: s.title || `Slayd ${idx + 1}`,
            subtitle: s.subtitle || "",
            bullets,
            cards,
            stats,
            steps,
            columns,
            quote: s.quote || "",
            imageKeyword: s.imageKeyword || slaydText.trim(),
            imageKey,
            imageUrl: remoteImageUrl || SLIDE_IMAGE_MAP[imageKey],
          };
        });

        lastSyncedSignatureRef.current = buildDeckSyncSignature(
          slaydText,
          currentTheme.id,
          serializeSlidesForDb(normalized),
        );
        setActiveDeckId(null);
        setSlides(normalized);
        setActiveSlideIndex(0);
        toast.success("Taqdimot muvaffaqiyatli yaratildi!");
        syncDeckToCloud(normalized, slaydText.trim(), currentTheme.id, null);
      } else {
        throw new Error("Bo'sh slaydlar ro'yxati");
      }
    } catch (error) {
      console.error("Xatolik:", error);
      if (error?.code === "PRO_REQUIRED" || error?.status === 403) {
        setShowProModal(true);
      }
      toast.error(
        error?.message ||
          "Slayd yaratishda xatolik yuz berdi. Qaytadan urinib ko'ring.",
      );
    } finally {
      setLoading(false);
      setLoadingStep("");
    }
  };

  const updateSlideField = (index, field, value) => {
    setSlides((prev) =>
      prev.map((s, i) => (i === index ? { ...s, [field]: value } : s)),
    );
  };

  const updateBullet = (slideIndex, bulletIndex, value) => {
    setSlides((prev) =>
      prev.map((s, i) => {
        if (i !== slideIndex) return s;
        const nextBullets = [...(s.bullets || [])];
        nextBullets[bulletIndex] = value;
        return { ...s, bullets: nextBullets };
      }),
    );
  };

  const addBullet = (slideIndex) => {
    setSlides((prev) =>
      prev.map((s, i) =>
        i === slideIndex
          ? {
              ...s,
              bullets: [
                ...(s.bullets || []),
                "Yangi tahliliy fikr yoki ko'rsatkich...",
              ],
            }
          : s,
      ),
    );
  };

  const removeBullet = (slideIndex, bulletIndex) => {
    setSlides((prev) =>
      prev.map((s, i) => {
        if (i !== slideIndex) return s;
        return {
          ...s,
          bullets: (s.bullets || []).filter((_, bi) => bi !== bulletIndex),
        };
      }),
    );
  };

  const updateCardField = (slideIndex, cardIndex, field, value) => {
    setSlides((prev) =>
      prev.map((s, i) => {
        if (i !== slideIndex) return s;
        const nextCards = (s.cards || []).map((c, ci) =>
          ci === cardIndex ? { ...c, [field]: value } : c,
        );
        return { ...s, cards: nextCards };
      }),
    );
  };

  const updateStatField = (slideIndex, statIndex, field, value) => {
    setSlides((prev) =>
      prev.map((s, i) => {
        if (i !== slideIndex) return s;
        const nextStats = (s.stats || []).map((st, sti) =>
          sti === statIndex ? { ...st, [field]: value } : st,
        );
        return { ...s, stats: nextStats };
      }),
    );
  };

  const updateStepField = (slideIndex, stepIndex, field, value) => {
    setSlides((prev) =>
      prev.map((s, i) => {
        if (i !== slideIndex) return s;
        const nextSteps = (s.steps || []).map((st, sti) =>
          sti === stepIndex ? { ...st, [field]: value } : st,
        );
        return { ...s, steps: nextSteps };
      }),
    );
  };

  const updateColumnTitle = (slideIndex, colIndex, value) => {
    setSlides((prev) =>
      prev.map((s, i) => {
        if (i !== slideIndex) return s;
        const nextCols = (s.columns || []).map((col, ci) =>
          ci === colIndex ? { ...col, title: value } : col,
        );
        return { ...s, columns: nextCols };
      }),
    );
  };

  const updateColumnPoint = (slideIndex, colIndex, pointIndex, value) => {
    setSlides((prev) =>
      prev.map((s, i) => {
        if (i !== slideIndex) return s;
        const nextCols = (s.columns || []).map((col, ci) => {
          if (ci !== colIndex) return col;
          const nextPts = [...(col.points || [])];
          nextPts[pointIndex] = value;
          return { ...col, points: nextPts };
        });
        return { ...s, columns: nextCols };
      }),
    );
  };

  const addColumnPoint = (slideIndex, colIndex) => {
    setSlides((prev) =>
      prev.map((s, i) => {
        if (i !== slideIndex) return s;
        const nextCols = (s.columns || []).map((col, ci) =>
          ci === colIndex
            ? {
                ...col,
                points: [...(col.points || []), "Yangi taqqoslash bandi..."],
              }
            : col,
        );
        return { ...s, columns: nextCols };
      }),
    );
  };

  const removeColumnPoint = (slideIndex, colIndex, pointIndex) => {
    setSlides((prev) =>
      prev.map((s, i) => {
        if (i !== slideIndex) return s;
        const nextCols = (s.columns || []).map((col, ci) =>
          ci === colIndex
            ? {
                ...col,
                points: (col.points || []).filter((_, pi) => pi !== pointIndex),
              }
            : col,
        );
        return { ...s, columns: nextCols };
      }),
    );
  };

  const changeSlideLayout = (slideIndex, newLayout) => {
    setSlides((prev) =>
      prev.map((s, i) => {
        if (i !== slideIndex) return s;
        const next = { ...s, layout: newLayout };
        if (newLayout === "cards" && (!next.cards || next.cards.length === 0)) {
          next.cards = [
            {
              title: "1-Yo'nalish",
              desc: "Ushbu yo'nalish bo'yicha muhim ma'lumot va tahlil.",
            },
            {
              title: "2-Yo'nalish",
              desc: "Ikkinchi ustuvor omil va uning ahamiyati.",
            },
            {
              title: "3-Yo'nalish",
              desc: "Uchinchi istiqbolli strategik jihat.",
            },
          ];
        } else if (
          newLayout === "stats" &&
          (!next.stats || next.stats.length === 0)
        ) {
          next.stats = [
            {
              value: "85%",
              label: "Samaradorlik",
              desc: "Jarayonlarni optimallashtirish ko'rsatkichi",
            },
            {
              value: "2.4x",
              label: "O'sish sur'ati",
              desc: "Yillik rivojlanish ko'rsatkichi",
            },
            {
              value: "100+",
              label: "Yangi loyihalar",
              desc: "Joriy etilgan yechimlar soni",
            },
          ];
        } else if (
          newLayout === "process" &&
          (!next.steps || next.steps.length === 0)
        ) {
          next.steps = [
            {
              step: "01",
              title: "Tayyorgarlik",
              desc: "Dastlabki reja va tadqiqot",
            },
            {
              step: "02",
              title: "Amaliyot",
              desc: "Asosiy jarayonni joriy qilish",
            },
            {
              step: "03",
              title: "Natija",
              desc: "Monitoring va samaradorlikni baholash",
            },
          ];
        } else if (
          newLayout === "comparison" &&
          (!next.columns || next.columns.length === 0)
        ) {
          next.columns = [
            {
              title: "An'anaviy usul",
              points: ["Cheklangan tezlik", "Qo'lda bajarish talab etiladi"],
            },
            {
              title: "Innovatsion usul",
              points: [
                "To'liq avtomatlashtirilgan",
                "Yuqori aniqlik va tezlik",
              ],
            },
          ];
        } else if (newLayout === "conclusion" && !next.quote) {
          next.quote =
            "To'g'ri rejalashtirish va yangi texnologiyalar kelajak muvaffaqiyatini belgilaydi.";
        }
        return next;
      }),
    );
  };

  const addNewSlide = () => {
    const availableLayouts = [
      "cards",
      "stats",
      "split",
      "process",
      "comparison",
    ];
    const layout = availableLayouts[slides.length % availableLayouts.length];

    const newSlide = {
      id: Date.now(),
      layout,
      badge: "Yangi bo'lim",
      title: "Yangi slayd sarlavhasi",
      subtitle: "Qo'shimcha tahliliy izoh va maqsad",
      bullets: [
        "Birinchi muhim ko'rsatkich yoki fakt",
        "Ikkinchi chuqur tahliliy fikr",
      ],
      cards: [
        { title: "Omil 1", desc: "Asosiy parametrlar va uning natijalari." },
        { title: "Omil 2", desc: "Samaradorlikni oshirish usullari." },
        { title: "Omil 3", desc: "Kelajakdagi rivojlanish yo'nalishi." },
      ],
      stats: [
        {
          value: "90%",
          label: "Muvaffaqiyat",
          desc: "Rejalashtirilgan vazifalar bajarilishi",
        },
        {
          value: "3x",
          label: "Tezlashuv",
          desc: "Vaqt tejalishi va samaradorlik",
        },
        {
          value: "50+",
          label: "Hamkorlar",
          desc: "Global miqyosdagi ishonchli aloqalar",
        },
      ],
      steps: [
        { step: "01", title: "Reja", desc: "Vazifalarni belgilash" },
        { step: "02", title: "Ijro", desc: "Amaliyotga tatbiq qilish" },
        { step: "03", title: "Tahlil", desc: "Xulosalar chiqarish" },
      ],
      columns: [
        {
          title: "Klassik",
          points: ["Ko'proq resurs talab etiladi", "Sekin jarayon"],
        },
        { title: "Zamonaviy", points: ["Tejamkor va tezkor", "Yuqori natija"] },
      ],
      quote: "Har bir yangi qadam yangi imkoniyatlar eshigini ochadi.",
      imageKeyword: slaydText || "modern technology",
      imageKey: SLIDE_IMAGE_KEYS[slides.length % SLIDE_IMAGE_KEYS.length],
      imageUrl: SLIDE_IMAGES[slides.length % SLIDE_IMAGES.length],
    };

    const nextIndex = slides.length;
    setSlides((prev) => [...prev, newSlide]);
    setActiveSlideIndex(nextIndex);
    toast.info("Yangi slayd qo'shildi");
  };

  const deleteSlide = (index) => {
    if (slides.length <= 1) {
      toast.warning("Oxirgi slaydni o'chirib bo'lmaydi!");
      return;
    }
    const nextLength = slides.length - 1;
    setSlides((prev) => prev.filter((_, i) => i !== index));
    setActiveSlideIndex((prev) =>
      getActiveSlideIndexAfterDelete(prev, index, nextLength),
    );
    toast.info("Slayd o'chirildi");
  };

  const moveSlide = (index, direction) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= slides.length) return;
    setSlides((prev) => {
      const updated = [...prev];
      const temp = updated[index];
      updated[index] = updated[targetIndex];
      updated[targetIndex] = temp;
      return updated;
    });
    setActiveSlideIndex(targetIndex);
  };

  const refreshSlideImage = async (index) => {
    const targetSlide = slides?.[index];
    if (!targetSlide || swappingSlideIndex !== null) return;

    const query = (
      targetSlide.imageKeyword ||
      targetSlide.title ||
      slaydText ||
      "modern concept"
    ).trim();

    setSwappingSlideIndex(index);
    try {
      let candidates = imageSearchCacheRef.current.get(query.toLowerCase());
      if (!candidates) {
        const res = await searchSlideImages(query);
        candidates = Array.isArray(res?.images) ? res.images : [];
        if (
          candidates.length === 0 &&
          slaydText.trim() &&
          query !== slaydText.trim()
        ) {
          const fallbackRes = await searchSlideImages(slaydText.trim());
          candidates = Array.isArray(fallbackRes?.images)
            ? fallbackRes.images
            : [];
        }
        if (candidates.length > 0) {
          imageSearchCacheRef.current.set(query.toLowerCase(), candidates);
        }
      }

      if (candidates && candidates.length > 0) {
        const currIdx = candidates.findIndex(
          (img) => img.url === targetSlide.imageUrl,
        );
        const nextImg = candidates[(currIdx + 1) % candidates.length];
        if (nextImg?.url) {
          setSlides((prev) =>
            prev.map((s, i) =>
              i === index
                ? {
                    ...s,
                    imageUrl: nextImg.url,
                  }
                : s,
            ),
          );
          toast.info("Mavzuga mos yangi rasm tanlandi");
          return;
        }
      }
    } catch {
      // Internet qidiruvi vaqtincha ishlamasa zaxira rasmga o'tamiz
    } finally {
      setSwappingSlideIndex(null);
    }

    setSlides((prev) =>
      prev.map((s, i) => {
        if (i !== index) return s;
        const currKey = s.imageKey || inferImageKeyFromUrl(s.imageUrl);
        const currIdx = SLIDE_IMAGE_KEYS.indexOf(currKey);
        const nextKey =
          SLIDE_IMAGE_KEYS[(currIdx + 1) % SLIDE_IMAGE_KEYS.length];
        return {
          ...s,
          imageKey: nextKey,
          imageUrl: SLIDE_IMAGE_MAP[nextKey],
        };
      }),
    );
    toast.info("Tasvir almashtirildi");
  };

  // PowerPoint (.pptx) ga eksport qilish
  const exportToPPTX = async () => {
    if (isExporting || !slides?.length) return;
    setIsExporting(true);
    try {
      const { default: pptxgen } = await import("pptxgenjs");
      const pptx = new pptxgen();
      pptx.layout = "LAYOUT_16x9";
      pptx.author = "Hatify";
      pptx.title = slaydText || "Taqdimot";

      const bgColor = currentTheme.bg.replace("#", "");
      const cardBgColor = currentTheme.cardBg.replace("#", "");
      const cardBorderColor = currentTheme.cardBorder.replace("#", "");
      const titleColor = currentTheme.titleColor.replace("#", "");
      const accentColor = currentTheme.accent.replace("#", "");
      const textColor = currentTheme.textColor.replace("#", "");
      const mutedColor = currentTheme.mutedColor.replace("#", "");

      const imageCache = new Map();
      await Promise.all(
        slides.map(async (s) => {
          if ((s.layout === "cover" || s.layout === "split") && s.imageUrl) {
            if (!imageCache.has(s.imageUrl)) {
              const dataUri = await imageUrlToDataUri(s.imageUrl);
              imageCache.set(s.imageUrl, dataUri);
            }
          }
        }),
      );

      slides.forEach((s, idx) => {
        const slide = pptx.addSlide();
        slide.background = { color: bgColor };

        // Yuqori ingichka aksent chiziq
        slide.addShape(pptx.ShapeType.rect, {
          x: 0,
          y: 0,
          w: 10,
          h: 0.06,
          fill: { color: accentColor },
          line: { type: "none" },
        });

        // Kicker / Bo'lim nomi
        const kickerText = `${String(idx + 1).padStart(2, "0")} · ${(s.badge || "Bo'lim").toUpperCase()}`;
        slide.addText(kickerText, {
          x: 0.7,
          y: 0.35,
          w: 8.6,
          h: 0.28,
          fontSize: 10,
          bold: true,
          color: accentColor,
        });

        if (s.layout === "cover") {
          const coverImg = imageCache.get(s.imageUrl);
          const textWidth = coverImg ? 5.1 : 8.6;
          slide.addText(s.title, {
            x: 0.7,
            y: 1.0,
            w: textWidth,
            h: 1.5,
            fontSize: 30,
            bold: true,
            color: titleColor,
            valign: "top",
          });
          if (s.subtitle) {
            slide.addText(s.subtitle, {
              x: 0.7,
              y: 2.55,
              w: textWidth,
              h: 0.8,
              fontSize: 15,
              color: mutedColor,
              valign: "top",
            });
          }
          if (s.bullets?.length > 0) {
            const items = s.bullets.map((b) => ({
              text: b,
              options: { bullet: true, breakLine: true },
            }));
            slide.addText(items, {
              x: 0.7,
              y: 3.5,
              w: textWidth,
              h: 1.4,
              fontSize: 13,
              color: textColor,
              valign: "top",
            });
          }
          if (coverImg) {
            slide.addImage({
              data: coverImg,
              x: 6.1,
              y: 0.9,
              w: 3.2,
              h: 4.0,
              sizing: { type: "cover", w: 3.2, h: 4.0 },
            });
          }
        } else if (s.layout === "cards" && s.cards?.length > 0) {
          slide.addText(s.title, {
            x: 0.7,
            y: 0.7,
            w: 8.6,
            h: 0.65,
            fontSize: 22,
            bold: true,
            color: titleColor,
          });
          if (s.subtitle) {
            slide.addText(s.subtitle, {
              x: 0.7,
              y: 1.35,
              w: 8.6,
              h: 0.4,
              fontSize: 13,
              color: mutedColor,
            });
          }
          const colWidth = 2.65;
          s.cards.slice(0, 3).forEach((card, cIdx) => {
            const posX = 0.7 + cIdx * (colWidth + 0.32);
            slide.addShape(pptx.ShapeType.roundRect, {
              x: posX,
              y: 1.95,
              w: colWidth,
              h: 3.05,
              fill: { color: cardBgColor },
              line: { color: cardBorderColor, width: 1 },
              rectRadius: 0.08,
            });
            slide.addText(String(cIdx + 1).padStart(2, "0"), {
              x: posX + 0.18,
              y: 2.1,
              w: colWidth - 0.36,
              h: 0.3,
              fontSize: 11,
              bold: true,
              color: accentColor,
            });
            slide.addText(card.title, {
              x: posX + 0.18,
              y: 2.42,
              w: colWidth - 0.36,
              h: 0.55,
              fontSize: 14,
              bold: true,
              color: titleColor,
              valign: "top",
            });
            slide.addText(card.desc, {
              x: posX + 0.18,
              y: 3.0,
              w: colWidth - 0.36,
              h: 1.85,
              fontSize: 11.5,
              color: textColor,
              valign: "top",
            });
          });
        } else if (s.layout === "stats" && s.stats?.length > 0) {
          slide.addText(s.title, {
            x: 0.7,
            y: 0.7,
            w: 8.6,
            h: 0.65,
            fontSize: 22,
            bold: true,
            color: titleColor,
          });
          if (s.subtitle) {
            slide.addText(s.subtitle, {
              x: 0.7,
              y: 1.35,
              w: 8.6,
              h: 0.4,
              fontSize: 13,
              color: mutedColor,
            });
          }
          const colWidth = 2.65;
          s.stats.slice(0, 3).forEach((st, sIdx) => {
            const posX = 0.7 + sIdx * (colWidth + 0.32);
            slide.addShape(pptx.ShapeType.roundRect, {
              x: posX,
              y: 1.95,
              w: colWidth,
              h: 3.05,
              fill: { color: cardBgColor },
              line: { color: cardBorderColor, width: 1 },
              rectRadius: 0.08,
            });
            slide.addText(st.value, {
              x: posX + 0.18,
              y: 2.15,
              w: colWidth - 0.36,
              h: 0.75,
              fontSize: 28,
              bold: true,
              color: accentColor,
            });
            slide.addText(st.label, {
              x: posX + 0.18,
              y: 2.95,
              w: colWidth - 0.36,
              h: 0.45,
              fontSize: 13,
              bold: true,
              color: titleColor,
              valign: "top",
            });
            slide.addText(st.desc, {
              x: posX + 0.18,
              y: 3.45,
              w: colWidth - 0.36,
              h: 1.4,
              fontSize: 11,
              color: mutedColor,
              valign: "top",
            });
          });
        } else if (s.layout === "process" && s.steps?.length > 0) {
          slide.addText(s.title, {
            x: 0.7,
            y: 0.7,
            w: 8.6,
            h: 0.65,
            fontSize: 22,
            bold: true,
            color: titleColor,
          });
          if (s.subtitle) {
            slide.addText(s.subtitle, {
              x: 0.7,
              y: 1.35,
              w: 8.6,
              h: 0.4,
              fontSize: 13,
              color: mutedColor,
            });
          }
          const colWidth = 2.65;
          s.steps.slice(0, 3).forEach((st, pIdx) => {
            const posX = 0.7 + pIdx * (colWidth + 0.32);
            slide.addShape(pptx.ShapeType.roundRect, {
              x: posX,
              y: 1.95,
              w: colWidth,
              h: 3.05,
              fill: { color: cardBgColor },
              line: { color: cardBorderColor, width: 1 },
              rectRadius: 0.08,
            });
            slide.addText(
              `${st.step || String(pIdx + 1).padStart(2, "0")}-bosqich`,
              {
                x: posX + 0.18,
                y: 2.15,
                w: colWidth - 0.36,
                h: 0.35,
                fontSize: 11,
                bold: true,
                color: accentColor,
              },
            );
            slide.addText(st.title, {
              x: posX + 0.18,
              y: 2.52,
              w: colWidth - 0.36,
              h: 0.5,
              fontSize: 14,
              bold: true,
              color: titleColor,
              valign: "top",
            });
            slide.addText(st.desc, {
              x: posX + 0.18,
              y: 3.08,
              w: colWidth - 0.36,
              h: 1.75,
              fontSize: 11.5,
              color: textColor,
              valign: "top",
            });
          });
        } else if (s.layout === "comparison" && s.columns?.length > 0) {
          slide.addText(s.title, {
            x: 0.7,
            y: 0.7,
            w: 8.6,
            h: 0.65,
            fontSize: 22,
            bold: true,
            color: titleColor,
          });
          if (s.subtitle) {
            slide.addText(s.subtitle, {
              x: 0.7,
              y: 1.35,
              w: 8.6,
              h: 0.4,
              fontSize: 13,
              color: mutedColor,
            });
          }
          const colWidth = 4.15;
          s.columns.slice(0, 2).forEach((col, cIdx) => {
            const posX = 0.7 + cIdx * (colWidth + 0.3);
            slide.addShape(pptx.ShapeType.roundRect, {
              x: posX,
              y: 1.9,
              w: colWidth,
              h: 3.1,
              fill: { color: cardBgColor },
              line: {
                color: cIdx === 1 ? accentColor : cardBorderColor,
                width: cIdx === 1 ? 1.25 : 1,
              },
              rectRadius: 0.08,
            });
            slide.addText(col.title, {
              x: posX + 0.22,
              y: 2.08,
              w: colWidth - 0.44,
              h: 0.45,
              fontSize: 15,
              bold: true,
              color: titleColor,
            });
            const pItems = (col.points || []).map((pt) => ({
              text: pt,
              options: { bullet: true, breakLine: true },
            }));
            slide.addText(pItems, {
              x: posX + 0.22,
              y: 2.6,
              w: colWidth - 0.44,
              h: 2.25,
              fontSize: 12,
              color: textColor,
              valign: "top",
            });
          });
        } else if (s.layout === "conclusion") {
          slide.addText(s.title, {
            x: 0.7,
            y: 0.75,
            w: 8.6,
            h: 0.65,
            fontSize: 24,
            bold: true,
            color: titleColor,
          });
          if (s.quote) {
            slide.addShape(pptx.ShapeType.roundRect, {
              x: 0.7,
              y: 1.55,
              w: 8.6,
              h: 1.35,
              fill: { color: cardBgColor },
              line: { color: cardBorderColor, width: 1 },
              rectRadius: 0.08,
            });
            slide.addText(`"${s.quote}"`, {
              x: 0.95,
              y: 1.68,
              w: 8.1,
              h: 1.1,
              fontSize: 15,
              italic: true,
              color: titleColor,
              valign: "middle",
            });
          }
          if (s.bullets?.length > 0) {
            const items = s.bullets.map((b) => ({
              text: b,
              options: { bullet: true, breakLine: true },
            }));
            slide.addText(items, {
              x: 0.7,
              y: 3.15,
              w: 8.6,
              h: 1.8,
              fontSize: 13,
              color: textColor,
              valign: "top",
            });
          }
        } else {
          const splitImg = imageCache.get(s.imageUrl);
          const leftW = splitImg ? 4.9 : 8.6;
          slide.addText(s.title, {
            x: 0.7,
            y: 0.7,
            w: leftW,
            h: 0.85,
            fontSize: 22,
            bold: true,
            color: titleColor,
            valign: "top",
          });
          if (s.subtitle) {
            slide.addText(s.subtitle, {
              x: 0.7,
              y: 1.6,
              w: leftW,
              h: 0.45,
              fontSize: 13,
              color: mutedColor,
              valign: "top",
            });
          }
          if (s.bullets?.length > 0) {
            const items = s.bullets.map((b) => ({
              text: b,
              options: { bullet: true, breakLine: true },
            }));
            slide.addText(items, {
              x: 0.7,
              y: 2.2,
              w: leftW,
              h: 2.7,
              fontSize: 13,
              color: textColor,
              valign: "top",
            });
          }
          if (splitImg) {
            slide.addImage({
              data: splitImg,
              x: 5.95,
              y: 0.85,
              w: 3.35,
              h: 4.0,
              sizing: { type: "cover", w: 3.35, h: 4.0 },
            });
          }
        }

        // Pastki satr
        slide.addText("Hatify Taqdimot", {
          x: 0.7,
          y: 5.2,
          w: 3.0,
          h: 0.28,
          fontSize: 9.5,
          color: mutedColor,
        });
        slide.addText(`${idx + 1} / ${slides.length}`, {
          x: 8.5,
          y: 5.2,
          w: 0.8,
          h: 0.28,
          fontSize: 9.5,
          color: mutedColor,
          align: "right",
        });
      });

      await pptx.writeFile({ fileName: `${slaydText || "Taqdimot"}.pptx` });
      toast.success("PowerPoint (.pptx) fayli yuklab olindi!");
    } catch (e) {
      console.error("PPTX eksport xatosi:", e);
      toast.error("PPTX eksport qilishda xatolik yuz berdi.");
    } finally {
      setIsExporting(false);
    }
  };

  const handleBackToNew = async () => {
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
      if (slides && hasAuth) {
        await syncDeckToCloud(slides, slaydText, currentTheme.id, activeDeckId);
      }
    }
    removeStorageKeys([DRAFT_KEY]);
    lastSyncedSignatureRef.current = null;
    setActiveDeckId(null);
    setSaveStatus("idle");
    setSlides(null);
    setSlaydText("");
    setActiveSlideIndex(0);
    setIsPresenting(false);
  };

  const handleOpenSavedDeck = async (deckId, presentDirectly = false) => {
    if (!deckId || openingDeckId) return;
    setOpeningDeckId(deckId);
    try {
      const res = await getSlideDeckById(deckId);
      const deck = res?.deck;
      if (!deck || !Array.isArray(deck.slides) || deck.slides.length === 0) {
        toast.error("Taqdimot tarkibi topilmadi");
        return;
      }
      const hydrated = hydrateSlidesFromDb(deck.slides);
      const theme = THEMES.find((t) => t.id === deck.themeId) || THEMES[0];
      lastSyncedSignatureRef.current = buildDeckSyncSignature(
        deck.title || "",
        theme.id,
        serializeSlidesForDb(hydrated),
      );
      setActiveDeckId(deck._id);
      setSlaydText(deck.title || "");
      setCurrentTheme(theme);
      setSlides(hydrated);
      setActiveSlideIndex(0);
      setSaveStatus("saved");
      if (presentDirectly) {
        setPresentIndex(0);
        setIsPresenting(true);
      }
    } catch (err) {
      toast.error(err?.message || "Taqdimotni ochishda xatolik yuz berdi");
    } finally {
      setOpeningDeckId(null);
    }
  };

  const handleDeleteSavedDeck = async (deckId) => {
    if (!deckId || deletingDeckId) return;
    setDeletingDeckId(deckId);
    try {
      await deleteSlideDeck(deckId);
      setSavedDecks((prev) => prev.filter((d) => d._id !== deckId));
      setConfirmDeleteId(null);
      if (activeDeckId === deckId) {
        setActiveDeckId(null);
        removeStorageKeys([DRAFT_KEY]);
      }
      toast.success("Taqdimot o'chirildi");
    } catch (err) {
      toast.error(err?.message || "Taqdimotni o'chirishda xatolik");
    } finally {
      setDeletingDeckId(null);
    }
  };

  const renderSlideBody = (slide, sIdx, readOnly = false) => {
    const isCover = slide.layout === "cover";

    if (isCover) {
      return (
        <div className="layout-cover-grid">
          <div className="layout-cover-left">
            <div className="cover-hero-text">
              <AutoTextarea
                value={slide.title}
                readOnly={readOnly}
                onChange={(e) =>
                  updateSlideField(sIdx, "title", e.target.value)
                }
                className="editable-title cover-title"
                placeholder="Taqdimot sarlavhasi..."
                ariaLabel="Muqova sarlavhasi"
              />
              <AutoTextarea
                value={slide.subtitle || ""}
                readOnly={readOnly}
                onChange={(e) =>
                  updateSlideField(sIdx, "subtitle", e.target.value)
                }
                className="editable-subtitle cover-subtitle"
                placeholder="Taqdimot asosiy g'oyasi..."
                ariaLabel="Muqova taglavhasi"
              />
            </div>

            <div className="cover-agenda-box">
              {slide.bullets?.map((bullet, bIdx) => (
                <div key={bIdx} className="bullet-row">
                  <span className="bullet-marker" />
                  <AutoTextarea
                    value={bullet}
                    readOnly={readOnly}
                    onChange={(e) => updateBullet(sIdx, bIdx, e.target.value)}
                    className="editable-bullet-input"
                    ariaLabel={`Kirish bandi ${bIdx + 1}`}
                  />
                  {!readOnly && (
                    <button
                      type="button"
                      className="remove-bullet-btn"
                      onClick={() => removeBullet(sIdx, bIdx)}
                      title="O'chirish"
                    >
                      <IoClose />
                    </button>
                  )}
                </div>
              ))}
              {!readOnly && (
                <button
                  type="button"
                  className="add-bullet-btn"
                  onClick={() => addBullet(sIdx)}
                >
                  <IoAdd /> Kirish bandi qo'shish
                </button>
              )}
            </div>
          </div>

          <div className="cover-visual-frame">
            <SlideVisualFrame
              key={slide.imageUrl || sIdx}
              src={slide.imageUrl}
              fallbackSrc={
                SLIDE_IMAGE_MAP[
                  slide.imageKey || pickContextualSlideImageKey(slide, sIdx)
                ]
              }
              alt={slide.title || "Taqdimot muqovasi"}
              readOnly={readOnly}
              isSwapping={swappingSlideIndex === sIdx}
              onSwap={() => refreshSlideImage(sIdx)}
            />
          </div>
        </div>
      );
    }

    return (
      <div className="slide-main-body">
        <div className="slide-heading-group">
          <AutoTextarea
            value={slide.title}
            readOnly={readOnly}
            onChange={(e) => updateSlideField(sIdx, "title", e.target.value)}
            className="editable-title"
            placeholder="Slayd sarlavhasi..."
            ariaLabel="Slayd sarlavhasi"
          />
          {(slide.subtitle || !readOnly) && (
            <AutoTextarea
              value={slide.subtitle || ""}
              readOnly={readOnly}
              onChange={(e) =>
                updateSlideField(sIdx, "subtitle", e.target.value)
              }
              className="editable-subtitle"
              placeholder="Taglavha yoki qisqacha izoh..."
              ariaLabel="Slayd taglavhasi"
            />
          )}
        </div>

        {/* CARDS LAYOUT */}
        {slide.layout === "cards" && (
          <div className="gamma-cards-grid">
            {slide.cards?.map((card, cIdx) => (
              <div key={cIdx} className="gamma-card-item">
                <div className="card-item-header">
                  <span className="card-item-num">
                    {String(cIdx + 1).padStart(2, "0")}
                  </span>
                </div>
                <AutoTextarea
                  value={card.title}
                  readOnly={readOnly}
                  onChange={(e) =>
                    updateCardField(sIdx, cIdx, "title", e.target.value)
                  }
                  className="editable-card-title"
                  placeholder="Karta nomi..."
                  ariaLabel={`Karta ${cIdx + 1} sarlavhasi`}
                />
                <AutoTextarea
                  value={card.desc}
                  readOnly={readOnly}
                  onChange={(e) =>
                    updateCardField(sIdx, cIdx, "desc", e.target.value)
                  }
                  className="editable-card-desc"
                  placeholder="Tahliliy ta'rif..."
                  ariaLabel={`Karta ${cIdx + 1} tavsifi`}
                />
              </div>
            ))}
          </div>
        )}

        {/* STATS LAYOUT */}
        {slide.layout === "stats" && (
          <div className="gamma-stats-grid">
            {slide.stats?.map((stat, stIdx) => (
              <div key={stIdx} className="gamma-stat-card">
                <AutoTextarea
                  value={stat.value}
                  readOnly={readOnly}
                  onChange={(e) =>
                    updateStatField(sIdx, stIdx, "value", e.target.value)
                  }
                  className="editable-stat-value"
                  placeholder="85%"
                  ariaLabel={`Ko'rsatkich ${stIdx + 1} qiymati`}
                />
                <div className="stat-divider-line" />
                <AutoTextarea
                  value={stat.label}
                  readOnly={readOnly}
                  onChange={(e) =>
                    updateStatField(sIdx, stIdx, "label", e.target.value)
                  }
                  className="editable-stat-label"
                  placeholder="Ko'rsatkich nomi..."
                  ariaLabel={`Ko'rsatkich ${stIdx + 1} nomi`}
                />
                <AutoTextarea
                  value={stat.desc}
                  readOnly={readOnly}
                  onChange={(e) =>
                    updateStatField(sIdx, stIdx, "desc", e.target.value)
                  }
                  className="editable-stat-desc"
                  placeholder="Tahliliy izoh..."
                  ariaLabel={`Ko'rsatkich ${stIdx + 1} izohi`}
                />
              </div>
            ))}
          </div>
        )}

        {/* PROCESS LAYOUT */}
        {slide.layout === "process" && (
          <div className="gamma-process-grid">
            {slide.steps?.map((stepItem, spIdx) => (
              <div key={spIdx} className="gamma-process-step">
                <div className="process-step-header">
                  <span className="step-num-label">
                    {stepItem.step || String(spIdx + 1).padStart(2, "0")}
                    -BOSQICH
                  </span>
                  {spIdx < slide.steps.length - 1 && (
                    <span className="process-arrow-hint" aria-hidden="true">
                      <IoChevronForward />
                    </span>
                  )}
                </div>
                <AutoTextarea
                  value={stepItem.title}
                  readOnly={readOnly}
                  onChange={(e) =>
                    updateStepField(sIdx, spIdx, "title", e.target.value)
                  }
                  className="editable-card-title"
                  placeholder="Bosqich nomi..."
                  ariaLabel={`Bosqich ${spIdx + 1} nomi`}
                />
                <AutoTextarea
                  value={stepItem.desc}
                  readOnly={readOnly}
                  onChange={(e) =>
                    updateStepField(sIdx, spIdx, "desc", e.target.value)
                  }
                  className="editable-card-desc"
                  placeholder="Bosqich tavsifi..."
                  ariaLabel={`Bosqich ${spIdx + 1} tavsifi`}
                />
              </div>
            ))}
          </div>
        )}

        {/* COMPARISON LAYOUT */}
        {slide.layout === "comparison" && (
          <div className="gamma-comparison-grid">
            {slide.columns?.map((col, colIdx) => (
              <div
                key={colIdx}
                className={`gamma-comparison-col ${
                  colIdx === 1 ? "col-recommended" : ""
                }`}
              >
                <div className="comparison-col-header-row">
                  {colIdx === 1 && (
                    <IoCheckmarkOutline
                      style={{
                        color: "var(--s-accent)",
                        fontSize: 18,
                        flexShrink: 0,
                      }}
                      aria-hidden="true"
                    />
                  )}
                  <AutoTextarea
                    value={col.title}
                    readOnly={readOnly}
                    onChange={(e) =>
                      updateColumnTitle(sIdx, colIdx, e.target.value)
                    }
                    className="comparison-col-header"
                    placeholder="Ustun sarlavhasi..."
                    ariaLabel={`Ustun ${colIdx + 1} sarlavhasi`}
                  />
                </div>
                <div className="editable-bullets">
                  {col.points?.map((pt, pIdx) => (
                    <div key={pIdx} className="bullet-row">
                      <span className="bullet-marker" />
                      <AutoTextarea
                        value={pt}
                        readOnly={readOnly}
                        onChange={(e) =>
                          updateColumnPoint(sIdx, colIdx, pIdx, e.target.value)
                        }
                        className="editable-bullet-input"
                        ariaLabel={`Taqqoslash bandi ${pIdx + 1}`}
                      />
                      {!readOnly && (
                        <button
                          type="button"
                          className="remove-bullet-btn"
                          onClick={() => removeColumnPoint(sIdx, colIdx, pIdx)}
                          title="O'chirish"
                        >
                          <IoClose />
                        </button>
                      )}
                    </div>
                  ))}
                  {!readOnly && (
                    <button
                      type="button"
                      className="add-bullet-btn"
                      onClick={() => addColumnPoint(sIdx, colIdx)}
                    >
                      <IoAdd /> Band qo'shish
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* CONCLUSION LAYOUT */}
        {slide.layout === "conclusion" && (
          <div className="gamma-conclusion-box">
            <div className="quote-bubble">
              <svg
                className="quote-mark-svg"
                width="26"
                height="26"
                viewBox="0 0 24 24"
                fill="currentColor"
                aria-hidden="true"
              >
                <path d="M9.983 3v7.391c0 5.704-3.731 9.57-8.983 10.609l-.995-2.151c2.432-.917 3.995-3.638 3.995-5.849h-4v-10h9.983zm14.017 0v7.391c0 5.704-3.748 9.571-9 10.609l-.996-2.151c2.433-.917 3.996-3.638 3.996-5.849h-3.983v-10h9.983z" />
              </svg>
              <AutoTextarea
                value={slide.quote || ""}
                readOnly={readOnly}
                onChange={(e) =>
                  updateSlideField(sIdx, "quote", e.target.value)
                }
                className="editable-quote"
                placeholder="Asosiy yakuniy iqtibos yoki xulosa..."
                ariaLabel="Yakuniy iqtibos"
              />
            </div>

            <div
              className={`conclusion-bullets-grid ${
                (slide.bullets?.length || 0) <= 1 ? "single-col" : ""
              }`}
            >
              {slide.bullets?.map((bullet, bIdx) => (
                <div key={bIdx} className="bullet-row conclusion-takeaway-item">
                  <span className="bullet-marker" />
                  <AutoTextarea
                    value={bullet}
                    readOnly={readOnly}
                    onChange={(e) => updateBullet(sIdx, bIdx, e.target.value)}
                    className="editable-bullet-input"
                    ariaLabel={`Xulosa bandi ${bIdx + 1}`}
                  />
                  {!readOnly && (
                    <button
                      type="button"
                      className="remove-bullet-btn"
                      onClick={() => removeBullet(sIdx, bIdx)}
                      title="O'chirish"
                    >
                      <IoClose />
                    </button>
                  )}
                </div>
              ))}
            </div>

            {!readOnly && (
              <button
                type="button"
                className="add-bullet-btn"
                onClick={() => addBullet(sIdx)}
              >
                <IoAdd /> Xulosa bandi qo'shish
              </button>
            )}
          </div>
        )}

        {/* SPLIT LAYOUT */}
        {slide.layout === "split" && (
          <div className="slide-body-grid">
            <div className="slide-text-area">
              <div className="editable-bullets">
                {slide.bullets?.map((bullet, bIdx) => (
                  <div key={bIdx} className="bullet-row">
                    <span className="bullet-marker" />
                    <AutoTextarea
                      value={bullet}
                      readOnly={readOnly}
                      onChange={(e) => updateBullet(sIdx, bIdx, e.target.value)}
                      className="editable-bullet-input"
                      ariaLabel={`Band ${bIdx + 1}`}
                    />
                    {!readOnly && (
                      <button
                        type="button"
                        className="remove-bullet-btn"
                        onClick={() => removeBullet(sIdx, bIdx)}
                        title="O'chirish"
                      >
                        <IoClose />
                      </button>
                    )}
                  </div>
                ))}
                {!readOnly && (
                  <button
                    type="button"
                    className="add-bullet-btn"
                    onClick={() => addBullet(sIdx)}
                  >
                    <IoAdd /> Tafsilot qo'shish
                  </button>
                )}
              </div>
            </div>

            <div className="slide-visual-area">
              <SlideVisualFrame
                key={slide.imageUrl || sIdx}
                src={slide.imageUrl}
                fallbackSrc={
                  SLIDE_IMAGE_MAP[
                    slide.imageKey || pickContextualSlideImageKey(slide, sIdx)
                  ]
                }
                alt={slide.title || "Slayd illyustratsiyasi"}
                readOnly={readOnly}
                isSwapping={swappingSlideIndex === sIdx}
                onSwap={() => refreshSlideImage(sIdx)}
              />
            </div>
          </div>
        )}
      </div>
    );
  };

  // ================= TAQDIMOT ISH MAYDONI =================
  if (slides) {
    const themeVars = getThemeVars(currentTheme);
    const activeSlideForPresent = slides[presentIndex] || slides[0];

    return (
      <div className="gamma-workspace">
        <header className="gamma-topbar">
          <div className="gamma-topbar-left">
            <button
              type="button"
              className="gamma-icon-btn"
              onClick={handleBackToNew}
              title="Yangi taqdimot yaratishga qaytish"
            >
              <IoArrowBack />
            </button>
            <div className="gamma-doc-meta">
              <span className="gamma-doc-title" title={slaydText}>
                {slaydText || "Taqdimot"}
              </span>
              <span className="gamma-doc-count">
                {slides.length} slayd · {currentTheme.name}
                {saveStatus === "saving" && " · Saqlanmoqda..."}
                {saveStatus === "saved" && " · Saqlandi"}
                {saveStatus === "error" && (
                  <>
                    {" · "}
                    <button
                      type="button"
                      className="gamma-save-retry-link"
                      onClick={() =>
                        syncDeckToCloud(
                          slides,
                          slaydText,
                          currentTheme.id,
                          activeDeckId,
                        )
                      }
                    >
                      Saqlanmadi (qayta urinish)
                    </button>
                  </>
                )}
              </span>
            </div>
          </div>

          <div
            className="gamma-themes"
            role="tablist"
            aria-label="Taqdimot mavzulari"
          >
            <span className="theme-icon-wrap" aria-hidden="true">
              <IoColorPaletteOutline />
            </span>
            {THEMES.map((theme) => (
              <button
                key={theme.id}
                type="button"
                role="tab"
                aria-selected={currentTheme.id === theme.id}
                className={`theme-tab-btn ${
                  currentTheme.id === theme.id ? "active" : ""
                }`}
                onClick={() => setCurrentTheme(theme)}
              >
                <span
                  className="theme-dot"
                  style={{
                    backgroundColor: theme.isDark ? theme.bg : theme.accent,
                    borderColor: theme.accent,
                  }}
                />
                {theme.name}
              </button>
            ))}
          </div>

          <div className="gamma-actions">
            <button
              type="button"
              className="gamma-btn-present"
              onClick={() => {
                setPresentIndex(activeSlideIndex);
                setIsPresenting(true);
              }}
              title="To'liq ekranda namoyish qilish"
            >
              <IoPlayOutline />
              <span>Namoyish</span>
            </button>
            <button
              type="button"
              className="gamma-btn-secondary"
              onClick={() => window.print()}
              title="PDF qilib saqlash yoki chop etish"
            >
              <IoPrintOutline />
              <span className="btn-label-hide-xs">PDF</span>
            </button>
            <button
              type="button"
              className="gamma-btn-primary"
              onClick={exportToPPTX}
              disabled={isExporting}
              title="PowerPoint .pptx formatida yuklab olish"
            >
              <IoDownloadOutline />
              <span>{isExporting ? "Yuklanmoqda..." : "PPTX"}</span>
            </button>
          </div>
        </header>

        <div className="gamma-main">
          <aside className="gamma-sidebar">
            <div className="gamma-sidebar-list">
              {slides.map((slide, index) => (
                <div
                  key={slide.id || index}
                  className={`gamma-thumb ${
                    activeSlideIndex === index ? "active" : ""
                  }`}
                  onClick={() => {
                    setActiveSlideIndex(index);
                    document
                      .getElementById(`slide-card-${index}`)
                      ?.scrollIntoView({ behavior: "smooth", block: "center" });
                  }}
                >
                  <span className="thumb-number">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <div
                    className="thumb-preview"
                    style={{
                      backgroundColor: currentTheme.bg,
                      color: currentTheme.titleColor,
                      borderColor: currentTheme.cardBorder,
                    }}
                  >
                    <span
                      className="thumb-accent-line"
                      style={{ backgroundColor: currentTheme.accent }}
                    />
                    <p className="thumb-title">{slide.title}</p>
                    <span
                      className="thumb-layout-label"
                      style={{ color: currentTheme.accent }}
                    >
                      {LAYOUT_LABELS[slide.layout] || slide.layout}
                    </span>
                  </div>

                  <div className="thumb-controls">
                    {index > 0 && (
                      <button
                        type="button"
                        className="thumb-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          moveSlide(index, -1);
                        }}
                        title="Yuqoriga"
                      >
                        <IoArrowUpOutline />
                      </button>
                    )}
                    {index < slides.length - 1 && (
                      <button
                        type="button"
                        className="thumb-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          moveSlide(index, 1);
                        }}
                        title="Pastga"
                      >
                        <IoArrowDownOutline />
                      </button>
                    )}
                    {slides.length > 1 && (
                      <button
                        type="button"
                        className="thumb-btn delete"
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteSlide(index);
                        }}
                        title="O'chirish"
                      >
                        <IoTrashOutline />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <button
              type="button"
              className="gamma-add-slide-btn"
              onClick={addNewSlide}
            >
              <IoAdd /> Slayd qo'shish
            </button>
          </aside>

          <main className="gamma-canvas">
            {slides.map((slide, sIdx) => {
              const isSelected = activeSlideIndex === sIdx;

              return (
                <section
                  key={slide.id || sIdx}
                  id={`slide-card-${sIdx}`}
                  className={`gamma-slide-card layout-${slide.layout} ${
                    currentTheme.isDark ? "is-dark-theme" : ""
                  } ${isSelected ? "selected-card" : ""}`}
                  style={themeVars}
                  onClick={() => setActiveSlideIndex(sIdx)}
                >
                  <div className="slide-top-bar">
                    <div className="slide-header-info">
                      <span className="slide-index-tag">
                        {String(sIdx + 1).padStart(2, "0")}
                      </span>
                      <span className="slide-sep" aria-hidden="true">
                        /
                      </span>
                      <input
                        type="text"
                        className="editable-badge-input"
                        value={slide.badge || ""}
                        onChange={(e) =>
                          updateSlideField(sIdx, "badge", e.target.value)
                        }
                        placeholder="Bo'lim..."
                        aria-label="Bo'lim nomi"
                      />
                    </div>

                    <div className="slide-quick-toolbar">
                      <select
                        className="layout-picker-select"
                        value={slide.layout}
                        onChange={(e) =>
                          changeSlideLayout(sIdx, e.target.value)
                        }
                        title="Slayd tartibini (layout) o'zgartirish"
                      >
                        <option value="cover">Muqova</option>
                        <option value="cards">Kartalar</option>
                        <option value="stats">Statistika</option>
                        <option value="split">Matn va Surat</option>
                        <option value="process">Bosqichlar</option>
                        <option value="comparison">Taqqoslash</option>
                        <option value="conclusion">Xulosa</option>
                      </select>

                      {sIdx > 0 && (
                        <button
                          type="button"
                          className="card-action-btn"
                          onClick={(e) => {
                            e.stopPropagation();
                            moveSlide(sIdx, -1);
                          }}
                          title="Yuqoriga surish"
                        >
                          <IoArrowUpOutline />
                        </button>
                      )}
                      {sIdx < slides.length - 1 && (
                        <button
                          type="button"
                          className="card-action-btn"
                          onClick={(e) => {
                            e.stopPropagation();
                            moveSlide(sIdx, 1);
                          }}
                          title="Pastga surish"
                        >
                          <IoArrowDownOutline />
                        </button>
                      )}
                      {slides.length > 1 && (
                        <button
                          type="button"
                          className="card-action-btn delete"
                          onClick={(e) => {
                            e.stopPropagation();
                            deleteSlide(sIdx);
                          }}
                          title="Slaydni o'chirish"
                        >
                          <IoTrashOutline />
                        </button>
                      )}
                    </div>
                  </div>

                  {renderSlideBody(slide, sIdx, false)}

                  <div className="slide-footer-row">
                    <span>{slaydText || "Hatify Taqdimot"}</span>
                    <span className="slide-footer-num">
                      {sIdx + 1} / {slides.length}
                    </span>
                  </div>
                </section>
              );
            })}
          </main>
        </div>

        {/* TO'LIQ EKRANLI NAMOYISH OYNASI */}
        {isPresenting && activeSlideForPresent && (
          <div className="present-overlay" role="dialog" aria-modal="true">
            <div className="present-stage">
              <div
                key={activeSlideForPresent.id || presentIndex}
                className={`gamma-slide-card present-slide-card layout-${
                  activeSlideForPresent.layout
                } ${currentTheme.isDark ? "is-dark-theme" : ""}`}
                style={themeVars}
              >
                <div className="slide-top-bar">
                  <div className="slide-header-info">
                    <span className="slide-index-tag">
                      {String(presentIndex + 1).padStart(2, "0")}
                    </span>
                    <span className="slide-sep" aria-hidden="true">
                      /
                    </span>
                    <span
                      style={{
                        fontSize: 12,
                        fontWeight: 700,
                        letterSpacing: "0.05em",
                        textTransform: "uppercase",
                        color: currentTheme.accent,
                      }}
                    >
                      {activeSlideForPresent.badge ||
                        LAYOUT_LABELS[activeSlideForPresent.layout]}
                    </span>
                  </div>
                </div>

                {renderSlideBody(activeSlideForPresent, presentIndex, true)}

                <div className="slide-footer-row">
                  <span>{slaydText || "Hatify Taqdimot"}</span>
                  <span className="slide-footer-num">
                    {presentIndex + 1} / {slides.length}
                  </span>
                </div>
              </div>
            </div>

            <div className="present-controls-bar">
              <button
                type="button"
                className="present-nav-btn"
                disabled={presentIndex <= 0}
                onClick={() => setPresentIndex((p) => Math.max(0, p - 1))}
                title="Oldingi slayd (←)"
              >
                <IoChevronBack />
              </button>
              <span className="present-counter">
                {presentIndex + 1} / {slides.length}
              </span>
              <div className="present-progress-track">
                <div
                  className="present-progress-fill"
                  style={{
                    width: `${((presentIndex + 1) / slides.length) * 100}%`,
                    backgroundColor: currentTheme.accent,
                  }}
                />
              </div>
              <button
                type="button"
                className="present-nav-btn"
                disabled={presentIndex >= slides.length - 1}
                onClick={() =>
                  setPresentIndex((p) => Math.min(slides.length - 1, p + 1))
                }
                title="Keyingi slayd (→)"
              >
                <IoChevronForward />
              </button>
              <button
                type="button"
                className="present-nav-btn"
                onClick={() => setIsPresenting(false)}
                title="Namoyishni yopish (Esc)"
              >
                <IoClose /> Chiqish
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ================= BOSHLANG'ICH YARATISH OYNASI =================
  return (
    <div className="create-slayd-container">
      <div className="create-top-row">
        <button
          type="button"
          className="create-back-btn"
          onClick={() => navigate(-1)}
          title="Ortga qaytish"
        >
          <IoArrowBack />
        </button>
      </div>

      <div className="create-header-text">
        <span className="create-kicker">Taqdimot studiyasi</span>
        <h2>Professional slaydlarni bir necha soniyada yarating</h2>
      </div>

      <div className="create-composer-card">
        <div className="create-controls-bar">
          <div className="slide-dropdown-wrapper" ref={dropdownRef}>
            <button
              type="button"
              className="create-count-trigger"
              onClick={() => setShowSlideList(!showSlideList)}
              disabled={loading}
            >
              <span>{selectedCount} slayd</span>
              <IoChevronDown />
            </button>

            {showSlideList && (
              <div className="board-container">
                {slideOptions.map((item) => {
                  const isLocked = item.proOnly && !userIsPro;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className={`${
                        selectedCount === item.num ? "active-count" : ""
                      } ${isLocked ? "pro-locked-option" : ""}`}
                      onClick={() => {
                        if (isLocked) {
                          setShowSlideList(false);
                          setShowProModal(true);
                          return;
                        }
                        setSelectedCount(item.num);
                        setShowSlideList(false);
                      }}
                    >
                      <span>{item.num} slayd</span>
                      <span
                        className={`count-tier-note ${
                          item.proOnly
                            ? isLocked
                              ? "is-pro-locked"
                              : "is-pro-active"
                            : ""
                        }`}
                      >
                        {isLocked && <IoLockClosedOutline aria-hidden="true" />}
                        {item.note}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="create-theme-picker-inline">
            <span className="create-theme-label">Uslub:</span>
            {THEMES.map((theme) => (
              <button
                key={theme.id}
                type="button"
                className={`create-theme-swatch-btn ${
                  currentTheme.id === theme.id ? "active" : ""
                }`}
                onClick={() => setCurrentTheme(theme)}
              >
                <span
                  className="swatch-chip"
                  style={{
                    backgroundColor: theme.isDark ? theme.bg : theme.accent,
                  }}
                />
                {theme.name}
              </button>
            ))}
          </div>
        </div>

        <div className="create-slayd-input">
          <input
            type="text"
            placeholder="Taqdimot mavzusini kiriting (masalan: Sun'iy intellekt va ta'lim)..."
            value={slaydText}
            onChange={(e) => setSlaydText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !loading) {
                handleCreateSlayd();
              }
            }}
            disabled={loading}
          />
          {slaydText && !loading && (
            <button
              type="button"
              className="input-clear-btn"
              onClick={() => setSlaydText("")}
              title="Tozalash"
            >
              <IoClose />
            </button>
          )}
        </div>

        {!loading && (
          <div className="quick-topics-wrapper">
            <span className="quick-topics-label">Tayyor mavzu g'oyalari:</span>
            <div className="quick-topics-list">
              {SUGGESTED_SLIDE_TOPICS.map((topic, i) => (
                <button
                  key={i}
                  type="button"
                  className="quick-topic-chip"
                  onClick={() => setSlaydText(topic)}
                >
                  {topic}
                </button>
              ))}
            </div>
          </div>
        )}

        {loading ? (
          <div className="create-loading-state">
            <div className="loading-spinner-ring" />
            <p className="loading-status-text">{loadingStep}</p>
          </div>
        ) : (
          <div className="create-submit-row">
            <button
              type="button"
              onClick={handleCreateSlayd}
              className="create-slyde"
              disabled={loading || !slaydText.trim()}
            >
              <IoSparkles />
              <span>Taqdimot yaratish</span>
            </button>
          </div>
        )}
      </div>

      {/* SAQLANGAN TAQDIMOTLAR RO'YXATI */}
      <section
        className="saved-decks-section"
        aria-label="Saqlangan taqdimotlar"
      >
        <div className="saved-decks-header">
          <div className="saved-decks-heading-group">
            <h3>Saqlangan taqdimotlar</h3>
            {hasAuth && !decksLoading && savedDecks.length > 0 && (
              <span className="saved-decks-count">{savedDecks.length} ta</span>
            )}
          </div>

          {hasAuth && savedDecks.length >= 4 && (
            <div className="saved-decks-search">
              <IoSearchOutline
                className="saved-search-icon"
                aria-hidden="true"
              />
              <input
                type="text"
                value={deckSearch}
                onChange={(e) => setDeckSearch(e.target.value)}
                placeholder="Taqdimot qidirish..."
                aria-label="Saqlangan taqdimotlarni qidirish"
              />
              {deckSearch && (
                <button
                  type="button"
                  className="saved-search-clear"
                  onClick={() => setDeckSearch("")}
                  title="Tozalash"
                >
                  <IoClose />
                </button>
              )}
            </div>
          )}
        </div>

        {!hasAuth ? (
          <div className="saved-decks-empty-card">
            <IoDocumentsOutline
              className="saved-empty-icon"
              aria-hidden="true"
            />
            <div className="saved-empty-copy">
              <h4>Taqdimotlaringizni saqlash uchun tizimga kiring</h4>
              <p>
                Shaxsiy hisobingiz bilan kirganingizda yaratgan barcha
                slaydlaringiz avtomatik tarzda saqlanadi va shu yerda ko'rinadi.
              </p>
            </div>
          </div>
        ) : decksLoading ? (
          <div className="saved-decks-grid">
            {[0, 1, 2].map((skeletonIdx) => (
              <div key={skeletonIdx} className="saved-deck-skeleton">
                <div className="skeleton-preview" />
                <div className="skeleton-body">
                  <div className="skeleton-line wide" />
                  <div className="skeleton-line short" />
                </div>
              </div>
            ))}
          </div>
        ) : decksError ? (
          <div className="saved-decks-empty-card is-error">
            <div className="saved-empty-copy">
              <h4>Saqlangan taqdimotlarni yuklab bo'lmadi</h4>
              <p>{decksError}</p>
            </div>
            <button
              type="button"
              className="saved-retry-btn"
              onClick={loadSavedDecks}
            >
              <IoRefreshOutline /> Qayta yuklash
            </button>
          </div>
        ) : savedDecks.length === 0 ? (
          <div className="saved-decks-empty-card">
            <IoFolderOpenOutline
              className="saved-empty-icon"
              aria-hidden="true"
            />
            <div className="saved-empty-copy">
              <h4>Hozircha Taqdimotlar yo'q</h4>
              <p>
                Yuqoridan mavzu kiriting va birinchi taqdimotingizni yarating
              </p>
            </div>
          </div>
        ) : (
          (() => {
            const q = deckSearch.trim().toLowerCase();
            const filteredDecks = q
              ? savedDecks.filter((d) =>
                  (d.title || "").toLowerCase().includes(q),
                )
              : savedDecks;

            if (filteredDecks.length === 0) {
              return (
                <div className="saved-decks-empty-card">
                  <div className="saved-empty-copy">
                    <h4>Mos taqdimot topilmadi</h4>
                    <p>
                      "{deckSearch}" so'rovi bo'yicha saqlangan slayd topilmadi.
                    </p>
                  </div>
                </div>
              );
            }

            return (
              <div className="saved-decks-grid">
                {filteredDecks.map((deck) => {
                  const theme =
                    THEMES.find((t) => t.id === deck.themeId) || THEMES[0];
                  const preview = deck.preview || {};
                  const fallbackPreviewImage =
                    preview.imageKey && SLIDE_IMAGE_MAP[preview.imageKey]
                      ? SLIDE_IMAGE_MAP[preview.imageKey]
                      : null;
                  const remotePreviewImage = isRemoteProxyImageUrl(
                    preview.imageUrl,
                  )
                    ? preview.imageUrl
                    : null;
                  const isOpening = openingDeckId === deck._id;
                  const isConfirmingDelete = confirmDeleteId === deck._id;
                  const isDeleting = deletingDeckId === deck._id;
                  const dateLabel = formatDeckDate(
                    deck.updatedAt || deck.createdAt,
                  );

                  return (
                    <article key={deck._id} className="saved-deck-card">
                      <button
                        type="button"
                        className="saved-deck-preview"
                        style={{
                          backgroundColor: theme.bg,
                          color: theme.titleColor,
                          borderBottomColor: theme.hairline,
                        }}
                        onClick={() => handleOpenSavedDeck(deck._id, false)}
                        disabled={Boolean(openingDeckId)}
                        title="Taqdimotni ochish"
                      >
                        <span
                          className="saved-preview-accent"
                          style={{ backgroundColor: theme.accent }}
                        />
                        <div className="saved-preview-inner">
                          <div className="saved-preview-text">
                            <span
                              className="saved-preview-kicker"
                              style={{ color: theme.accent }}
                            >
                              {preview.badge || "Taqdimot"}
                            </span>
                            <h4
                              className="saved-preview-title"
                              style={{ fontFamily: theme.titleFont }}
                            >
                              {preview.title || deck.title}
                            </h4>
                            {preview.subtitle && (
                              <p
                                className="saved-preview-sub"
                                style={{ color: theme.mutedColor }}
                              >
                                {preview.subtitle}
                              </p>
                            )}
                          </div>
                          <SavedDeckPreviewThumb
                            imageUrl={remotePreviewImage}
                            fallbackUrl={fallbackPreviewImage}
                            alt={deck.title}
                            borderColor={theme.cardBorder}
                          />
                        </div>
                      </button>

                      <div className="saved-deck-body">
                        <h4 className="saved-deck-title" title={deck.title}>
                          {deck.title}
                        </h4>
                        <div className="saved-deck-meta">
                          <span>{deck.slideCount} slayd</span>
                          <span aria-hidden="true">·</span>
                          <span>{theme.name}</span>
                          {dateLabel && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{dateLabel}</span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="saved-deck-actions">
                        {isConfirmingDelete ? (
                          <div className="saved-delete-confirm-row">
                            <button
                              type="button"
                              className="saved-action-danger"
                              disabled={isDeleting}
                              onClick={() => handleDeleteSavedDeck(deck._id)}
                            >
                              {isDeleting ? "O'chirilmoqda..." : "Tasdiqlash"}
                            </button>
                            <button
                              type="button"
                              className="saved-action-cancel"
                              disabled={isDeleting}
                              onClick={() => setConfirmDeleteId(null)}
                            >
                              Bekor
                            </button>
                          </div>
                        ) : (
                          <>
                            <button
                              type="button"
                              className="saved-action-open"
                              disabled={isOpening}
                              onClick={() =>
                                handleOpenSavedDeck(deck._id, false)
                              }
                            >
                              {isOpening ? "Ochilmoqda..." : "Ochish"}
                            </button>
                            <button
                              type="button"
                              className="saved-action-icon"
                              disabled={isOpening}
                              onClick={() =>
                                handleOpenSavedDeck(deck._id, true)
                              }
                              title="To'liq ekranda namoyish qilish"
                              aria-label="Namoyish qilish"
                            >
                              <IoPlayOutline />
                            </button>
                            <button
                              type="button"
                              className="saved-action-icon delete"
                              disabled={isOpening}
                              onClick={() => setConfirmDeleteId(deck._id)}
                              title="Taqdimotni o'chirish"
                              aria-label="Taqdimotni o'chirish"
                            >
                              <IoTrashOutline />
                            </button>
                          </>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            );
          })()
        )}
      </section>

      {showProModal && (
        <div
          className="pro-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pro-modal-title"
          onClick={() => setShowProModal(false)}
        >
          <div className="pro-modal-card" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="pro-modal-close"
              onClick={() => setShowProModal(false)}
              aria-label="Yopish"
            >
              <IoClose />
            </button>

            <div className="pro-modal-emblem" aria-hidden="true">
              <IoDiamondOutline />
            </div>

            <span className="pro-modal-kicker">Pro obuna</span>
            <h3 id="pro-modal-title">
              15 va 20 slaydli kengaytirilgan taqdimotlar
            </h3>
            <p className="pro-modal-desc">
              Bepul rejimda 5, 8, 10 va 12 slaydli taqdimotlar to'liq mavjud. 15
              va 20 slaydli chuqur tahliliy taqdimotlarni yaratish uchun Pro
              obunani faollashtiring.
            </p>

            <ul className="pro-modal-perks">
              <li>15 va 20 slaydli katta hajmli taqdimotlar</li>
              <li>Mavzuga mos real internet fotosuratlari va PPTX eksport</li>
              <li>Telegram admin orqali tezkor faollashtirish (@hatifybot)</li>
            </ul>

            <div className="pro-modal-actions">
              <button
                type="button"
                className="pro-modal-primary"
                onClick={() => {
                  setSelectedCount(12);
                  setShowProModal(false);
                }}
              >
                12 slayd bilan davom etish
              </button>
              <button
                type="button"
                className="pro-modal-secondary"
                onClick={() => setShowProModal(false)}
              >
                Yopish
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default SlaydYaratish;
