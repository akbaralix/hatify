import {
  useState,
  useEffect,
  useLayoutEffect,
  useRef,
  useCallback,
} from "react";
import { createPortal, flushSync } from "react-dom";
import { useNavigate } from "react-router-dom";
import { toast } from "../../components/Toast/toast.js";
import {
  IoArrowBack,
  IoChevronDown,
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
  IoLockClosedOutline,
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
  createNewSlide,
  formatDeckDate,
  hydrateSlidesFromDb,
  normalizeGeneratedSlide,
  readSavedSlideDraft,
  serializeSlidesForDb,
  withLayoutDefaults,
  buildAgendaFromSlides,
} from "./slideData.js";
import { exportSlidesToPptx } from "./slidePptxExport.js";
import { fitSlideContent } from "./slideFit.js";
import { SlideFrame, SlidePreview, SlideSheet } from "./SlideView.jsx";
import { TemplateGallery, TemplateSwitchDialog } from "./TemplateGallery.jsx";
import { DEFAULT_TEMPLATE_ID, getTemplate, getTemplateVars } from "./slideTemplates.js";
import { formatOrdinal } from "../../utils/format.js";
import { isProRequired } from "../../api/proApi.js";
import ProDialog from "../../components/ProDialog/ProDialog.jsx";
import EmptyState from "../../components/EmptyState/EmptyState.jsx";
import SearchField from "../../components/SearchField/SearchField.jsx";
import SectionHeader from "../../components/SectionHeader/SectionHeader.jsx";
import "./slayd.css";

const NEW_BULLET_TEXT = "Yangi tahliliy fikr yoki ko'rsatkich...";
const NEW_COLUMN_POINT_TEXT = "Yangi taqqoslash bandi...";
const PRO_SLIDES_MESSAGE =
  "15 va 20 slaydli taqdimotlar Pro obunada ochiladi. Bepul tarifda 12 tagacha slayd yaratasiz.";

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
  const [proMessage, setProMessage] = useState("");
  const [savedDecks, setSavedDecks] = useState([]);
  const [decksLoading, setDecksLoading] = useState(false);
  const [decksError, setDecksError] = useState("");
  const [deckSearch, setDeckSearch] = useState("");
  const [openingDeckId, setOpeningDeckId] = useState(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [deletingDeckId, setDeletingDeckId] = useState(null);

  const [activeSlideIndex, setActiveSlideIndex] = useState(0);
  const [template, setTemplate] = useState(() => getTemplate(initialDraft?.themeId));
  const [isTemplateDialogOpen, setIsTemplateDialogOpen] = useState(false);
  // PDF va PPTX uchun 1280×720 sahifalar faqat kerak paytda chiziladi
  const [sheetsMounted, setSheetsMounted] = useState(false);
  const sheetsRef = useRef(null);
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
          getTemplate(initialDraft.themeId).id,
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
          themeId: template.id,
        }),
      );
    } catch {
      // Storage kvotasi to'lsa jim o'tkazamiz
    }
  }, [activeDeckId, slides, slaydText, template]);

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
        themeIdToSave || DEFAULT_TEMPLATE_ID,
        serialized,
      );
      setSaveStatus("saving");
      try {
        const payload = {
          title:
            (titleToSave || "").trim() || slidesToSave[0]?.title || "Taqdimot",
          themeId: themeIdToSave || DEFAULT_TEMPLATE_ID,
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
      template.id,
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
      syncDeckToCloud(slides, slaydText, template.id, activeDeckId);
    }, AUTOSAVE_DELAY_MS);

    return () => {
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
      }
    };
  }, [slides, slaydText, template, activeDeckId, hasAuth, syncDeckToCloud]);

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
    if (presentCardRef.current && presentFitRef.current) {
      fitSlideContent(presentCardRef.current, presentFitRef.current);
    }
  }, [isPresenting, presentIndex, presentViewport, slides, template]);

  // Chop etishda (Ctrl+P ham) tahrirlagich emas, tayyor sahifalar chiqadi
  const hasSlides = Boolean(slides);
  useEffect(() => {
    if (!hasSlides) return undefined;
    const mount = () => flushSync(() => setSheetsMounted(true));
    const unmount = () => setSheetsMounted(false);
    window.addEventListener("beforeprint", mount);
    window.addEventListener("afterprint", unmount);
    return () => {
      window.removeEventListener("beforeprint", mount);
      window.removeEventListener("afterprint", unmount);
    };
  }, [hasSlides]);

  const handleCreateSlayd = async () => {
    if (!slaydText.trim()) {
      toast.info("Iltimos, taqdimot mavzusini kiriting!");
      return;
    }
    if (selectedCount > FREE_MAX_SLIDES && !userIsPro) {
      setProMessage(PRO_SLIDES_MESSAGE);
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
          template.id,
          serializeSlidesForDb(normalized),
        );
        pendingCreateRef.current = null;
        setActiveDeckId(null);
        setSlides(normalized);
        setActiveSlideIndex(0);
        toast.success("Taqdimot muvaffaqiyatli yaratildi!");
        syncDeckToCloud(normalized, slaydText.trim(), template.id, null);
      } else {
        throw new Error("Bo'sh slaydlar ro'yxati");
      }
    } catch (error) {
      if (isProRequired(error)) {
        setProMessage(error.message);
        return;
      }
      console.error("Xatolik:", error);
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

  /** Sahifalarni chizib, shrift va bezak rasmlari tayyor bo'lguncha kutadi. */
  const prepareSheets = async () => {
    flushSync(() => setSheetsMounted(true));
    await document.fonts?.ready;
    const images = [...sheetsRef.current.querySelectorAll("img")];
    await Promise.all(images.map((img) => img.decode().catch(() => {})));
    return [...sheetsRef.current.children];
  };

  const exportToPDF = async () => {
    await prepareSheets();
    window.print();
  };

  const exportToPPTX = async () => {
    if (isExporting || !slides?.length) return;
    setIsExporting(true);
    try {
      const sheets = await prepareSheets();
      await exportSlidesToPptx({ sheets, title: slaydText });
      toast.success("PowerPoint (.pptx) fayli yuklab olindi!");
    } catch (e) {
      console.error("PPTX eksport xatosi:", e);
      toast.error("PPTX eksport qilishda xatolik yuz berdi.");
    } finally {
      setSheetsMounted(false);
      setIsExporting(false);
    }
  };

  const handleBackToNew = async () => {
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
      if (slides && hasAuth) {
        await syncDeckToCloud(slides, slaydText, template.id, activeDeckId);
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
      const deckTemplate = getTemplate(deck.themeId);
      lastSyncedSignatureRef.current = buildDeckSyncSignature(
        deck.title || "",
        deckTemplate.id,
        serializeSlidesForDb(hydrated),
      );
      pendingCreateRef.current = null;
      setActiveDeckId(deck._id);
      setSlaydText(deck.title || "");
      setTemplate(deckTemplate);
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

  /** Bitta slayd uchun tahrirlash amallari (SlideFrame shularni chaqiradi). */
  const getSlideEdit = (sIdx) => ({
    updateField: (field, value) => updateSlideField(sIdx, field, value),
    updateBullet: (i, value) => updateBullet(sIdx, i, value),
    addBullet: () => addBullet(sIdx),
    removeBullet: (i) => removeBullet(sIdx, i),
    syncAgenda: () => syncAgendaFromTitles(sIdx),
    updateItem: (collection, i, field, value) =>
      updateCollectionItemField(sIdx, collection, i, field, value),
    updateColumnTitle: (c, value) => updateColumnTitle(sIdx, c, value),
    updateColumnPoint: (c, i, value) => updateColumnPoint(sIdx, c, i, value),
    addColumnPoint: (c) => addColumnPoint(sIdx, c),
    removeColumnPoint: (c, i) => removeColumnPoint(sIdx, c, i),
  });

  // ================= TAQDIMOT ISH MAYDONI =================
  if (slides) {
    const templateVars = getTemplateVars(template);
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
                {slides.length} slayd · {template.name}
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
                          template.id,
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

          <button
            type="button"
            className="gamma-btn-secondary gamma-template-btn"
            onClick={() => setIsTemplateDialogOpen(true)}
            title="Taqdimot andozasini almashtirish"
          >
            <IoColorPaletteOutline />
            <span>Andoza</span>
          </button>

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
              onClick={exportToPDF}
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
                  <SlidePreview
                    className="thumb-preview"
                    slide={slide}
                    index={index}
                    total={slides.length}
                    template={template}
                    deckTitle={slaydText}
                  />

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
                  className={`gamma-slide-card ${isSelected ? "selected-card" : ""}`}
                  style={templateVars}
                  onClick={() => setActiveSlideIndex(sIdx)}
                >
                  <SlideFrame
                    slide={slide}
                    index={sIdx}
                    total={slides.length}
                    template={template}
                    deckTitle={slaydText}
                    edit={getSlideEdit(sIdx)}
                    toolbar={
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
                    }
                  />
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
              className="gamma-slide-card present-slide-card"
              style={{
                ...templateVars,
                width: `${presentStage.w}px`,
                height: `${presentStage.h}px`,
                transform: `scale(${presentStage.scale})`,
              }}
            >
              <div ref={presentFitRef} className="slide-fit">
                <SlideFrame
                  slide={activeSlideForPresent}
                  index={presentIndex}
                  total={slides.length}
                  template={template}
                  deckTitle={slaydText}
                />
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

        {isTemplateDialogOpen && (
          <TemplateSwitchDialog
            value={template.id}
            onChange={setTemplate}
            onClose={() => setIsTemplateDialogOpen(false)}
          />
        )}

        {sheetsMounted &&
          createPortal(
            <div ref={sheetsRef} className="slide-sheets" aria-hidden="true">
              {slides.map((slide, index) => (
                <SlideSheet
                  key={slide.id || index}
                  slide={slide}
                  index={index}
                  total={slides.length}
                  template={template}
                  deckTitle={slaydText}
                />
              ))}
            </div>,
            document.body,
          )}
      </div>
    );
  }

  // ================= BOSHLANG'ICH YARATISH OYNASI =================
  return (
    <div className="create-slayd-container">
      <button
        type="button"
        className="ui-icon-btn"
        onClick={() => navigate(-1)}
        title="Ortga qaytish"
        aria-label="Ortga qaytish"
      >
        <IoArrowBack />
      </button>

      <div className="create-header-text">
        <h2>Mavzuni yozing, andozani tanlang, slayd tayyor</h2>
      </div>

      <div className="create-composer-card">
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

        <section className="create-templates" aria-labelledby="create-templates-title">
          <h3 id="create-templates-title">Andozani tanlang</h3>
          <TemplateGallery value={template.id} onChange={setTemplate} disabled={loading} />
        </section>

        {loading ? (
          <div className="create-submit-row is-loading" role="status">
            <span className="ui-spinner" aria-hidden="true" />
            <p className="loading-status-text">{loadingStep}</p>
          </div>
        ) : (
          <div className="create-submit-row">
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
                            setProMessage(PRO_SLIDES_MESSAGE);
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
            <button
              type="button"
              onClick={handleCreateSlayd}
              className="ui-btn ui-btn--primary"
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
        <SectionHeader
          title="Saqlangan taqdimotlar"
          count={hasAuth && !decksLoading ? savedDecks.length || null : null}
        />
        {hasAuth && savedDecks.length >= 4 && (
          <SearchField
            className="saved-decks-search"
            value={deckSearch}
            onChange={setDeckSearch}
            placeholder="Taqdimot qidirish..."
            label="Saqlangan taqdimotlarni qidirish"
          />
        )}

        {!hasAuth ? (
          <EmptyState
            sticker="stepSignIn"
            title="Taqdimotlaringizni saqlash uchun tizimga kiring"
            description="Hisobingizga kirsangiz, yaratgan slaydlaringiz avtomatik saqlanadi va shu yerda ko'rinadi."
            action={
              <button type="button" className="ui-btn ui-btn--primary" onClick={() => navigate("/login", { state: { from: "/slayd" } })}>
                Kirish
              </button>
            }
          />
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
          <EmptyState
            sticker="thinking"
            tone="danger"
            title="Saqlangan taqdimotlarni yuklab bo'lmadi"
            description={decksError}
            action={
              <button type="button" className="ui-btn ui-btn--ghost" onClick={loadSavedDecks}>
                <IoRefreshOutline /> Qayta yuklash
              </button>
            }
          />
        ) : savedDecks.length === 0 ? (
          <EmptyState
            sticker="results"
            title="Hozircha taqdimotlar yo'q"
            description="Yuqorida mavzuni yozing va birinchi taqdimotingizni yarating."
          />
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
                <EmptyState
                  sticker="thinking"
                  title="Mos taqdimot topilmadi"
                  description={`"${deckSearch}" so'rovi bo'yicha saqlangan slayd topilmadi.`}
                />
              );
            }

            return (
              <div className="saved-decks-grid">
                {filteredDecks.map((deck) => {
                  const deckTemplate = getTemplate(deck.themeId);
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
                        onClick={() => handleOpenSavedDeck(deck._id, false)}
                        disabled={Boolean(openingDeckId)}
                        title="Taqdimotni ochish"
                        aria-label={`Ochish: ${deck.title}`}
                      >
                        <SlidePreview
                          slide={{ ...preview, title: preview.title || deck.title }}
                          index={0}
                          total={deck.slideCount}
                          template={deckTemplate}
                          deckTitle={deck.title}
                        />
                      </button>

                      <div className="saved-deck-body">
                        <h4 className="saved-deck-title" title={deck.title}>
                          {deck.title}
                        </h4>
                        <div className="saved-deck-meta">
                          <span>{deck.slideCount} slayd</span>
                          <span aria-hidden="true">·</span>
                          <span>{deckTemplate.name}</span>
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
                              className="ui-btn ui-btn--danger"
                              disabled={isDeleting}
                              onClick={() => handleDeleteSavedDeck(deck._id)}
                            >
                              {isDeleting ? "O'chirilmoqda..." : "Tasdiqlash"}
                            </button>
                            <button
                              type="button"
                              className="ui-btn ui-btn--ghost"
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
                              className="ui-btn ui-btn--primary"
                              disabled={isOpening}
                              onClick={() =>
                                handleOpenSavedDeck(deck._id, false)
                              }
                            >
                              {isOpening ? "Ochilmoqda..." : "Ochish"}
                            </button>
                            <button
                              type="button"
                              className="ui-icon-btn"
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
                              className="ui-icon-btn ui-icon-btn--danger"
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

      <ProDialog message={proMessage} onClose={() => setProMessage("")} />
    </div>
  );
}

export default SlaydYaratish;
