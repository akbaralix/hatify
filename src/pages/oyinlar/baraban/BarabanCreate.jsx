import { useMemo, useState, useRef } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  IoArrowBack,
  IoAdd,
  IoTrashOutline,
  IoCopyOutline,
  IoSparkles,
  IoClose,
  IoCheckmark,
  IoPlayOutline,
  IoPersonAddOutline,
  IoHelpCircleOutline,
  IoCreateOutline,
  IoShuffleOutline,
} from "react-icons/io5";
import { toast } from "../../../components/Toast/toast.js";
import SpinWheel from "./SpinWheel.jsx";
import {
  ACTIVE_BARABAN_KEY,
  BARABAN_LIST_KEY,
  BARABAN_NAME_PRESETS,
  DEFAULT_BARABAN_TITLE,
  WHEEL_COLORS,
  cleanBarabanQuestion,
  getBarabanStorageKey,
  getOptionLetter,
  parseBulkNames,
} from "./barabanUtils.js";
import { formatOrdinal } from "../../../utils/format.js";
import { stripJsonCodeFence } from "../../../utils/jsonText.js";
import { generateAiQuizQuestions } from "../../../api/quizApi.js";
import { getAuthToken } from "../../../utils/authSession.js";
import { parseStoredJson } from "../../../utils/storageMigration.js";
import "./BarabanCreate.css";

const QUICK_AI_TOPICS = [
  "Matematika",
  "O‘zbekiston tarixi",
  "Ingliz tili",
  "Biologiya",
];

const EMPTY_QUESTION_DRAFT = {
  question: "",
  options: ["", "", "", ""],
  correctAnswer: 0,
};
const MAX_OPTIONS = 4;
const MAX_AI_QUESTIONS = 20;

function readSavedGame(gameId) {
  if (!gameId) return null;
  try {
    return parseStoredJson(localStorage.getItem(getBarabanStorageKey(gameId)), null);
  } catch {
    return null;
  }
}

/** O'yinni saqlab, "so'nggi o'yinlar" ro'yxatining boshiga qo'yadi. */
function persistGame(gameData) {
  const gameDataStr = JSON.stringify(gameData);
  localStorage.setItem(getBarabanStorageKey(gameData.id), gameDataStr);
  localStorage.setItem(ACTIVE_BARABAN_KEY, gameDataStr);

  const parsedList = parseStoredJson(localStorage.getItem(BARABAN_LIST_KEY), []);
  const existingList = Array.isArray(parsedList) ? parsedList : [];
  const filtered = existingList.filter((g) => g.id !== gameData.id);
  filtered.unshift({
    id: gameData.id,
    title: gameData.title,
    namesCount: gameData.names.length,
    questionsCount: gameData.questions.length,
    updatedAt: gameData.updatedAt,
  });
  localStorage.setItem(BARABAN_LIST_KEY, JSON.stringify(filtered));
}

export default function BarabanCreate() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const editId = searchParams.get("id");
  const wheelRef = useRef(null);

  // localStorage har renderda emas, faqat editId o'zgarganda o'qiladi
  const existingGame = useMemo(() => readSavedGame(editId), [editId]);

  // Form State
  const [title, setTitle] = useState(
    () => existingGame?.title || DEFAULT_BARABAN_TITLE,
  );
  const [names, setNames] = useState(() =>
    Array.isArray(existingGame?.names) ? existingGame.names : [],
  );
  const [nameInput, setNameInput] = useState("");
  const [bulkInput, setBulkInput] = useState("");
  const [nameEntryMode, setNameEntryMode] = useState("single"); // 'single' | 'bulk'
  const [removeWinner, setRemoveWinner] = useState(() =>
    existingGame?.removeWinner !== undefined ? existingGame.removeWinner : true,
  );

  // Questions State
  const [questions, setQuestions] = useState(() =>
    Array.isArray(existingGame?.questions) ? existingGame.questions : [],
  );
  const [showManualQuestionModal, setShowManualQuestionModal] = useState(false);
  const [editingQuestionIndex, setEditingQuestionIndex] = useState(null);
  const [newQuestion, setNewQuestion] = useState(EMPTY_QUESTION_DRAFT);

  // AI Modal State
  const [showAiModal, setShowAiModal] = useState(false);
  const [aiTab, setAiTab] = useState(() => (getAuthToken() ? "direct" : "json"));
  const [aiTopic, setAiTopic] = useState("");
  const [aiCount, setAiCount] = useState(5);
  const [aiDifficulty, setAiDifficulty] = useState("o'rtacha");
  const [isGeneratingAi, setIsGeneratingAi] = useState(false);
  const [aiErrorMsg, setAiErrorMsg] = useState("");
  const [aiJsonInput, setAiJsonInput] = useState("");

  // Participants management
  const addParsedNames = (raw) => {
    const { added, skippedCount } = parseBulkNames(raw, names);
    if (added.length === 0) {
      if (skippedCount > 0) {
        toast.warning("Kiritilgan ismlar ro‘yxatda allaqachon mavjud!");
      }
      return false;
    }
    setNames((prev) => [...prev, ...added]);
    if (added.length > 1) {
      toast.success(`${added.length} ta qatnashchi qo‘shildi`);
    }
    return true;
  };

  const handleAddName = (e) => {
    if (e) e.preventDefault();
    if (!nameInput.trim()) return;
    if (addParsedNames(nameInput)) {
      setNameInput("");
    }
  };

  const handleSingleInputPaste = (e) => {
    const pasted = e.clipboardData?.getData("text") || "";
    if (/[\n,;\t]/.test(pasted)) {
      e.preventDefault();
      addParsedNames(pasted);
      setNameInput("");
    }
  };

  const handleAddBulkNames = () => {
    if (!bulkInput.trim()) {
      toast.warning("Ismlar ro‘yxatini kiriting!");
      return;
    }
    if (addParsedNames(bulkInput)) {
      setBulkInput("");
      setNameEntryMode("single");
    }
  };

  const handleApplyPreset = (preset) => {
    const { added } = parseBulkNames(preset.names.join("\n"), names);
    if (added.length === 0) {
      setNames([...preset.names]);
    } else {
      setNames((prev) => [...prev, ...added]);
    }
    toast.success(`"${preset.label}" qo‘shildi`);
  };

  const handleShuffleNames = () => {
    if (names.length < 2) return;
    const copy = [...names];
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    setNames(copy);
  };

  const handleRemoveName = (indexToRemove) => {
    setNames((prev) => prev.filter((_, idx) => idx !== indexToRemove));
  };

  const handleClearNames = () => {
    setNames([]);
  };

  // Manual Question management (Add + Edit)
  const openCreateQuestionModal = () => {
    setEditingQuestionIndex(null);
    setNewQuestion(EMPTY_QUESTION_DRAFT);
    setShowManualQuestionModal(true);
  };

  const openEditQuestionModal = (idx) => {
    const target = questions[idx];
    if (!target) return;
    const paddedOptions = Array.from(
      { length: MAX_OPTIONS },
      (_, i) => target.options?.[i] || "",
    );
    setEditingQuestionIndex(idx);
    setNewQuestion({
      question: target.question || "",
      options: paddedOptions,
      correctAnswer:
        typeof target.correctAnswer === "number" ? target.correctAnswer : 0,
    });
    setShowManualQuestionModal(true);
  };

  const handleSaveManualQuestion = () => {
    if (!newQuestion.question.trim()) {
      toast.warning("Savol matnini kiriting!");
      return;
    }
    const cleaned = cleanBarabanQuestion(newQuestion);
    if (cleaned.options.length < 2) {
      toast.warning("Kamida 2 ta javob varianti kiriting!");
      return;
    }

    if (editingQuestionIndex !== null) {
      setQuestions((prev) =>
        prev.map((item, idx) => (idx === editingQuestionIndex ? cleaned : item)),
      );
      toast.success("Savol yangilandi!");
    } else {
      setQuestions((prev) => [...prev, cleaned]);
      toast.success("Savol qo‘shildi!");
    }

    setNewQuestion(EMPTY_QUESTION_DRAFT);
    setEditingQuestionIndex(null);
    setShowManualQuestionModal(false);
  };

  const handleRemoveQuestion = (index) => {
    setQuestions((prev) => prev.filter((_, idx) => idx !== index));
  };

  // Direct AI Question Generation
  const handleDirectAiGenerate = async () => {
    const topic = aiTopic.trim();
    if (!topic) {
      toast.warning("Iltimos, mavzu nomini kiriting!");
      return;
    }

    const safeCount = Math.min(Math.max(Number(aiCount) || 5, 1), MAX_AI_QUESTIONS);
    setIsGeneratingAi(true);
    setAiErrorMsg("");

    try {
      const res = await generateAiQuizQuestions({
        topic,
        count: safeCount,
        difficulty: aiDifficulty,
        timeLimit: 20,
        questionFormat: "quiz",
      });

      const generated = Array.isArray(res?.questions) ? res.questions : [];
      if (generated.length === 0) {
        throw new Error("AI savollar yaratmadi, qayta urinib ko‘ring");
      }

      const normalized = generated
        .map((item) =>
          cleanBarabanQuestion({
            question: item?.text || item?.question || "",
            options: Array.isArray(item?.options) ? item.options : [],
            correctAnswer:
              typeof item?.correctIndex === "number"
                ? item.correctIndex
                : item?.correctAnswer || 0,
          }),
        )
        .filter((q) => q.question && q.options.length >= 2);

      if (normalized.length === 0) {
        throw new Error("Yaratilgan savollar formati mos kelmadi");
      }

      setQuestions((prev) => [...prev, ...normalized]);
      setShowAiModal(false);
      toast.success(`${normalized.length} ta savol AI orqali qo‘shildi!`);
    } catch (err) {
      const msg =
        err?.message ||
        "Avtomatik AI hozircha mavjud emas. Prompt / JSON orqali yuklashingiz mumkin.";
      setAiErrorMsg(msg);
    } finally {
      setIsGeneratingAi(false);
    }
  };

  // AI Prompt copy
  const getAiPrompt = () => {
    const topic = aiTopic.trim() || "Umumiy bilimlar";
    const count = aiCount || 5;
    return `Siz ta'lim bo'yicha ekspert AI siz. Menga '${topic}' mavzusida ${count} ta test savolini aniq ushbu JSON formatda tuzib bering:
[
{
"question": "Savol matni",
"options": ["A variant", "B variant", "C variant", "D variant"],
"correctAnswer": 0
}
]
Javobda faqat valid JSON massivini qaytaring, boshqa ortiqcha matn yozmang.`;
  };

  const handleCopyAiPrompt = async () => {
    const promptText = getAiPrompt();
    try {
      await navigator.clipboard.writeText(promptText);
      toast.success("Prompt nusxalandi!");
    } catch {
      toast.info("Promptdan nusxa oling!");
    }
  };

  // JSON Import
  const handleImportJson = () => {
    if (!aiJsonInput.trim()) {
      toast.warning("Iltimos, JSON ma'lumotni kiriting!");
      return;
    }

    try {
      const parsed = JSON.parse(stripJsonCodeFence(aiJsonInput.trim()));
      if (!Array.isArray(parsed) || parsed.length === 0) {
        throw new Error("JSON ma'lumot testlar massivi bo'lishi kerak!");
      }

      const validated = parsed.map((item, idx) => {
        if (
          !item.question ||
          !Array.isArray(item.options) ||
          item.options.length < 2
        ) {
          throw new Error(
            `${idx + 1}-savol formati noto'g'ri (savol matni yoki variantlar yetishmaydi).`,
          );
        }
        const cleaned = cleanBarabanQuestion({
          question: String(item.question),
          options: item.options,
          correctAnswer: item.correctAnswer,
        });
        if (cleaned.options.length < 2) {
          throw new Error(
            `${idx + 1}-savolda kamida 2 ta bo'sh bo'lmagan variant bo'lishi kerak.`,
          );
        }
        return cleaned;
      });

      setQuestions((prev) => [...prev, ...validated]);
      setAiJsonInput("");
      setShowAiModal(false);
      toast.success(`${validated.length} ta test muvaffaqiyatli yuklandi!`);
    } catch (err) {
      toast.error(`JSON xatoligi: ${err.message || "Format noto'g'ri"}`);
    }
  };

  // Save game to localStorage
  const handleSaveGame = () => {
    if (names.length < 2) {
      toast.warning("Barabanda kamida 2 ta qatnashchi bo'lishi shart!");
      return;
    }

    const sanitizedQuestions = questions
      .map(cleanBarabanQuestion)
      .filter((q) => q.question && q.options.length >= 2);

    const gameId = editId || `baraban_${Date.now()}`;
    const gameData = {
      id: gameId,
      title: title.trim() || DEFAULT_BARABAN_TITLE,
      names,
      removeWinner,
      questions: sanitizedQuestions,
      createdAt: existingGame?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    try {
      persistGame(gameData);
      toast.success("O‘yin saqlandi!");
      navigate(`/oyinlar/baraban/play/${gameId}`);
    } catch {
      toast.error("O‘yinni saqlashda xatolik yuz berdi.");
    }
  };

  return (
    <div className="baraban-create-page">
      {/* Top Header */}
      <header className="baraban-create-header">
        <div className="baraban-header-left">
          <button
            type="button"
            className="baraban-circle-btn"
            onClick={() => navigate("/oyinlar")}
            aria-label="O‘yinlarga qaytish"
            title="O‘yinlarga qaytish"
          >
            <IoArrowBack />
          </button>
          <div>
            <h1 className="baraban-page-title">
              {editId ? "Barabanni tahrirlash" : "Aylanuvchi Baraban yaratish"}
            </h1>
            <p className="baraban-page-meta tabular-nums">
              <span>{names.length} ta qatnashchi</span>
              <span aria-hidden="true">·</span>
              <span>{questions.length} ta savol</span>
              <span aria-hidden="true">·</span>
              <span>{removeWinner ? "Bir martalik" : "Takroriy"}</span>
            </p>
          </div>
        </div>

        <button
          type="button"
          className="baraban-primary-btn save-game-btn"
          onClick={handleSaveGame}
        >
          <IoPlayOutline /> Saqlash va o‘ynash
        </button>
      </header>

      <div className="baraban-create-layout">
        {/* Left Column: Studio Wheel Preview */}
        <aside className="baraban-wheel-panel">
          <div className="baraban-card wheel-preview-card">
            <div className="wheel-card-header">
              <span className="wheel-stage-label">Jonli ko‘rinish</span>
              <span className="wheel-participant-count tabular-nums">
                {names.length} ta sektor
              </span>
            </div>

            <div className="wheel-canvas-stage">
              <SpinWheel ref={wheelRef} items={names} size={356} />
            </div>

            <div className="wheel-preview-footer">
              <button
                type="button"
                className="baraban-secondary-btn wheel-test-spin-btn"
                onClick={() => wheelRef.current?.spin()}
                disabled={names.length < 2}
              >
                <IoPlayOutline /> Sinov uchun aylantirish
              </button>
              <p className="wheel-helper-text">
                {names.length < 2
                  ? "Boshlash uchun kamida 2 ta qatnashchi qo‘shing"
                  : "Markazni bosib ham barabanni aylantirishingiz mumkin"}
              </p>
            </div>
          </div>
        </aside>

        {/* Right Column: Guided Configuration */}
        <main className="baraban-form-panel">
          {/* Step 1: Title & Rule */}
          <section className="baraban-card">
            <div className="baraban-field-group">
              <label htmlFor="baraban-title-input" className="section-title">
                1. O‘yin nomi
              </label>
              <input
                id="baraban-title-input"
                type="text"
                className="baraban-input"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Masalan: 9-A sinf viktorinasi"
                maxLength={80}
              />
            </div>

            <div className="baraban-divider" />

            <div className="baraban-field-group">
              <div className="rule-header-line">
                <span className="section-title">Aylanish qoidasi</span>
              </div>
              <div className="baraban-segmented" role="group" aria-label="Baraban qoidasi">
                <button
                  type="button"
                  className={`segmented-option ${removeWinner ? "active" : ""}`}
                  onClick={() => setRemoveWinner(true)}
                >
                  Tushgan ism olib tashlansin
                </button>
                <button
                  type="button"
                  className={`segmented-option ${!removeWinner ? "active" : ""}`}
                  onClick={() => setRemoveWinner(false)}
                >
                  Barabanda qolsin
                </button>
              </div>
              <p className="section-hint">
                {removeWinner
                  ? "Har bir qatnashchi faqat bir marta tanlanadi — darsda hamma navbat olishi uchun qulay."
                  : "Tanlangan ism g‘ildirakda qoladi va keyingi aylanishlarda yana tushishi mumkin."}
              </p>
            </div>
          </section>

          {/* Step 2: Fast Participants Entry */}
          <section className="baraban-card">
            <div className="section-header-row">
              <div>
                <h2 className="section-title tabular-nums">
                  2. Qatnashchilar ({names.length})
                </h2>
                <p className="section-subtitle">
                  Ismlarni bittadan yozing yoki butun ro‘yxatni nusxalab tashlang
                </p>
              </div>

              <div className="baraban-segmented compact" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={nameEntryMode === "single"}
                  className={`segmented-option ${nameEntryMode === "single" ? "active" : ""}`}
                  onClick={() => setNameEntryMode("single")}
                >
                  Bittadan
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={nameEntryMode === "bulk"}
                  className={`segmented-option ${nameEntryMode === "bulk" ? "active" : ""}`}
                  onClick={() => setNameEntryMode("bulk")}
                >
                  Ro‘yxatdan
                </button>
              </div>
            </div>

            {nameEntryMode === "single" ? (
              <form onSubmit={handleAddName} className="name-input-row">
                <input
                  type="text"
                  className="baraban-input flex-1"
                  placeholder="Ism kiriting (yoki vergul bilan bir nechta yozing)..."
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  onPaste={handleSingleInputPaste}
                />
                <button
                  type="submit"
                  className="baraban-primary-btn add-btn"
                  disabled={!nameInput.trim()}
                >
                  <IoPersonAddOutline /> Qo‘shish
                </button>
              </form>
            ) : (
              <div className="bulk-entry-box">
                <textarea
                  className="baraban-textarea bulk-textarea"
                  rows={4}
                  placeholder={"Har bir ismni yangi qatorga yoki vergul bilan kiriting:\nAziza\nJasur\nMadina"}
                  value={bulkInput}
                  onChange={(e) => setBulkInput(e.target.value)}
                />
                <div className="bulk-actions">
                  <span className="section-hint">
                    Tartib raqamlar (1., 2.) avtomatik tozalanadi
                  </span>
                  <button
                    type="button"
                    className="baraban-primary-btn"
                    onClick={handleAddBulkNames}
                    disabled={!bulkInput.trim()}
                  >
                    <IoCheckmark /> Ro‘yxatni qo‘shish
                  </button>
                </div>
              </div>
            )}

            {/* Quick Start Presets */}
            <div className="presets-row">
              <span className="presets-label">Tez to‘ldirish:</span>
              <div className="presets-buttons">
                {BARABAN_NAME_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    className="preset-btn"
                    onClick={() => handleApplyPreset(preset)}
                  >
                    + {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="names-list-header">
              <span className="names-list-caption tabular-nums">
                Qo‘shilgan ismlar ({names.length})
              </span>
              {names.length > 0 && (
                <div className="name-actions-row">
                  {names.length >= 2 && (
                    <button
                      type="button"
                      className="baraban-text-btn"
                      onClick={handleShuffleNames}
                    >
                      <IoShuffleOutline /> Aralashtirish
                    </button>
                  )}
                  <button
                    type="button"
                    className="baraban-text-btn danger"
                    onClick={handleClearNames}
                  >
                    Tozalash
                  </button>
                </div>
              )}
            </div>

            <div className="names-chips-list">
              {names.length === 0 ? (
                <div className="empty-notice">
                  Hozircha ism qo‘shilmagan. Yuqoridan kiriting yoki tez to‘ldirish tugmasini bosing.
                </div>
              ) : (
                names.map((name, idx) => (
                  <span key={`${name}-${idx}`} className="name-chip">
                    <span
                      className="chip-color-dot"
                      style={{
                        backgroundColor:
                          WHEEL_COLORS[idx % WHEEL_COLORS.length],
                      }}
                      aria-hidden="true"
                    />
                    <span className="chip-text">{name}</span>
                    <button
                      type="button"
                      className="chip-remove-btn"
                      onClick={() => handleRemoveName(idx)}
                      aria-label={`${name} ismini o‘chirish`}
                      title="O‘chirish"
                    >
                      <IoClose />
                    </button>
                  </span>
                ))
              )}
            </div>
          </section>

          {/* Step 3: Optional Quiz Questions */}
          <section className="baraban-card">
            <div className="section-header-row">
              <div>
                <h2 className="section-title tabular-nums">
                  3. Savollar to‘plami ({questions.length})
                </h2>
                <p className="section-subtitle">
                  Ixtiyoriy — ism tanlanganda avtomatik savol chiqariladi
                </p>
              </div>

              <div className="question-tools-row">
                <button
                  type="button"
                  className="baraban-ai-btn"
                  onClick={() => {
                    setAiErrorMsg("");
                    setShowAiModal(true);
                  }}
                >
                  <IoSparkles /> AI bilan tuzish
                </button>
                <button
                  type="button"
                  className="baraban-secondary-btn"
                  onClick={openCreateQuestionModal}
                >
                  <IoAdd /> Savol qo‘shish
                </button>
              </div>
            </div>

            {questions.length === 0 ? (
              <div className="empty-notice questions-empty">
                <IoHelpCircleOutline className="empty-icon" />
                <p>
                  Savol qo‘shish shart emas — bo‘sh qoldirsangiz baraban faqat
                  ishtirokchi tanlash uchun ishlaydi.
                </p>
              </div>
            ) : (
              <div className="questions-items-list">
                {questions.map((q, idx) => (
                  <div key={idx} className="question-item-row">
                    <div className="question-item-top">
                      <span className="q-index tabular-nums">
                        {formatOrdinal(idx)}.
                      </span>
                      <h3 className="q-title-text">{q.question}</h3>
                      <div className="q-item-actions">
                        <button
                          type="button"
                          className="q-icon-btn"
                          onClick={() => openEditQuestionModal(idx)}
                          aria-label="Savolni tahrirlash"
                          title="Tahrirlash"
                        >
                          <IoCreateOutline />
                        </button>
                        <button
                          type="button"
                          className="q-icon-btn danger"
                          onClick={() => handleRemoveQuestion(idx)}
                          aria-label="Savolni o‘chirish"
                          title="O‘chirish"
                        >
                          <IoTrashOutline />
                        </button>
                      </div>
                    </div>

                    <div className="q-options-grid">
                      {q.options.map((opt, oIdx) => {
                        const isCorrect = q.correctAnswer === oIdx;
                        return (
                          <div
                            key={oIdx}
                            className={`q-option-box ${isCorrect ? "correct" : ""}`}
                          >
                            <span className="q-option-letter">
                              {getOptionLetter(oIdx)}
                            </span>
                            <span className="q-option-val">{opt}</span>
                            {isCorrect && (
                              <span className="q-correct-mark">
                                <IoCheckmark /> To‘g‘ri
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </main>
      </div>

      {/* Manual Question Add / Edit Modal */}
      {showManualQuestionModal && (
        <div
          className="baraban-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="manual-q-modal-title"
        >
          <div className="baraban-modal-card">
            <div className="modal-header">
              <h3 id="manual-q-modal-title">
                {editingQuestionIndex !== null
                  ? "Savolni tahrirlash"
                  : "Yangi savol qo‘shish"}
              </h3>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setShowManualQuestionModal(false)}
                aria-label="Yopish"
              >
                <IoClose />
              </button>
            </div>

            <div className="modal-body">
              <div>
                <label htmlFor="manual-q-text" className="modal-label">
                  Savol matni
                </label>
                <input
                  id="manual-q-text"
                  type="text"
                  className="baraban-input"
                  placeholder="Masalan: O‘zbekiston poytaxti qaysi shahar?"
                  value={newQuestion.question}
                  onChange={(e) =>
                    setNewQuestion({ ...newQuestion, question: e.target.value })
                  }
                />
              </div>

              <div>
                <span className="modal-label">
                  Javob variantlari (to‘g‘risini belgilang)
                </span>
                <div className="manual-options-list">
                  {newQuestion.options.map((opt, oIdx) => (
                    <div key={oIdx} className="manual-opt-row">
                      <button
                        type="button"
                        className={`opt-radio-btn ${
                          newQuestion.correctAnswer === oIdx ? "selected" : ""
                        }`}
                        onClick={() =>
                          setNewQuestion({ ...newQuestion, correctAnswer: oIdx })
                        }
                        aria-label={`${getOptionLetter(oIdx)} variantni to‘g‘ri deb belgilash`}
                        title="To‘g‘ri javob qilish"
                      >
                        {getOptionLetter(oIdx)}
                      </button>
                      <input
                        type="text"
                        className="baraban-input flex-1"
                        placeholder={`${getOptionLetter(oIdx)} variant${oIdx >= 2 ? " (ixtiyoriy)" : ""}`}
                        value={opt}
                        onChange={(e) => {
                          const updated = [...newQuestion.options];
                          updated[oIdx] = e.target.value;
                          setNewQuestion({ ...newQuestion, options: updated });
                        }}
                      />
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="modal-footer">
              <button
                type="button"
                className="baraban-secondary-btn"
                onClick={() => setShowManualQuestionModal(false)}
              >
                Bekor qilish
              </button>
              <button
                type="button"
                className="baraban-primary-btn"
                onClick={handleSaveManualQuestion}
              >
                <IoCheckmark />{" "}
                {editingQuestionIndex !== null ? "Saqlash" : "Qo‘shish"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* AI Generator & JSON Import Modal */}
      {showAiModal && (
        <div
          className="baraban-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ai-q-modal-title"
        >
          <div className="baraban-modal-card ai-modal-card">
            <div className="modal-header">
              <div className="ai-modal-title-box">
                <span className="ai-icon-bubble">
                  <IoSparkles />
                </span>
                <div>
                  <h3 id="ai-q-modal-title">AI bilan savollar yaratish</h3>
                </div>
              </div>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setShowAiModal(false)}
                aria-label="Yopish"
              >
                <IoClose />
              </button>
            </div>

            <div className="modal-body">
              <div className="baraban-segmented full-width" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={aiTab === "direct"}
                  className={`segmented-option ${aiTab === "direct" ? "active" : ""}`}
                  onClick={() => setAiTab("direct")}
                >
                  1 bosishda AI yaratish
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={aiTab === "json"}
                  className={`segmented-option ${aiTab === "json" ? "active" : ""}`}
                  onClick={() => setAiTab("json")}
                >
                  Prompt / JSON orqali
                </button>
              </div>

              {aiTab === "direct" ? (
                <div className="ai-step-box">
                  <div className="ai-topic-presets">
                    {QUICK_AI_TOPICS.map((topic) => (
                      <button
                        key={topic}
                        type="button"
                        className="preset-btn"
                        onClick={() => setAiTopic(topic)}
                      >
                        {topic}
                      </button>
                    ))}
                  </div>

                  <div className="ai-inputs-grid three-cols">
                    <div>
                      <label htmlFor="ai-topic-input" className="modal-label">
                        Mavzu
                      </label>
                      <input
                        id="ai-topic-input"
                        type="text"
                        className="baraban-input"
                        placeholder="Masalan: O‘zbekiston tarixi"
                        value={aiTopic}
                        onChange={(e) => setAiTopic(e.target.value)}
                      />
                    </div>
                    <div>
                      <label htmlFor="ai-count-input" className="modal-label">
                        Savollar soni
                      </label>
                      <input
                        id="ai-count-input"
                        type="number"
                        min={1}
                        max={20}
                        className="baraban-input tabular-nums"
                        value={aiCount}
                        onChange={(e) => setAiCount(Number(e.target.value))}
                      />
                    </div>
                    <div>
                      <label htmlFor="ai-diff-select" className="modal-label">
                        Daraja
                      </label>
                      <select
                        id="ai-diff-select"
                        className="baraban-input"
                        value={aiDifficulty}
                        onChange={(e) => setAiDifficulty(e.target.value)}
                      >
                        <option value="oson">Oson</option>
                        <option value="o'rtacha">O‘rtacha</option>
                        <option value="qiyin">Qiyin</option>
                      </select>
                    </div>
                  </div>

                  {aiErrorMsg && (
                    <div className="ai-inline-notice">
                      <p>{aiErrorMsg}</p>
                      <button
                        type="button"
                        className="baraban-text-btn"
                        onClick={() => setAiTab("json")}
                      >
                        Prompt / JSON bo‘limiga o‘tish →
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <>
                  <div className="ai-step-box">
                    <div className="step-title">
                      1-qadam: Prompt tayyorlash va nusxalash
                    </div>
                    <div className="ai-inputs-grid">
                      <div>
                        <label className="modal-label">Mavzu nomi</label>
                        <input
                          type="text"
                          className="baraban-input"
                          placeholder="Masalan: Fizika qonunlari..."
                          value={aiTopic}
                          onChange={(e) => setAiTopic(e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="modal-label">Savollar soni</label>
                        <input
                          type="number"
                          min={1}
                          max={30}
                          className="baraban-input tabular-nums"
                          value={aiCount}
                          onChange={(e) => setAiCount(Number(e.target.value))}
                        />
                      </div>
                    </div>

                    <div className="prompt-preview-wrap">
                      <pre className="prompt-code-block">{getAiPrompt()}</pre>
                      <button
                        type="button"
                        className="baraban-secondary-btn copy-prompt-btn"
                        onClick={handleCopyAiPrompt}
                      >
                        <IoCopyOutline /> Promptni nusxalash
                      </button>
                    </div>
                  </div>

                  <div className="ai-step-box">
                    <div className="step-title">
                      2-qadam: JSON natijani joylash
                    </div>
                    <textarea
                      className="baraban-textarea"
                      placeholder='[\n  {\n    "question": "Savol matni",\n    "options": ["A", "B", "C", "D"],\n    "correctAnswer": 0\n  }\n]'
                      rows={5}
                      value={aiJsonInput}
                      onChange={(e) => setAiJsonInput(e.target.value)}
                    />
                  </div>
                </>
              )}
            </div>

            <div className="modal-footer">
              <button
                type="button"
                className="baraban-secondary-btn"
                onClick={() => setShowAiModal(false)}
              >
                Bekor qilish
              </button>
              {aiTab === "direct" ? (
                <button
                  type="button"
                  className="baraban-primary-btn"
                  onClick={handleDirectAiGenerate}
                  disabled={isGeneratingAi}
                >
                  <IoSparkles />{" "}
                  {isGeneratingAi ? "Yaratilmoqda..." : "Savollar yaratish"}
                </button>
              ) : (
                <button
                  type="button"
                  className="baraban-primary-btn"
                  onClick={handleImportJson}
                >
                  <IoCheckmark /> JSON’dan yuklash
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
