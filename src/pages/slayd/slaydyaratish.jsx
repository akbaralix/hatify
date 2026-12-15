import {
  useState,
  useEffect,
  useLayoutEffect,
  useRef,
  useCallback,
} from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "../../components/Toast/toast.js";
import {
  IoArrowBack,
  IoChevronDown,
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
  updateSlideDeck,
} from "../../api/slideApi.js";
import {
  getAuthToken,
  getCurrentUserId,
  getStoredAuthUser,
  subscribeAuthToken,
  updateStoredAuthUserFields,
} from "../../utils/authSession.js";
import { removeStorageKeys } from "../../utils/storageMigration.js";
import {
  buildDeckSyncSignature,
  getActiveSlideIndexAfterDelete,
} from "./slideStateUtils.js";
import {
  DRAFT_KEY,
  LAYOUT_LABELS,
  SUGGESTED_SLIDE_TOPICS,
  THEMES,
  createNewSlide,
  formatDeckDate,
  getThemeVars,
  hydrateSlidesFromDb,
  normalizeGeneratedSlide,
  readSavedSlideDraft,
  serializeSlidesForDb,
  withLayoutDefaults,
  buildAgendaFromSlides,
  getThemeSwatch,
} from "./slideData.js";
import { exportSlidesToPptx } from "./slidePptxExport.js";
import { formatOrdinal } from "../../utils/format.js";
import "./slayd.css";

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

  // Balandlik kenglik o'zgarganda va veb-shriftlar yuklanganda qayta o'lchanadi: aks holda
  // birinchi o'lchov kengroq zaxira shriftda olinib, sarlavha ostida bo'sh joy qolardi
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    let lastWidth = el.clientWidth;
    const ro =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => {
            if (el.clientWidth === lastWidth) return;
            lastWidth = el.clientWidth;
            resize();
          })
        : null;
    ro?.observe(el);
    const fonts = typeof document !== "undefined" ? document.fonts : null;
    let alive = true;
    fonts?.ready.then(() => alive && resize());
    fonts?.addEventListener?.("loadingdone", resize);
    return () => {
      alive = false;
      ro?.disconnect();
      fonts?.removeEventListener?.("loadingdone", resize);
    };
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

const NEW_BULLET_TEXT = "Yangi tahliliy fikr yoki ko'rsatkich...";
const NEW_COLUMN_POINT_TEXT = "Yangi taqqoslash bandi...";
const DEFAULT_THEME_ID = THEMES[0].id;
/** Bepul rejimdagi eng katta taqdimot hajmi; undan kattasi — Pro. */
const FREE_MAX_SLIDES = 12;
const DEFAULT_SLIDE_COUNT = 8;
const AUTOSAVE_DELAY_MS = 900;

const SLIDE_COUNT_OPTIONS = [
  { id: 1, num: 5, note: "Tezkor", proOnly: false },
  { id: 2, num: 8, note: "Tavsiya", proOnly: false },
  { id: 3, num: 10, note: "Standart", proOnly: false },
  { id: 4, num: 12, note: "Batafsil", proOnly: false },
  { id: 5, num: 15, note: "PRO", proOnly: true },
  { id: 6, num: 20, note: "PRO", proOnly: true },
];

function SlaydYaratish() {
  const navigate = useNavigate();
  // Qoralama faqat uni yaratgan foydalanuvchiga tiklanadi (umumiy qurilmada boshqa akkaunt ko'rmasin)
  const [initialDraft] = useState(() => readSavedSlideDraft(getCurrentUserId()));
  const [slaydText, setSlaydText] = useState(
    () => initialDraft?.slaydText || "",
  );
  const [showSlideList, setShowSlideList] = useState(false);
  const [selectedCount, setSelectedCount] = useState(DEFAULT_SLIDE_COUNT);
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
  // Namoyish: ekran o'lchami (slayd shunga moslab kattalashtiriladi) va "faol" holat
  // (sichqoncha qimirlaganda chiqish tugmasi va kursor ko'rinadi, 2 s dan keyin yashirinadi)
  const [presentViewport, setPresentViewport] = useState(() => ({
    w: typeof window !== "undefined" ? window.innerWidth : 1280,
    h: typeof window !== "undefined" ? window.innerHeight : 720,
  }));
  const [presentUiVisible, setPresentUiVisible] = useState(false);
  const presentOverlayRef = useRef(null);
  const presentCardRef = useRef(null);
  const presentFitRef = useRef(null);
  const presentUiTimerRef = useRef(null);
  const presentWheelRef = useRef({ acc: 0, lastAt: 0 });
  const presentTouchRef = useRef(null);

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
  // Yangi taqdimotning birinchi saqlanishi (create) davom etayotgan bo'lsa — uning natijasi (ID).
  // Shu vaqtda kelgan keyingi autosave ikkinchi nusxa yaratmasdan, shu ID ni yangilaydi.
  const pendingCreateRef = useRef(null);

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
          setSelectedCount((prev) =>
            prev > FREE_MAX_SLIDES ? DEFAULT_SLIDE_COUNT : prev,
          );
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
          ownerId: getCurrentUserId(),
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
        themeIdToSave || DEFAULT_THEME_ID,
        serialized,
      );
      setSaveStatus("saving");
      try {
        const payload = {
          title:
            (titleToSave || "").trim() || slidesToSave[0]?.title || "Taqdimot",
          themeId: themeIdToSave || DEFAULT_THEME_ID,
          slides: serialized,
        };
        let targetId = deckIdToUpdate;
        if (!targetId && pendingCreateRef.current) {
          targetId = await pendingCreateRef.current;
        }
        if (targetId) {
          const res = await updateSlideDeck(targetId, payload);
          lastSyncedSignatureRef.current = nextSignature;
          setSaveStatus("saved");
          return res?.deck?._id || targetId;
        }
        const createPromise = createSlideDeck(payload).then(
          (res) => res?.deck?._id || null,
        );
        pendingCreateRef.current = createPromise;
        let createdId = null;
        try {
          createdId = await createPromise;
        } finally {
          // Kutish davomida foydalanuvchi boshqa taqdimotga o'tgan bo'lsa, ID unga yozilmaydi
          const stillCurrent = pendingCreateRef.current === createPromise;
          if (stillCurrent) pendingCreateRef.current = null;
          if (stillCurrent && createdId) setActiveDeckId(createdId);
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
    }, AUTOSAVE_DELAY_MS);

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

  // ================= NAMOYISH (PRESENTATION) =================
  const slideTotal = slides?.length || 0;
  const goPresentNext = useCallback(() => {
    setPresentIndex((prev) => Math.min(Math.max(slideTotal - 1, 0), prev + 1));
  }, [slideTotal]);
  const goPresentPrev = useCallback(() => {
    setPresentIndex((prev) => Math.max(0, prev - 1));
  }, []);
  const closePresentation = useCallback(() => {
    setIsPresenting(false);
  }, []);

  const showPresentUi = useCallback(() => {
    setPresentUiVisible(true);
    clearTimeout(presentUiTimerRef.current);
    presentUiTimerRef.current = setTimeout(() => setPresentUiVisible(false), 2000);
  }, []);

  // Brauzerning haqiqiy to'liq ekran rejimi: namoyishda ekranda faqat slayd qoladi.
  // Foydalanuvchi to'liq ekrandan chiqsa (Esc, F11, telefonda tizim imo-ishorasi) namoyish ham yopiladi.
  useEffect(() => {
    if (!isPresenting) return undefined;
    let entered = false;
    const el = presentOverlayRef.current || document.documentElement;
    if (el?.requestFullscreen && !document.fullscreenElement) {
      el.requestFullscreen({ navigationUI: "hide" })
        .then(() => {
          entered = true;
        })
        .catch(() => {
          // Ruxsat berilmadi yoki qo'llab-quvvatlanmaydi (iPhone Safari) — oyna baribir butun ekranni egallaydi
        });
    }
    const onFullscreenChange = () => {
      if (document.fullscreenElement) entered = true;
      else if (entered) setIsPresenting(false);
    };
    const onResize = () =>
      setPresentViewport({ w: window.innerWidth, h: window.innerHeight });
    onResize();
    document.addEventListener("fullscreenchange", onFullscreenChange);
    window.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("fullscreenchange", onFullscreenChange);
      window.removeEventListener("resize", onResize);
      clearTimeout(presentUiTimerRef.current);
      if (document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
    };
  }, [isPresenting]);

  // Klaviatura: → ↓ Space Enter PageDown — keyingi; ← ↑ PageUp Backspace — oldingi;
  // Home / End — birinchi / oxirgi; Esc — chiqish
  useEffect(() => {
    if (!isPresenting || !slideTotal) return undefined;
    const handleKeyDown = (e) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      switch (e.key) {
        case "Escape":
          closePresentation();
          break;
        case "ArrowRight":
        case "ArrowDown":
        case "PageDown":
        case " ":
        case "Enter":
          e.preventDefault();
          goPresentNext();
          break;
        case "ArrowLeft":
        case "ArrowUp":
        case "PageUp":
        case "Backspace":
          e.preventDefault();
          goPresentPrev();
          break;
        case "Home":
          e.preventDefault();
          setPresentIndex(0);
          break;
        case "End":
          e.preventDefault();
          setPresentIndex(slideTotal - 1);
          break;
        default:
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isPresenting, slideTotal, goPresentNext, goPresentPrev, closePresentation]);

  /** Sichqoncha chap tugmasi — keyingi; sensorli ekranda chap chetni bosish — oldingi. */
  const handlePresentClick = (e) => {
    if (e.button !== 0) return;
    const isTouch = e.nativeEvent?.pointerType === "touch";
    if (isTouch && e.clientX < window.innerWidth * 0.3) goPresentPrev();
    else goPresentNext();
  };

  /** Sichqoncha o'ng tugmasi — oldingi slayd (brauzer menyusi chiqmaydi). */
  const handlePresentContextMenu = (e) => {
    e.preventDefault();
    goPresentPrev();
  };

  /**
   * G'ildirak: pastga — keyingi, yuqoriga — oldingi. Sensorli panel (touchpad) bitta
   * harakatda o'nlab kichik hodisa yuboradi — yig'ilib, bir harakatga bitta slayd o'tadi.
   */
  const handlePresentWheel = (e) => {
    const state = presentWheelRef.current;
    const now = Date.now();
    if (now - state.lastAt < 450) return;
    state.acc += e.deltaY || e.deltaX;
    if (Math.abs(state.acc) < 40) return;
    if (state.acc > 0) goPresentNext();
    else goPresentPrev();
    state.acc = 0;
    state.lastAt = now;
  };

  const handlePresentTouchStart = (e) => {
    const t = e.touches?.[0];
    presentTouchRef.current = t ? { x: t.clientX, y: t.clientY } : null;
    showPresentUi();
  };

  /** Telefonda chapga surish — keyingi, o'ngga surish — oldingi. */
  const handlePresentTouchEnd = (e) => {
    const start = presentTouchRef.current;
    const t = e.changedTouches?.[0];
    presentTouchRef.current = null;
    if (!start || !t) return;
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      e.preventDefault(); // surishdan keyin "click" ham kelib, ikki slayd o'tib ketmasin
      if (dx < 0) goPresentNext();
      else goPresentPrev();
    }
  };

  // Slayd ekranga to'liq sig'sin: matn juda ko'p bo'lsa kesilmasdan kichraytiriladi
  useLayoutEffect(() => {
    if (!isPresenting) return;
    const card = presentCardRef.current;
    const fit = presentFitRef.current;
    if (!card || !fit) return;
    // Matn maydonlari faqat oyna o'lchamida balandligini yangilaydi — kenglik o'zgarganda qo'lda
    const resizeTextareas = () => {
      fit.querySelectorAll("textarea").forEach((t) => {
        t.style.height = "auto";
        t.style.height = `${t.scrollHeight}px`;
      });
    };
    const setFitStyle = (css) => {
      fit.style.cssText = css;
    };
    const reset = () => setFitStyle("");
    reset();
    resizeTextareas();
    const cs = getComputedStyle(card);
    const availH =
      card.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    const availW =
      card.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    if (availH <= 0 || availW <= 0 || fit.offsetHeight <= availH + 1) return;

    // Kichraytirilganda matn kengroq joyga yoyiladi va qisqaradi — masshtab bir necha qadamda topiladi
    // O'lchash va kichraytirishda tarkib kartaning ichki maydoniga mutlaq joylanadi
    const box = `position: absolute; left: ${parseFloat(cs.paddingLeft)}px; top: ${parseFloat(cs.paddingTop)}px;`;
    const naturalHeightAt = (scale) => {
      setFitStyle(`${box} width: ${availW / scale}px; height: auto;`);
      resizeTextareas();
      return fit.offsetHeight;
    };
    // Binar qidiruv: tarkib sig'adigan eng katta masshtab. (Oddiy iteratsiya 1× va kichik
    // masshtab orasida tebranib qolardi: kichraytirilganda matn kengayib, qatorlar kamayadi.)
    const MIN_SCALE = 0.45;
    const fitsAt = (scale) => naturalHeightAt(scale) * scale <= availH + 0.5;
    let f = MIN_SCALE;
    if (fitsAt(1)) {
      f = 1;
    } else {
      let lo = MIN_SCALE;
      let hi = 1;
      for (let step = 0; step < 9; step += 1) {
        const mid = (lo + hi) / 2;
        if (fitsAt(mid)) lo = mid;
        else hi = mid;
      }
      f = lo;
    }
    if (f >= 0.999) {
      reset();
      resizeTextareas();
      return;
    }
    setFitStyle(`${box} width: ${availW / f}px; height: auto;`);
    resizeTextareas();
    setFitStyle(
      `${box} width: ${availW / f}px; height: ${availH / f}px; transform: scale(${f});`,
    );
  }, [isPresenting, presentIndex, presentViewport, slides, currentTheme]);

  // Mavzu almashganda shrift (masalan, Playfair) va o'lchamlar o'zgaradi — matn maydonlari
  // balandligi qayta hisoblanadi
  useLayoutEffect(() => {
    document
      .querySelectorAll(".gamma-canvas .auto-textarea")
      .forEach((t) => {
        t.style.height = "auto";
        t.style.height = `${t.scrollHeight}px`;
      });
  }, [currentTheme.id]);

  const handleCreateSlayd = async () => {
    if (!slaydText.trim()) {
      toast.info("Iltimos, taqdimot mavzusini kiriting!");
      return;
    }
    if (selectedCount > FREE_MAX_SLIDES && !userIsPro) {
      setShowProModal(true);
      return;
    }
    setLoading(true);
    setLoadingStep("Mavzu tarkibi tayyorlanmoqda...");

    try {
      const res = await generateAiSlides({
        topic: slaydText.trim(),
        count: selectedCount,
      });

      const parsed = res?.slides;
      if (Array.isArray(parsed) && parsed.length > 0) {
        const topic = slaydText.trim();
        const normalized = parsed.map((s, idx) =>
          normalizeGeneratedSlide(s, idx),
        );
        // Muqova sarlavhasi — foydalanuvchi yozgan mavzuning aynan o'zi
        if (normalized[0]?.layout === "cover") normalized[0].title = topic;

        lastSyncedSignatureRef.current = buildDeckSyncSignature(
          slaydText,
          currentTheme.id,
          serializeSlidesForDb(normalized),
        );
        pendingCreateRef.current = null;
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

  /** Bitta slaydni o'zgarmas (immutable) tarzda yangilaydi. */
  const updateSlideAt = (slideIndex, updater) => {
    setSlides((prev) =>
      prev.map((s, i) => (i === slideIndex ? updater(s) : s)),
    );
  };

  /** Reja slaydini keyingi slaydlarning joriy sarlavhalaridan qayta tuzadi. */
  const syncAgendaFromTitles = (slideIndex) => {
    setSlides((prev) =>
      prev.map((s, i) =>
        i === slideIndex
          ? { ...s, bullets: buildAgendaFromSlides(prev, slideIndex) }
          : s,
      ),
    );
  };

  /** Slayd ichidagi ro'yxat elementining (karta, statistika, bosqich) bitta maydonini yangilaydi. */
  const updateCollectionItemField = (slideIndex, collection, itemIndex, field, value) => {
    updateSlideAt(slideIndex, (s) => ({
      ...s,
      [collection]: (s[collection] || []).map((item, idx) =>
        idx === itemIndex ? { ...item, [field]: value } : item,
      ),
    }));
  };

  /** Taqqoslash slaydidagi bitta ustunni yangilaydi. */
  const updateColumnAt = (slideIndex, colIndex, updater) => {
    updateSlideAt(slideIndex, (s) => ({
      ...s,
      columns: (s.columns || []).map((col, ci) =>
        ci === colIndex ? updater(col) : col,
      ),
    }));
  };

  const updateSlideField = (index, field, value) => {
    updateSlideAt(index, (s) => ({ ...s, [field]: value }));
  };

  const updateBullet = (slideIndex, bulletIndex, value) => {
    updateSlideAt(slideIndex, (s) => {
      const nextBullets = [...(s.bullets || [])];
      nextBullets[bulletIndex] = value;
      return { ...s, bullets: nextBullets };
    });
  };

  const addBullet = (slideIndex) => {
    updateSlideAt(slideIndex, (s) => ({
      ...s,
      bullets: [...(s.bullets || []), NEW_BULLET_TEXT],
    }));
  };

  const removeBullet = (slideIndex, bulletIndex) => {
    updateSlideAt(slideIndex, (s) => ({
      ...s,
      bullets: (s.bullets || []).filter((_, bi) => bi !== bulletIndex),
    }));
  };

  const updateCardField = (slideIndex, cardIndex, field, value) =>
    updateCollectionItemField(slideIndex, "cards", cardIndex, field, value);

  const updateStatField = (slideIndex, statIndex, field, value) =>
    updateCollectionItemField(slideIndex, "stats", statIndex, field, value);

  const updateStepField = (slideIndex, stepIndex, field, value) =>
    updateCollectionItemField(slideIndex, "steps", stepIndex, field, value);

  const updateColumnTitle = (slideIndex, colIndex, value) => {
    updateColumnAt(slideIndex, colIndex, (col) => ({ ...col, title: value }));
  };

  const updateColumnPoint = (slideIndex, colIndex, pointIndex, value) => {
    updateColumnAt(slideIndex, colIndex, (col) => {
      const nextPts = [...(col.points || [])];
      nextPts[pointIndex] = value;
      return { ...col, points: nextPts };
    });
  };

  const addColumnPoint = (slideIndex, colIndex) => {
    updateColumnAt(slideIndex, colIndex, (col) => ({
      ...col,
      points: [...(col.points || []), NEW_COLUMN_POINT_TEXT],
    }));
  };

  const removeColumnPoint = (slideIndex, colIndex, pointIndex) => {
    updateColumnAt(slideIndex, colIndex, (col) => ({
      ...col,
      points: (col.points || []).filter((_, pi) => pi !== pointIndex),
    }));
  };

  const changeSlideLayout = (slideIndex, newLayout) => {
    updateSlideAt(slideIndex, (s) => withLayoutDefaults(s, newLayout));
  };

  const addNewSlide = () => {
    const newSlide = createNewSlide(slides.length);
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

  // PowerPoint (.pptx) ga eksport qilish
  const exportToPPTX = async () => {
    if (isExporting || !slides?.length) return;
    setIsExporting(true);
    try {
      await exportSlidesToPptx({ slides, theme: currentTheme, title: slaydText });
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
    pendingCreateRef.current = null;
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
      pendingCreateRef.current = null;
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

        {/* REJA (AGENDA) LAYOUT */}
        {slide.layout === "agenda" && (
          <div className="agenda-box">
            <ol
              className={`agenda-list ${
                (slide.bullets?.length || 0) > 5 ? "is-two-col" : ""
              }`}
            >
              {slide.bullets?.map((bullet, bIdx) => (
                <li key={bIdx} className="agenda-item">
                  <span className="agenda-num" aria-hidden="true">
                    {formatOrdinal(bIdx)}
                  </span>
                  <AutoTextarea
                    value={bullet}
                    readOnly={readOnly}
                    onChange={(e) => updateBullet(sIdx, bIdx, e.target.value)}
                    className="editable-bullet-input agenda-input"
                    ariaLabel={`Reja bandi ${bIdx + 1}`}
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
                </li>
              ))}
            </ol>
            {!readOnly && (
              <div className="agenda-actions">
                <button
                  type="button"
                  className="add-bullet-btn"
                  onClick={() => addBullet(sIdx)}
                >
                  <IoAdd /> Reja bandi qo'shish
                </button>
                <button
                  type="button"
                  className="add-bullet-btn"
                  onClick={() => syncAgendaFromTitles(sIdx)}
                  title="Rejani keyingi slaydlar sarlavhalaridan qayta tuzish"
                >
                  <IoRefreshOutline /> Sarlavhalardan yangilash
                </button>
              </div>
            )}
          </div>
        )}

        {/* CARDS LAYOUT */}
        {slide.layout === "cards" && (
          <div className="gamma-cards-grid">
            {slide.cards?.map((card, cIdx) => (
              <div key={cIdx} className="gamma-card-item">
                <div className="card-item-header">
                  <span className="card-item-num">
                    {formatOrdinal(cIdx)}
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
                    {stepItem.step || formatOrdinal(spIdx)}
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

        {/* MATN LAYOUT (tarixiy id: "split") */}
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
          </div>
        )}
      </div>
    );
  };

  // ================= TAQDIMOT ISH MAYDONI =================
  if (slides) {
    const themeVars = getThemeVars(currentTheme);
    const activeSlideForPresent = slides[presentIndex] || slides[0];
    // Kompyuterda slayd 1280×720 asosida chiziladi va ekranga mos kattalashtiriladi (PowerPoint
    // kabi: katta ekranda matn ham katta). Telefon / kichik oynada asl o'lchamda — mobil maketlar.
    const presentScale =
      presentViewport.w < 760 || presentViewport.h < 500
        ? 1
        : Math.min(presentViewport.w / 1280, presentViewport.h / 720);
    const presentStage = {
      scale: presentScale,
      w: presentViewport.w / presentScale,
      h: presentViewport.h / presentScale,
    };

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
                  style={{ background: getThemeSwatch(theme) }}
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
                    {formatOrdinal(index)}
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
                        {formatOrdinal(sIdx)}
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
                        {Object.entries(LAYOUT_LABELS).map(([layout, label]) => (
                          <option key={layout} value={layout}>
                            {label}
                          </option>
                        ))}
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

        {/* TO'LIQ EKRANLI NAMOYISH: ekranda faqat slayd */}
        {isPresenting && activeSlideForPresent && (
          <div
            ref={presentOverlayRef}
            className={`present-overlay ${presentUiVisible ? "" : "is-idle"}`}
            role="dialog"
            aria-modal="true"
            aria-label={`Namoyish: ${presentIndex + 1} / ${slides.length} slayd`}
            onClick={handlePresentClick}
            onContextMenu={handlePresentContextMenu}
            onWheel={handlePresentWheel}
            onMouseMove={showPresentUi}
            onTouchStart={handlePresentTouchStart}
            onTouchEnd={handlePresentTouchEnd}
          >
            <div
              key={activeSlideForPresent.id || presentIndex}
              ref={presentCardRef}
              className={`gamma-slide-card present-slide-card layout-${
                activeSlideForPresent.layout
              } ${currentTheme.isDark ? "is-dark-theme" : ""}`}
              style={{
                ...themeVars,
                width: `${presentStage.w}px`,
                height: `${presentStage.h}px`,
                transform: `scale(${presentStage.scale})`,
              }}
            >
              <div ref={presentFitRef} className="present-fit">
                <div className="slide-top-bar">
                  <div className="slide-header-info">
                    <span className="slide-index-tag">
                      {formatOrdinal(presentIndex)}
                    </span>
                    <span className="slide-sep" aria-hidden="true">
                      /
                    </span>
                    <span className="present-badge">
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

            <button
              type="button"
              className="present-exit-btn"
              onClick={(e) => {
                e.stopPropagation();
                closePresentation();
              }}
              onContextMenu={(e) => e.stopPropagation()}
              title="Namoyishdan chiqish (Esc)"
              aria-label="Namoyishdan chiqish"
            >
              <IoClose />
            </button>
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
                {SLIDE_COUNT_OPTIONS.map((item) => {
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
                  style={{ background: getThemeSwatch(theme) }}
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
              <li>Telegram admin orqali tezkor faollashtirish (@hatifybot)</li>
            </ul>

            <div className="pro-modal-actions">
              <button
                type="button"
                className="pro-modal-primary"
                onClick={() => {
                  setSelectedCount(FREE_MAX_SLIDES);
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
