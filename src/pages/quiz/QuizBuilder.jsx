import { Suspense, lazy, useState, useEffect, useMemo, useRef } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  FaPlus,
  FaTrash,
  FaCheck,
  FaClock,
  FaAward,
  FaArrowLeft,
  FaArrowRight,
  FaSave,
  FaCopy,
  FaInfoCircle,
  FaSpinner,
  FaEdit,
} from "react-icons/fa";
import {
  IoSparkles,
  IoClose,
  IoCopyOutline,
  IoCheckmark,
  IoFlash,
  IoDocumentTextOutline,
  IoCloudUploadOutline,
  IoAlbumsOutline,
} from "react-icons/io5";

import { TbFlag } from "react-icons/tb";
import { OPTION_COLORS, TRUE_FALSE_COLORS } from "./optionColors.jsx";
import { useQuery } from "@tanstack/react-query";
import { toast } from "../../components/Toast/toast.js";
import ProDialog from "../../components/ProDialog/ProDialog.jsx";
import { getProStatus, isProRequired } from "../../api/proApi.js";
import ModalOverlay from "../../components/ModalOverlay";
import {
  createQuizGame,
  generateAiQuizQuestions,
  getQuizGameById,
  updateQuizGame,
} from "../../api/quizApi.js";
import { getMySlideDecks, getSlideDeckById } from "../../api/slideApi.js";
import {
  SOURCE_FILE_ACCEPT,
  baseFileName,
  isSourceError,
  prepareSourceFromDeck,
  prepareSourceFromFile,
} from "./quizSourceExtract.js";

import {
  AI_FORMATS,
  MAX_QUESTIONS,
  MIN_QUESTIONS,
  TIME_LIMIT_OPTIONS,
  TRUE_FALSE_OPTIONS,
  buildManualAiPrompt,
  clampQuestionCount,
  createDefaultQuestion,
  normalizeLoadedQuestion,
  parseAndValidateQuestions,
  toQuestionPayload,
  validateQuizForSave,
} from "./quizBuilderUtils.js";

import {
  clearDraft,
  draftDiffersFrom,
  draftKey,
  loadDraft,
  saveDraft,
  serializeBuilderState,
} from "./quizDraft.js";
import { useAuthUser } from "../../hooks/useAuth.js";

import "./QuizBuilder.css";

// 195 bayroq ro'yxati faqat oyna ochilganda yuklanadi
const FlagPicker = lazy(() => import("./flags/FlagPicker.jsx"));

const SAVE_REDIRECT_DELAY_MS = 1200;
const DRAFT_SAVE_DELAY_MS = 500;

/** Qoralama vaqti: bugun bo'lsa "14:05", aks holda "12.12 14:05". */
function formatDraftTime(ts) {
  const d = new Date(ts);
  const pad = (n) => String(n).padStart(2, "0");
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  return d.toDateString() === new Date().toDateString()
    ? time
    : `${pad(d.getDate())}.${pad(d.getMonth() + 1)} ${time}`;
}

/**
 * AI so'ralganidan kam savol qaytarishi mumkin. Saqlash uchun kamida MIN_QUESTIONS kerak —
 * yetishmagani bo'sh savollar bilan to'ldiriladi (o'qituvchi to'ldiradi yoki o'chiradi).
 */
function padToMinimumQuestions(list, format) {
  const padded = [...list];
  const type = format === "true_false" ? "true_false" : "quiz";
  while (padded.length < MIN_QUESTIONS)
    padded.push(createDefaultQuestion(type));
  return padded;
}

function warnIfBelowMinimum(generatedCount) {
  if (generatedCount < MIN_QUESTIONS) {
    toast.info(
      `AI ${generatedCount} ta savol berdi — saqlash uchun qolgan ${MIN_QUESTIONS - generatedCount} tasini to'ldiring.`,
    );
  }
}

export default function QuizBuilder() {
  const navigate = useNavigate();
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const isEditing = Boolean(id);
  const initialModeParam =
    !isEditing && searchParams.get("mode") === "true_false"
      ? "true_false"
      : "quiz";

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [isPublic, setIsPublic] = useState(true);
  const [questions, setQuestions] = useState(() =>
    Array.from({ length: initialModeParam === "true_false" ? 5 : 8 }, () =>
      createDefaultQuestion(initialModeParam),
    ),
  );
  // Bosh sahifadagi "Slayddan viktorina" banneri: /quiz/builder?ai=slides
  const openSlidesOnStart = !isEditing && searchParams.get("ai") === "slides";
  const [aiQuizOpen, setAiQuizOpen] = useState(openSlidesOnStart);
  const [aiMode, setAiMode] = useState(openSlidesOnStart ? "slides" : "quick"); // 'quick' | 'slides' | 'manual'
  const [aiTopic, setAiTopic] = useState("");
  const [proMessage, setProMessage] = useState("");
  const [flagPickerOpen, setFlagPickerOpen] = useState(false);
  // Limit to'lgan bo'lsa buni savollar yozilishidan oldin aytamiz (saqlashda server ham tekshiradi)
  const { data: plan } = useQuery({
    queryKey: ["proStatus"],
    queryFn: getProStatus,
    staleTime: 0,
    enabled: !isEditing,
  });
  const quizUsage = plan?.usage?.quizzes;
  const quizLimitFull =
    !isEditing && Boolean(quizUsage) && quizUsage.used >= quizUsage.limit;
  const [aiCount, setAiCount] = useState(
    initialModeParam === "true_false" ? 6 : 8,
  );
  const [aiDifficulty, setAiDifficulty] = useState("o'rtacha");
  const [aiTimeLimit, setAiTimeLimit] = useState(20);
  const [aiFormat, setAiFormat] = useState(initialModeParam); // 'quiz' | 'true_false' | 'mixed'
  const [aiJsonInput, setAiJsonInput] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);
  // "Slayddan" rejimi: yuklangan fayl (.pptx / .pdf) yoki Hatify'dagi taqdimot
  const [aiSourceKind, setAiSourceKind] = useState("file"); // 'file' | 'deck'
  const [aiSourceFile, setAiSourceFile] = useState(null);
  const [aiSourceDeckId, setAiSourceDeckId] = useState("");
  const [isDraggingSource, setIsDraggingSource] = useState(false);
  const [slideDecks, setSlideDecks] = useState(null); // null = hali yuklanmagan
  const [slideDecksError, setSlideDecksError] = useState(false);
  const sourceInputRef = useRef(null);

  const [currentIndex, setCurrentIndex] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [saveSuccess, setSaveSuccess] = useState(false);
  const saveNavTimerRef = useRef(null);

  // ---------- Saqlanmagan qoralama ----------
  // baseline — muharrir ochilgandagi (yoki serverdan yuklangan) holat; undan farq = saqlanmagan o'zgarish.
  const authUser = useAuthUser();
  const draftStorageKey = draftKey(
    authUser?._id || authUser?.id || authUser?.username,
    id,
  );
  const [baseline, setBaseline] = useState(null);
  const [draftOffer, setDraftOffer] = useState(null);
  const offeredKeyRef = useRef(null);
  // Taklif state'i keyingi renderda keladi — shu orada avtosaqlash qoralamani o'chirib yubormasligi uchun
  const offerPendingRef = useRef(false);
  const currentSerialized = useMemo(
    () => serializeBuilderState({ title, description, isPublic, questions }),
    [title, description, isPublic, questions],
  );
  const isDirty =
    baseline !== null && !saveSuccess && currentSerialized !== baseline;

  // Yangi viktorina: boshlang'ich holat darhol baseline bo'ladi (tahrirda — yuklangach)
  useEffect(() => {
    if (!isEditing) setBaseline(currentSerialized);
    // faqat birinchi ochilishda
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isEditing]);

  // Baseline tayyor bo'lgach, avvalgi qoralama bo'lsa tiklashni taklif qilamiz
  useEffect(() => {
    if (baseline === null || offeredKeyRef.current === draftStorageKey) return;
    offeredKeyRef.current = draftStorageKey;
    const draft = loadDraft(draftStorageKey);
    if (draftDiffersFrom(draft, baseline)) {
      offerPendingRef.current = true;
      setDraftOffer(draft);
    } else if (draft) {
      clearDraft(draftStorageKey);
    }
  }, [baseline, draftStorageKey]);

  // So'nggi holat — sahifadan chiqishda darhol yozib qo'yish uchun
  const draftStateRef = useRef(null);
  draftStateRef.current = {
    key: draftStorageKey,
    dirty: isDirty && !draftOffer && !offerPendingRef.current,
    state: { title, description, isPublic, questions },
  };
  const flushDraft = () => {
    const cur = draftStateRef.current;
    if (cur?.dirty) saveDraft(cur.key, cur.state);
  };

  // O'zgarishlarni kichik kechikish bilan avtomatik saqlash
  useEffect(() => {
    if (
      baseline === null ||
      draftOffer ||
      offerPendingRef.current ||
      saveSuccess
    ) {
      return undefined;
    }
    if (!isDirty) {
      clearDraft(draftStorageKey);
      return undefined;
    }
    const timer = setTimeout(flushDraft, DRAFT_SAVE_DELAY_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentSerialized, baseline, draftOffer, saveSuccess, draftStorageKey]);

  // Yangilash / tabni yopish: qoralamani darhol yozamiz va brauzer ogohlantirishini chiqaramiz
  useEffect(() => {
    const onBeforeUnload = (e) => {
      if (!draftStateRef.current?.dirty) return;
      flushDraft();
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    window.addEventListener("pagehide", flushDraft);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      window.removeEventListener("pagehide", flushDraft);
      flushDraft(); // sayt ichida boshqa sahifaga o'tilganda
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const restoreDraft = () => {
    if (!draftOffer) return;
    setTitle(draftOffer.title);
    setDescription(draftOffer.description);
    setIsPublic(draftOffer.isPublic !== false);
    setQuestions(draftOffer.questions.map(normalizeLoadedQuestion));
    setCurrentIndex(0);
    setErrorMsg("");
    offerPendingRef.current = false;
    setDraftOffer(null);
    toast.success("Qoralama tiklandi");
  };

  const discardDraft = () => {
    clearDraft(draftStorageKey);
    offerPendingRef.current = false;
    setDraftOffer(null);
  };

  const handleBack = () => {
    if (isDirty && !draftOffer) {
      flushDraft();
      toast.info(
        "O'zgarishlar qoralama sifatida saqlandi — muharrirga qaytsangiz tiklashingiz mumkin.",
      );
    }
    navigate(-1);
  };

  useEffect(() => {
    return () => {
      if (saveNavTimerRef.current) {
        clearTimeout(saveNavTimerRef.current);
        saveNavTimerRef.current = null;
      }
    };
  }, []);

  const getAiPrompt = () =>
    buildManualAiPrompt({
      format: aiFormat,
      topic: aiTopic,
      count: clampQuestionCount(aiCount),
    });

  const handleCopyAiPrompt = async () => {
    const promptText = getAiPrompt();
    try {
      await navigator.clipboard.writeText(promptText);
      toast.success("Prompt nusxalandi! Endi AI yordamchiga yuboring.");
    } catch {
      toast.info("Promptdan nusxa oling!");
    }
  };

  const handleImportAiJson = () => {
    if (!aiJsonInput.trim()) {
      toast.warning("Iltimos, AI qaytargan JSON matnini kiriting!");
      return;
    }

    try {
      const validated = parseAndValidateQuestions(aiJsonInput, {
        defaultFormat: aiFormat,
        defaultTimeLimit: aiTimeLimit,
      });

      if (!title.trim() && aiTopic.trim()) {
        setTitle(`${aiTopic.trim()} viktorinasi`);
      }

      setQuestions(validated);
      setCurrentIndex(0);
      setAiJsonInput("");
      setAiQuizOpen(false);
      toast.success(`${validated.length} ta savol muvaffaqiyatli yuklandi! 🎉`);
    } catch (err) {
      console.error(err);
      toast.error(`JSON xatoligi: ${err.message || "Format noto'g'ri"}`);
    }
  };

  // Server-side Gemini AI orqali test va True/False savollarni yaratish
  const handleGenerateWithGemini = async () => {
    const topic = aiTopic.trim();
    if (!topic) {
      toast.warning("Iltimos, test mavzusini kiriting!");
      return;
    }

    const count = clampQuestionCount(aiCount);

    setIsGenerating(true);

    try {
      const res = await generateAiQuizQuestions({
        topic,
        count,
        difficulty: aiDifficulty,
        timeLimit: aiTimeLimit,
        questionFormat: aiFormat,
      });

      const generated = Array.isArray(res?.questions) ? res.questions : [];
      if (generated.length === 0) {
        throw new Error("AI savollar yaratmadi, qayta urinib ko'ring");
      }

      const validated = parseAndValidateQuestions(generated, {
        defaultFormat: aiFormat,
        defaultTimeLimit: aiTimeLimit,
      });

      if (!title.trim() && topic) {
        const suffix =
          aiFormat === "true_false" ? "To'g'ri / Noto'g'ri" : "viktorinasi";
        setTitle(`${topic} — ${suffix}`);
      }

      setQuestions(padToMinimumQuestions(validated, aiFormat));
      setCurrentIndex(0);
      setAiQuizOpen(false);
      toast.success(
        `${validated.length} ta savol AI orqali muvaffaqiyatli yaratildi! 🎉`,
      );
      warnIfBelowMinimum(validated.length);
    } catch (err) {
      if (isProRequired(err)) {
        setProMessage(err.message);
        return;
      }
      console.error("AI quiz generation error:", err);
      toast.error(`Xatolik: ${err.message || "Savollarni yaratib bo'lmadi"}`);
    } finally {
      setIsGenerating(false);
    }
  };

  // "Mening slaydlarim" birinchi marta ochilganda taqdimotlar ro'yxati yuklanadi
  const needDecks =
    aiQuizOpen &&
    aiMode === "slides" &&
    aiSourceKind === "deck" &&
    slideDecks === null;
  useEffect(() => {
    if (!needDecks) return;
    let cancelled = false;
    getMySlideDecks()
      .then((res) => {
        if (!cancelled)
          setSlideDecks(Array.isArray(res?.decks) ? res.decks : []);
      })
      .catch(() => {
        if (!cancelled) {
          setSlideDecksError(true);
          setSlideDecks([]);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [needDecks]);

  const reloadSlideDecks = () => {
    setSlideDecksError(false);
    setSlideDecks(null);
  };

  const pickSourceFile = (file) => {
    if (!file) return;
    setAiSourceFile(file);
  };

  // Slayd fayli yoki Hatify taqdimotidan AI orqali savollar yaratish
  const handleGenerateFromSource = async () => {
    if (aiSourceKind === "file" && !aiSourceFile) {
      toast.warning("Iltimos, slayd faylini tanlang (.pptx yoki .pdf)");
      return;
    }
    if (aiSourceKind === "deck" && !aiSourceDeckId) {
      toast.warning("Iltimos, taqdimotlardan birini tanlang");
      return;
    }

    const count = clampQuestionCount(aiCount);
    setIsGenerating(true);

    try {
      let source;
      let sourceName;
      if (aiSourceKind === "file") {
        source = await prepareSourceFromFile(aiSourceFile);
        sourceName = baseFileName(aiSourceFile.name);
      } else {
        const res = await getSlideDeckById(aiSourceDeckId);
        const deck = res?.deck;
        if (!deck) throw new Error("Taqdimot topilmadi");
        source = prepareSourceFromDeck(deck);
        sourceName = deck.title || "";
      }

      const res = await generateAiQuizQuestions({
        sourceText: source.sourceText,
        sourceFile: source.sourceFile,
        sourceName,
        count,
        difficulty: aiDifficulty,
        timeLimit: aiTimeLimit,
        questionFormat: aiFormat,
      });

      const generated = Array.isArray(res?.questions) ? res.questions : [];
      if (generated.length === 0) {
        throw new Error("AI savollar yaratmadi, qayta urinib ko'ring");
      }

      const validated = parseAndValidateQuestions(generated, {
        defaultFormat: aiFormat,
        defaultTimeLimit: aiTimeLimit,
      });

      if (!title.trim() && sourceName) {
        setTitle(`${sourceName} — viktorina`.slice(0, 120));
      }

      setQuestions(padToMinimumQuestions(validated, aiFormat));
      setCurrentIndex(0);
      setAiQuizOpen(false);
      toast.success(`Slaydlardan ${validated.length} ta savol yaratildi! 🎉`);
      warnIfBelowMinimum(validated.length);
      if (source.truncated) {
        toast.info(
          "Material juda katta edi — savollar uning boshlang'ich qismidan tuzildi.",
        );
      }
    } catch (err) {
      if (isProRequired(err)) {
        setProMessage(err.message);
        return;
      }
      console.error("AI source quiz error:", err);
      toast.error(
        isSourceError(err)
          ? err.message
          : `Xatolik: ${err.message || "Savollarni yaratib bo'lmadi"}`,
      );
    } finally {
      setIsGenerating(false);
    }
  };

  // Tahrirlash rejimida yuklash
  useEffect(() => {
    // Tez-tez id almashganda eski so'rov javobi yangi viktorinani bosib ketmasligi uchun
    let cancelled = false;
    if (isEditing) {
      setIsLoading(true);
      getQuizGameById(id)
        .then((res) => {
          if (cancelled) return;
          if (res?.quiz) {
            setTitle(res.quiz.title || "");
            setDescription(res.quiz.description || "");
            setIsPublic(res.quiz.isPublic !== false);
            const loadedQuestions =
              res.quiz.questions?.length > 0
                ? res.quiz.questions.map(normalizeLoadedQuestion)
                : null;
            if (loadedQuestions) setQuestions(loadedQuestions);
            setBaseline(
              serializeBuilderState({
                title: res.quiz.title || "",
                description: res.quiz.description || "",
                isPublic: res.quiz.isPublic !== false,
                questions: loadedQuestions || questions,
              }),
            );
          }
        })
        .catch(() => {
          if (!cancelled)
            setErrorMsg("Viktorinani yuklashda xatolik yuz berdi");
        })
        .finally(() => {
          if (!cancelled) setIsLoading(false);
        });
    }
    return () => {
      cancelled = true;
    };
  }, [id, isEditing]);

  const currentQ = questions[currentIndex] || createDefaultQuestion();
  const isCurrentTrueFalse = currentQ.type === "true_false";
  // Bayroqlar viktorinasi: yangi qo'shilgan savolga ham bayroq qo'yish mumkin
  const isFlagQuiz = questions.some((q) => q.image);

  /** Joriy (tahrirlanayotgan) savolning maydonlarini yangilaydi. */
  const updateCurrentQuestion = (patch) => {
    const updated = [...questions];
    updated[currentIndex] = { ...updated[currentIndex], ...patch };
    setQuestions(updated);
  };

  const handleFlagPick = ({ question, synced }) => {
    updateCurrentQuestion(question);
    if (synced) toast.success("Bayroq va javob variantlari yangilandi");
    else
      toast.info(
        "Bayroq almashtirildi. To'g'ri javobni ham tekshirib qo'ying",
      );
  };

  const showMaxQuestionsWarning = () => {
    toast.warning(`Maksimal ${MAX_QUESTIONS} ta savol qo'shish mumkin!`);
  };

  // Savol turini almashtirish ('quiz' <-> 'true_false')
  const handleQuestionTypeChange = (newType) => {
    const updated = [...questions];
    const curr = updated[currentIndex];
    if (!curr || curr.type === newType) return;

    if (newType === "true_false") {
      updated[currentIndex] = {
        ...curr,
        type: "true_false",
        options: [...TRUE_FALSE_OPTIONS],
        correctIndex: curr.correctIndex === 1 ? 1 : 0,
      };
    } else {
      const oldOpts = Array.isArray(curr.options) ? [...curr.options] : [];
      const nextOpts =
        oldOpts.length >= 4
          ? oldOpts.slice(0, 4)
          : ["", "", "", ""].map((_, i) =>
              oldOpts[i] &&
              oldOpts[i] !== "To'g'ri" &&
              oldOpts[i] !== "Noto'g'ri"
                ? oldOpts[i]
                : "",
            );
      updated[currentIndex] = {
        ...curr,
        type: "quiz",
        options: nextOpts,
        correctIndex: Math.min(Math.max(Number(curr.correctIndex) || 0, 0), 3),
      };
    }
    setQuestions(updated);
  };

  const handleQuestionTextChange = (text) => updateCurrentQuestion({ text });

  const handleOptionChange = (optIdx, val) => {
    const newOptions = [...questions[currentIndex].options];
    newOptions[optIdx] = val;
    updateCurrentQuestion({ options: newOptions });
  };

  const handleSetCorrect = (optIdx) =>
    updateCurrentQuestion({ correctIndex: optIdx });

  const handleExplanationChange = (explanation) =>
    updateCurrentQuestion({ explanation });

  const handleTimeLimitChange = (timeLimit) =>
    updateCurrentQuestion({ timeLimit: Number(timeLimit) });

  const handlePointsChange = (points) =>
    updateCurrentQuestion({ points: Number(points) });

  // Yangi savol qo'shish
  const handleAddQuestion = (qType) => {
    if (questions.length >= MAX_QUESTIONS) {
      showMaxQuestionsWarning();
      return;
    }
    const resolvedType = qType || currentQ?.type || initialModeParam || "quiz";
    setQuestions([...questions, createDefaultQuestion(resolvedType)]);
    setCurrentIndex(questions.length);
  };

  // Savolni nusxalash
  const handleDuplicateQuestion = (idx) => {
    if (questions.length >= MAX_QUESTIONS) {
      showMaxQuestionsWarning();
      return;
    }
    const copy = JSON.parse(JSON.stringify(questions[idx]));
    const updated = [...questions];
    updated.splice(idx + 1, 0, copy);
    setQuestions(updated);
    setCurrentIndex(idx + 1);
  };

  // Savolni o'chirish
  const handleDeleteQuestion = (idx) => {
    if (questions.length <= MIN_QUESTIONS) {
      toast.warning(`Kamida ${MIN_QUESTIONS} ta savol bo'lishi shart!`);
      return;
    }
    const updated = questions.filter((_, i) => i !== idx);
    setQuestions(updated);
    if (currentIndex >= updated.length) {
      setCurrentIndex(updated.length - 1);
    }
  };

  // Saqlash
  const handleSave = async (e) => {
    e.preventDefault();
    setErrorMsg("");

    const validationError = validateQuizForSave(title, questions);
    if (validationError) {
      toast.warning(validationError.message);
      setErrorMsg(validationError.message);
      if (validationError.index !== undefined) {
        setCurrentIndex(validationError.index);
      }
      return;
    }

    setIsLoading(true);
    try {
      const payload = {
        title: title.trim(),
        description: description.trim(),
        isPublic,
        questions: questions.map(toQuestionPayload),
      };

      if (isEditing) {
        await updateQuizGame(id, payload);
        toast.success("Viktorina muvaffaqiyatli yangilandi! 🎉");
      } else {
        await createQuizGame(payload);
        toast.success("Viktorina muvaffaqiyatli yaratildi! 🎉");
      }

      clearDraft(draftStorageKey);
      setSaveSuccess(true);
      if (saveNavTimerRef.current) {
        clearTimeout(saveNavTimerRef.current);
      }
      saveNavTimerRef.current = setTimeout(() => {
        saveNavTimerRef.current = null;
        navigate("/profil");
      }, SAVE_REDIRECT_DELAY_MS);
    } catch (err) {
      if (isProRequired(err)) setProMessage(err.message);
      else toast.error(err.message || "Saqlashda xatolik yuz berdi");
      setErrorMsg(err.message || "Saqlashda xatolik yuz berdi");
    } finally {
      setIsLoading(false);
    }
  };

  const closeAiModal = () => {
    // Generatsiya davomida modal yopilmaydi (natija yo'qolib qolmasligi uchun)
    if (!isGenerating) setAiQuizOpen(false);
  };

  // Savollar soni / qiyinlik / vaqt va kutish belgisi — "Tez" va "Slayddan" rejimlari uchun umumiy
  const aiSettingsRow = (
    <>
      <div className="ai-inputs-row">
        <div className="ai-input-field flex-1">
          <label>Savollar soni</label>
          <input
            type="number"
            min={MIN_QUESTIONS}
            max={MAX_QUESTIONS}
            value={aiCount}
            onChange={(e) => setAiCount(e.target.value)}
            onBlur={() => setAiCount(clampQuestionCount(aiCount))}
            disabled={isGenerating}
          />
        </div>

        <div className="ai-input-field flex-1">
          <label>Qiyinlik darajasi</label>
          <select
            className="ai-select-field"
            value={aiDifficulty}
            onChange={(e) => setAiDifficulty(e.target.value)}
            disabled={isGenerating}
          >
            <option value="o'rtacha">O'rtacha</option>
            <option value="oson">Oson</option>
            <option value="qiyin">Qiyin</option>
            <option value="aralash">Aralash</option>
          </select>
        </div>

        <div className="ai-input-field flex-1">
          <label>Vaqt (har bir savolga)</label>
          <select
            className="ai-select-field"
            value={aiTimeLimit}
            onChange={(e) => setAiTimeLimit(Number(e.target.value))}
            disabled={isGenerating}
          >
            {TIME_LIMIT_OPTIONS.map((sec) => (
              <option key={sec} value={sec}>
                {sec} soniya
              </option>
            ))}
          </select>
        </div>
      </div>

      {isGenerating && (
        <div className="ai-generating-indicator">
          <div className="ai-spinner" />
          <span>AI savollarni tuzmoqda, iltimos kuting...</span>
        </div>
      )}
    </>
  );

  return (
    <div className="quiz-builder-layout">
      {/* Header Bar */}
      <header className="builder-header">
        <div className="builder-header-left">
          <button
            type="button"
            className="builder-back-btn"
            onClick={handleBack}
            aria-label="Orqaga"
            title="Orqaga"
          >
            <FaArrowLeft />
          </button>
          <div className="builder-title-input-wrap">
            <input
              type="text"
              className="builder-title-input"
              placeholder="Viktorina nomini kiriting"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={100}
              aria-label="Viktorina nomi"
            />
          </div>
        </div>

        <div className="builder-header-right">
          <span className="question-count-badge">
            <strong>{questions.length}</strong> / {MAX_QUESTIONS} savol
          </span>

          <button
            type="button"
            className="builder-save-btn"
            onClick={handleSave}
            disabled={isLoading || saveSuccess}
          >
            <FaSave />{" "}
            {saveSuccess
              ? "Saqlandi! 🎉"
              : isLoading
                ? "Saqlanmoqda..."
                : "Saqlash"}
          </button>
        </div>
      </header>

      {errorMsg && <div className="builder-error-banner">{errorMsg}</div>}

      {quizLimitFull && !saveSuccess && !errorMsg && (
        <div className="builder-draft-banner" role="status">
          <span className="builder-draft-text">
            Sizda {quizUsage.limit} ta viktorina bor, bu tarifingizdagi eng ko'p
            son. Yangisini saqlash uchun keraksizini o'chiring
            {plan.isPro ? "." : " yoki Pro oling."}
          </span>
          <div className="builder-draft-actions">
            <button
              type="button"
              className="builder-draft-btn"
              onClick={() => navigate("/profil")}
            >
              Viktorinalarim
            </button>
            {!plan.isPro && (
              <button
                type="button"
                className="builder-draft-btn primary"
                onClick={() => navigate("/pro")}
              >
                Pro haqida
              </button>
            )}
          </div>
        </div>
      )}

      {draftOffer && (
        <div className="builder-draft-banner" role="status">
          <span className="builder-draft-text">
            Saqlanmagan qoralama topildi ({formatDraftTime(draftOffer.savedAt)}
            {draftOffer.title ? ` · ${draftOffer.title}` : ""}). Tiklaysizmi?
          </span>
          <div className="builder-draft-actions">
            <button
              type="button"
              className="builder-draft-btn primary"
              onClick={restoreDraft}
            >
              Tiklash
            </button>
            <button
              type="button"
              className="builder-draft-btn"
              onClick={discardDraft}
            >
              O'chirish
            </button>
          </div>
        </div>
      )}

      <div className="builder-body">
        {/* Left Sidebar: Questions list navigator */}
        <aside className="builder-sidebar">
          <div className="sidebar-header">
            <h4>Savollar ({questions.length})</h4>
            <button
              type="button"
              className="add-q-mini-btn"
              onClick={() => handleAddQuestion()}
              disabled={questions.length >= MAX_QUESTIONS}
              title="Yangi savol qo'shish"
            >
              <FaPlus />
            </button>
          </div>

          <div className="sidebar-questions-list">
            {questions.map((q, idx) => (
              <div
                key={idx}
                className={`sidebar-q-card ${idx === currentIndex ? "active" : ""}`}
                onClick={() => setCurrentIndex(idx)}
              >
                <div className="q-card-number">{idx + 1}</div>
                <div className="q-card-preview">
                  <span
                    className={`q-preview-text ${q.text ? "" : "is-empty"}`}
                  >
                    {q.text ? q.text : "Savol matni kiritilmagan"}
                  </span>
                  <span className="q-preview-meta">
                    {q.type === "true_false" && (
                      <span className="q-type-chip">T/F</span>
                    )}
                    <span className="q-meta-item">
                      <FaClock aria-hidden="true" /> {q.timeLimit}s
                    </span>
                    <span className="q-meta-item">
                      <FaAward aria-hidden="true" /> {q.points}
                    </span>
                  </span>
                </div>
                <div className="q-card-actions">
                  <button
                    type="button"
                    className="q-action-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDuplicateQuestion(idx);
                    }}
                    title="Nusxalash"
                  >
                    <FaCopy />
                  </button>
                  {questions.length > MIN_QUESTIONS && (
                    <button
                      type="button"
                      className="q-action-btn delete"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteQuestion(idx);
                      }}
                      title="O'chirish"
                    >
                      <FaTrash />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="sidebar-add-group">
            <button
              type="button"
              className="sidebar-add-btn"
              onClick={() => handleAddQuestion("quiz")}
              disabled={questions.length >= MAX_QUESTIONS}
            >
              <FaPlus /> 4-variantli
            </button>
            <button
              type="button"
              className="sidebar-add-btn tf-add"
              onClick={() => handleAddQuestion("true_false")}
              disabled={questions.length >= MAX_QUESTIONS}
            >
              <FaCheck /> To'g'ri / Noto'g'ri
            </button>
          </div>
        </aside>

        {/* Main Content Area: Question Editor */}
        <main className="builder-main-content">
          {/* Question Text Box */}
          <div className="question-input-card">
            <div className="question-card-top-row">
              <label className="question-input-label" htmlFor="question-text">
                <span className="question-number-pill">
                  {currentIndex + 1}-savol
                </span>
                Savol matni
              </label>

              <div
                className="q-type-switcher"
                role="group"
                aria-label="Savol turi"
              >
                <button
                  type="button"
                  className={`q-type-btn ${!isCurrentTrueFalse ? "active" : ""}`}
                  onClick={() => handleQuestionTypeChange("quiz")}
                >
                  Test (4 variant)
                </button>
                <button
                  type="button"
                  className={`q-type-btn tf ${isCurrentTrueFalse ? "active" : ""}`}
                  onClick={() => handleQuestionTypeChange("true_false")}
                >
                  To'g'ri / Noto'g'ri
                </button>
              </div>
            </div>

            {isFlagQuiz && (
              <div className="question-flag">
                {currentQ.image && (
                  <img
                    className="question-image-preview"
                    src={currentQ.image}
                    alt="Savol rasmi"
                  />
                )}
                <button
                  type="button"
                  className="ui-btn ui-btn--soft"
                  onClick={() => setFlagPickerOpen(true)}
                >
                  <TbFlag aria-hidden="true" />
                  {currentQ.image ? "Bayroqni almashtirish" : "Bayroq qo'shish"}
                </button>
              </div>
            )}

            <textarea
              id="question-text"
              className="question-textarea"
              placeholder={
                isCurrentTrueFalse
                  ? "Bayon yoki faktni yozing (masalan: Yer Quyosh atrofida aylanadi)..."
                  : "Savolni shu yerga yozing..."
              }
              rows={3}
              value={currentQ.text}
              onChange={(e) => handleQuestionTextChange(e.target.value)}
            />
          </div>

          {/* Options Grid (Hatify-Style Quiz or True/False) */}
          {isCurrentTrueFalse ? (
            <div className="options-editor-grid true-false-editor-grid">
              {[0, 1].map((optIdx) => {
                const color = TRUE_FALSE_COLORS[optIdx];
                const isCorrect = currentQ.correctIndex === optIdx;
                const labelVal =
                  currentQ.options?.[optIdx] ??
                  (optIdx === 0 ? "To'g'ri" : "Noto'g'ri");

                return (
                  <div
                    key={optIdx}
                    className={`option-edit-card true-false-edit-card ${isCorrect ? "is-correct" : ""}`}
                    style={{ background: color.bg }}
                    onClick={() => handleSetCorrect(optIdx)}
                  >
                    <div className="option-shape-badge">{color.shape}</div>

                    <input
                      type="text"
                      className="option-edit-input tf-edit-input"
                      value={labelVal}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) =>
                        handleOptionChange(optIdx, e.target.value)
                      }
                      maxLength={60}
                    />

                    <button
                      type="button"
                      className={`correct-toggle-btn ${isCorrect ? "active" : ""}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleSetCorrect(optIdx);
                      }}
                      title={
                        isCorrect
                          ? "To'g'ri javob tanlangan"
                          : "To'g'ri javob sifatida belgilash"
                      }
                    >
                      <FaCheck />
                    </button>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="options-editor-grid">
              {currentQ.options.map((opt, optIdx) => {
                const color = OPTION_COLORS[optIdx % OPTION_COLORS.length];
                const isCorrect = currentQ.correctIndex === optIdx;

                return (
                  <div
                    key={optIdx}
                    className={`option-edit-card ${isCorrect ? "is-correct" : ""}`}
                    style={{
                      background: color.bg,
                    }}
                  >
                    <div className="option-shape-badge">{color.shape}</div>

                    <input
                      type="text"
                      className="option-edit-input"
                      placeholder={`${optIdx + 1}-variant matni...`}
                      value={opt}
                      onChange={(e) =>
                        handleOptionChange(optIdx, e.target.value)
                      }
                    />

                    <button
                      type="button"
                      className={`correct-toggle-btn ${isCorrect ? "active" : ""}`}
                      onClick={() => handleSetCorrect(optIdx)}
                      title={
                        isCorrect
                          ? "To'g'ri javob tanlangan"
                          : "To'g'ri javob sifatida belgilash"
                      }
                    >
                      <FaCheck />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          <div className="question-meta-bar">
            <div className="meta-item">
              <FaClock className="meta-icon" />
              <span>Vaqt:</span>
              <select
                value={currentQ.timeLimit}
                onChange={(e) => handleTimeLimitChange(e.target.value)}
                className="meta-select"
              >
                {TIME_LIMIT_OPTIONS.map((sec) => (
                  <option key={sec} value={sec}>
                    {sec} soniya
                  </option>
                ))}
              </select>
            </div>

            <div className="meta-item">
              <FaAward className="meta-icon award" />
              <span>Ball:</span>
              <select
                value={currentQ.points}
                onChange={(e) => handlePointsChange(e.target.value)}
                className="meta-select"
              >
                <option value={50}>50 ball</option>
                <option value={100}>100 ball </option>
                <option value={200}>200 ball </option>
              </select>
            </div>
          </div>

          {/* Question Explanation Box */}
          <div className="question-explanation-card">
            <label className="explanation-label">
              <FaInfoCircle /> To'g'ri javob tushuntirishi (ixtiyoriy):
            </label>
            <input
              type="text"
              className="explanation-input"
              placeholder="Nima uchun bu javob to'g'riligini tushuntirib bering..."
              value={currentQ.explanation || ""}
              onChange={(e) => handleExplanationChange(e.target.value)}
            />
          </div>

          <div className="builder-bottom-nav">
            <button
              type="button"
              className="nav-step-btn"
              disabled={currentIndex === 0}
              onClick={() => setCurrentIndex((prev) => prev - 1)}
            >
              <FaArrowLeft aria-hidden="true" /> Oldingi
            </button>
            <span className="current-step-label">
              {currentIndex + 1} / {questions.length}
            </span>
            {currentIndex < questions.length - 1 ? (
              <button
                type="button"
                className="nav-step-btn primary"
                onClick={() => setCurrentIndex((prev) => prev + 1)}
              >
                Keyingi savol <FaArrowRight aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button"
                className="nav-step-btn add"
                onClick={() => handleAddQuestion()}
                disabled={questions.length >= MAX_QUESTIONS}
              >
                <FaPlus /> Yangi savol qo'shish
              </button>
            )}
          </div>
        </main>
      </div>

      <div className="ai-builder-btn">
        <button
          type="button"
          onClick={() => setAiQuizOpen(true)}
          aria-label="AI yordamida viktorina yaratish"
          title="AI yordamida viktorina yaratish"
        >
          <IoSparkles aria-hidden="true" />
          <span className="ai-builder-btn-label">AI bilan yaratish</span>
        </button>
      </div>

      <ModalOverlay isOpen={aiQuizOpen} onClose={closeAiModal}>
        <div className="aiQuiz-container" onClick={(e) => e.stopPropagation()}>
          <div className="aiQuiz-header">
            <div className="aiQuiz-title-group">
              <span className="aiQuiz-spark-icon">
                <IoSparkles />
              </span>
              <div>
                <h2>AI yordamida viktorina yaratish</h2>
              </div>
            </div>
            <button
              type="button"
              className="aiQuiz-close-btn"
              onClick={closeAiModal}
              title="Yopish"
            >
              <IoClose />
            </button>
          </div>

          {/* 2 ta tanlov: Tez va Qo'lda yaratish */}
          <div className="aiQuiz-tab-nav">
            <div className="aiQuiz-tab-pill-box">
              <button
                type="button"
                className={`aiQuiz-tab-btn ${aiMode === "quick" ? "active" : ""}`}
                onClick={() => setAiMode("quick")}
              >
                <IoFlash /> Tez
              </button>
              <button
                type="button"
                className={`aiQuiz-tab-btn ${aiMode === "slides" ? "active" : ""}`}
                onClick={() => setAiMode("slides")}
              >
                <IoDocumentTextOutline /> Slayddan
              </button>
              <button
                type="button"
                className={`aiQuiz-tab-btn ${aiMode === "manual" ? "active" : ""}`}
                onClick={() => setAiMode("manual")}
              >
                <FaEdit /> Qo'lda yaratish
              </button>
            </div>
          </div>

          <div className="aiQuiz-body">
            {/* Savol formati tanlovi: Test / True-False / Aralash */}
            <div className="ai-format-picker">
              <label>O'yin formati</label>
              <div className="ai-format-grid">
                {AI_FORMATS.map((format) => (
                  <button
                    key={format.id}
                    type="button"
                    className={`ai-format-btn ${aiFormat === format.id ? "active" : ""}`}
                    onClick={() => setAiFormat(format.id)}
                    disabled={isGenerating}
                  >
                    {format.label}
                  </button>
                ))}
              </div>
            </div>

            {aiMode === "quick" ? (
              <div className="ai-step-card">
                <div className="ai-step-title">
                  <IoSparkles />
                  AI orqali avtomatik yaratish
                </div>

                <div className="ai-input-field">
                  <label>Mavzu yoki yo'nalish nomi</label>
                  <input
                    type="text"
                    placeholder="Masalan: Quyosh sistemasi, Alisher Navoiy, Fizika..."
                    value={aiTopic}
                    onChange={(e) => setAiTopic(e.target.value)}
                    disabled={isGenerating}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !isGenerating) {
                        e.preventDefault();
                        handleGenerateWithGemini();
                      }
                    }}
                  />
                </div>

                {aiSettingsRow}
              </div>
            ) : aiMode === "slides" ? (
              <>
                <div className="ai-step-card">
                  <div className="ai-source-switch">
                    <button
                      type="button"
                      className={`ai-format-btn ${aiSourceKind === "file" ? "active" : ""}`}
                      onClick={() => setAiSourceKind("file")}
                      disabled={isGenerating}
                    >
                      <IoCloudUploadOutline /> Fayl yuklash
                    </button>
                    <button
                      type="button"
                      className={`ai-format-btn ${aiSourceKind === "deck" ? "active" : ""}`}
                      onClick={() => setAiSourceKind("deck")}
                      disabled={isGenerating}
                    >
                      <IoAlbumsOutline /> Mening slaydlarim
                    </button>
                  </div>

                  {aiSourceKind === "file" ? (
                    <div
                      className={`ai-source-drop${isDraggingSource ? " dragging" : ""}${aiSourceFile ? " has-file" : ""}`}
                      role="button"
                      tabIndex={0}
                      aria-disabled={isGenerating}
                      onClick={() =>
                        !isGenerating && sourceInputRef.current?.click()
                      }
                      onKeyDown={(e) => {
                        if (
                          (e.key === "Enter" || e.key === " ") &&
                          !isGenerating
                        ) {
                          e.preventDefault();
                          sourceInputRef.current?.click();
                        }
                      }}
                      onDragOver={(e) => {
                        e.preventDefault();
                        if (!isGenerating) setIsDraggingSource(true);
                      }}
                      onDragLeave={() => setIsDraggingSource(false)}
                      onDrop={(e) => {
                        e.preventDefault();
                        setIsDraggingSource(false);
                        if (!isGenerating)
                          pickSourceFile(e.dataTransfer.files?.[0]);
                      }}
                    >
                      <input
                        ref={sourceInputRef}
                        type="file"
                        accept={SOURCE_FILE_ACCEPT}
                        hidden
                        onChange={(e) => {
                          pickSourceFile(e.target.files?.[0]);
                          e.target.value = "";
                        }}
                      />
                      {aiSourceFile ? (
                        <>
                          <IoDocumentTextOutline className="ai-source-drop-icon" />
                          <strong className="ai-source-drop-name">
                            {aiSourceFile.name}
                          </strong>
                          <span>
                            {(aiSourceFile.size / (1024 * 1024)).toFixed(1)} MB
                            · boshqa fayl tanlash uchun bosing
                          </span>
                        </>
                      ) : (
                        <>
                          <IoCloudUploadOutline className="ai-source-drop-icon" />
                          <strong>
                            Faylni shu yerga tashlang yoki tanlang
                          </strong>
                          <span>
                            PowerPoint (.pptx) yoki PDF · PDF 8 MB gacha
                          </span>
                        </>
                      )}
                    </div>
                  ) : (
                    <div className="ai-deck-list">
                      {slideDecks === null ? (
                        <div className="ai-deck-empty">
                          <div className="ai-spinner" /> Taqdimotlar
                          yuklanmoqda...
                        </div>
                      ) : slideDecksError ? (
                        <div className="ai-deck-empty">
                          Taqdimotlarni yuklab bo'lmadi.
                          <button
                            type="button"
                            className="ai-deck-link"
                            onClick={reloadSlideDecks}
                          >
                            Qayta urinish
                          </button>
                        </div>
                      ) : slideDecks.length === 0 ? (
                        <div className="ai-deck-empty">
                          Hali taqdimot yaratmagansiz.
                          <button
                            type="button"
                            className="ai-deck-link"
                            onClick={() => navigate("/slayd")}
                          >
                            Slayd yaratish
                          </button>
                        </div>
                      ) : (
                        slideDecks.map((deck) => (
                          <button
                            key={deck._id}
                            type="button"
                            className={`ai-deck-item${aiSourceDeckId === deck._id ? " active" : ""}`}
                            onClick={() => setAiSourceDeckId(deck._id)}
                            disabled={isGenerating}
                          >
                            <IoAlbumsOutline className="ai-deck-item-icon" />
                            <span className="ai-deck-item-text">
                              <strong>{deck.title || "Nomsiz taqdimot"}</strong>
                              <span>{deck.slideCount || 0} ta slayd</span>
                            </span>
                            {aiSourceDeckId === deck._id && (
                              <IoCheckmark className="ai-deck-item-check" />
                            )}
                          </button>
                        ))
                      )}
                    </div>
                  )}

                  <p className="ai-step-desc">
                    AI savollarni faqat slayddagi ma'lumotlar asosida tuzadi.
                  </p>
                </div>

                {aiSettingsRow}
              </>
            ) : (
              <>
                {/* 1-Qadam: Prompt */}
                <div className="ai-step-card">
                  <div className="ai-step-title">
                    1-Qadam: AI uchun prompt tayyorlash
                  </div>
                  <div className="ai-inputs-row">
                    <div className="ai-input-field flex-2">
                      <label>Mavzu nomi</label>
                      <input
                        type="text"
                        placeholder="Masalan: Fizika qonunlari, Tarix, Ingliz tili..."
                        value={aiTopic}
                        onChange={(e) => setAiTopic(e.target.value)}
                      />
                    </div>
                    <div className="ai-input-field flex-1">
                      <label>Savollar soni</label>
                      <input
                        type="number"
                        min={MIN_QUESTIONS}
                        max={MAX_QUESTIONS}
                        value={aiCount}
                        onChange={(e) => setAiCount(e.target.value)}
                        onBlur={() => setAiCount(clampQuestionCount(aiCount))}
                      />
                    </div>
                  </div>

                  <div className="prompt-display-box">
                    <label>Tayyor prompt (Nusxa oling):</label>
                    <pre className="prompt-pre">{getAiPrompt()}</pre>
                    <button
                      type="button"
                      className="copy-prompt-btn"
                      onClick={handleCopyAiPrompt}
                    >
                      <IoCopyOutline /> Promptni nusxalash
                    </button>
                  </div>
                </div>

                {/* 2-Qadam: JSON */}
                <div className="ai-step-card">
                  <div className="ai-step-title">
                    2-Qadam: Olingan JSON natijasini joylash
                  </div>
                  <p className="ai-step-desc">
                    AI qaytargan JSON kodini quyidagi maydonga tashlang:
                  </p>
                  <textarea
                    className="ai-json-textarea"
                    rows={6}
                    placeholder="AI javobini shu yerga tashlang"
                    value={aiJsonInput}
                    onChange={(e) => setAiJsonInput(e.target.value)}
                  />
                </div>
              </>
            )}
          </div>

          <div className="aiQuiz-footer">
            <button
              type="button"
              className="aiQuiz-cancel-btn"
              onClick={closeAiModal}
              disabled={isGenerating}
            >
              Bekor qilish
            </button>

            {aiMode === "quick" || aiMode === "slides" ? (
              <button
                type="button"
                className="aiQuiz-submit-btn"
                onClick={
                  aiMode === "slides"
                    ? handleGenerateFromSource
                    : handleGenerateWithGemini
                }
                disabled={isGenerating}
              >
                {isGenerating ? (
                  <>
                    <FaSpinner className="spin-icon" /> Yaratilmoqda...
                  </>
                ) : (
                  <>
                    <IoSparkles /> AI bilan yaratish
                  </>
                )}
              </button>
            ) : (
              <button
                type="button"
                className="aiQuiz-submit-btn"
                onClick={handleImportAiJson}
              >
                <IoCheckmark /> JSON'dan testlarni yuklash
              </button>
            )}
          </div>
        </div>
      </ModalOverlay>
      {flagPickerOpen && (
        <Suspense fallback={null}>
          <FlagPicker
            question={currentQ}
            usedImages={
              new Set(questions.map((q) => q.image).filter(Boolean))
            }
            onPick={handleFlagPick}
            onClose={() => setFlagPickerOpen(false)}
          />
        </Suspense>
      )}
      <ProDialog message={proMessage} onClose={() => setProMessage("")} />
    </div>
  );
}
