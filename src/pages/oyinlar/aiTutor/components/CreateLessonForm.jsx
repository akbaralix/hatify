import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  TbAlertTriangle,
  TbCheck,
  TbCloudUpload,
  TbFileTypePdf,
  TbPresentation,
  TbRefresh,
  TbSparkles,
  TbUser,
  TbUsersGroup,
  TbX,
} from "react-icons/tb";
import {
  analyzeTutorSession,
  createTutorSession,
  removeTutorMaterial,
  uploadTutorMaterial,
} from "../../../../api/aiTutorApi.js";
import {
  LANGUAGE_OPTIONS,
  LEVEL_OPTIONS,
  AUDIENCE_OPTIONS,
  MAX_TUTOR_FILES,
  TUTOR_ACCEPT,
  formatBytes,
  titleFromFileName,
  validateTutorFile,
} from "../tutorUtils.js";

let keySeq = 0;
const BUSY = new Set(["queued", "uploading", "processing", "removing"]);

function itemFromMaterial(m) {
  return { key: `m-${m._id}`, name: m.name, size: m.size, kind: m.kind, status: "done", progress: 1, material: m };
}

function FileRow({ item, onRemove, onRetry }) {
  const { status, kind, name, size, progress, material, error } = item;
  const pct = Math.round((progress || 0) * 100);
  let meta = "";
  if (status === "queued") meta = "Navbatda…";
  else if (status === "uploading") meta = `Yuklanmoqda… ${pct}%`;
  else if (status === "processing") meta = "Fayl tekshirilmoqda…";
  else if (status === "removing") meta = "Olib tashlanmoqda…";
  else if (status === "done" && material) {
    meta = `${formatBytes(size)} · ${material.unitCount} ${material.unitType === "page" ? "sahifa" : "slayd"}`;
  } else if (status === "error" || status === "invalid") meta = error;

  return (
    <li className={`tutor-file tutor-file--${status}`}>
      <span className={`tutor-file__icon tutor-file__icon--${kind || "other"}`} aria-hidden="true">
        {kind === "pdf" ? <TbFileTypePdf /> : <TbPresentation />}
      </span>
      <div className="tutor-file__body">
        <div className="tutor-file__name" title={name}>
          {name}
        </div>
        <div className="tutor-file__meta" role={status === "error" || status === "invalid" ? "alert" : undefined}>
          {status === "done" && <TbCheck className="tutor-file__ok" aria-hidden="true" />}
          {(status === "error" || status === "invalid") && <TbAlertTriangle aria-hidden="true" />}
          <span>{meta}</span>
        </div>
        {(status === "uploading" || status === "processing" || status === "queued") && (
          <div
            className={`tutor-file__bar ${status === "processing" ? "is-indeterminate" : ""}`}
            role="progressbar"
            aria-label={`${name} yuklanishi`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={status === "processing" ? undefined : pct}
          >
            <span style={{ width: `${status === "processing" ? 100 : pct}%` }} />
          </div>
        )}
        {status === "done" && material?.warnings?.length > 0 && (
          <ul className="tutor-file__warnings">
            {material.warnings.slice(0, 3).map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        )}
      </div>
      <div className="tutor-file__actions">
        {status === "error" && item.retryable && (
          <button type="button" className="tutor-icon-btn" onClick={() => onRetry(item)} aria-label={`${name} — qayta yuklash`}>
            <TbRefresh />
          </button>
        )}
        <button
          type="button"
          className="tutor-icon-btn"
          onClick={() => onRemove(item)}
          disabled={status === "processing" || status === "removing"}
          aria-label={`${name} — olib tashlash`}
        >
          <TbX />
        </button>
      </div>
    </li>
  );
}

/**
 * Yangi dars: material yuklash + sozlamalar. Mavjud qoralama (draft) yoki xato bilan tugagan
 * sessiya uchun ham ishlatiladi (session va materials beriladi).
 */
export default function CreateLessonForm({ session = null, materials = [], onStarted }) {
  const queryClient = useQueryClient();
  const [items, setItems] = useState(() => materials.map(itemFromMaterial));
  const [title, setTitle] = useState(session?.title || "");
  const [titleTouched, setTitleTouched] = useState(Boolean(session?.title));
  const [level, setLevel] = useState(session?.level || "beginner");
  const [language, setLanguage] = useState(session?.language || "uz");
  const [audience, setAudience] = useState(session?.audience || "individual");
  const [dragOver, setDragOver] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");
  const sessionIdRef = useRef(session?._id || "");
  const sessionPromise = useRef(null);
  const queue = useRef(Promise.resolve());
  const aborts = useRef(new Map());
  const removed = useRef(new Set());
  const inputRef = useRef(null);
  const settingsRef = useRef({ title, level, language, audience });

  useEffect(() => {
    settingsRef.current = { title, level, language, audience };
  }, [title, level, language, audience]);

  // Sahifadan chiqilganda tugallanmagan yuklashlarni to'xtatamiz
  useEffect(() => {
    const map = aborts.current;
    return () => map.forEach((abort) => abort());
  }, []);

  const update = (key, patch) => setItems((prev) => prev.map((i) => (i.key === key ? { ...i, ...patch } : i)));

  const ensureSession = (firstName) => {
    if (sessionIdRef.current) return Promise.resolve(sessionIdRef.current);
    if (!sessionPromise.current) {
      const s = settingsRef.current;
      sessionPromise.current = createTutorSession({
        title: (s.title.trim() || titleFromFileName(firstName) || "Yangi dars").slice(0, 120),
        level: s.level,
        language: s.language,
        audience: s.audience,
      })
        .then((res) => {
          sessionIdRef.current = res.session._id;
          queryClient.invalidateQueries({ queryKey: ["aiTutor", "sessions"] });
          return res.session._id;
        })
        .catch((err) => {
          sessionPromise.current = null;
          throw err;
        });
    }
    return sessionPromise.current;
  };

  const uploadOne = async (item) => {
    if (removed.current.has(item.key)) return;
    update(item.key, { status: "uploading", progress: 0, error: "" });
    let id;
    try {
      id = await ensureSession(item.name);
    } catch (err) {
      update(item.key, { status: "error", error: err?.message || "Dars yaratib bo‘lmadi.", retryable: true });
      return;
    }
    if (removed.current.has(item.key)) return;
    const { promise, abort } = uploadTutorMaterial(id, item.file, {
      onProgress: (p) => update(item.key, { progress: p, status: p >= 1 ? "processing" : "uploading" }),
    });
    aborts.current.set(item.key, abort);
    try {
      const res = await promise;
      update(item.key, { status: "done", progress: 1, material: res.material, size: res.material?.size ?? item.size });
    } catch (err) {
      if (err?.aborted) return;
      const status = Number(err?.status) || 0;
      const retryable = !status || status >= 500 || status === 408 || status === 429;
      update(item.key, { status: "error", error: err?.message || "Faylni yuklab bo‘lmadi.", retryable });
    } finally {
      aborts.current.delete(item.key);
    }
  };

  const enqueue = (item) => {
    queue.current = queue.current.then(() => uploadOne(item)).catch(() => {});
  };

  const addFiles = (fileList) => {
    setFormError("");
    const files = Array.from(fileList || []);
    if (!files.length) return;
    const active = items.filter((i) => i.status !== "error" && i.status !== "invalid");
    const accepted = [];
    const rejected = [];
    for (const file of files) {
      const check = validateTutorFile(file, [...active, ...accepted]);
      const base = { key: `f${++keySeq}`, file, name: file.name, size: file.size, progress: 0 };
      if (!check.ok) rejected.push({ ...base, kind: null, status: "invalid", error: check.error });
      else accepted.push({ ...base, kind: check.kind, status: "queued", error: "" });
    }
    if (accepted.length && !titleTouched && !title.trim()) {
      const auto = titleFromFileName(accepted[0].name);
      setTitle(auto);
      settingsRef.current = { ...settingsRef.current, title: auto };
    }
    setItems((prev) => [...prev, ...accepted, ...rejected]);
    accepted.forEach(enqueue);
  };

  const removeItem = async (item) => {
    if (item.status === "processing" || item.status === "removing") return;
    if (item.status === "uploading" || item.status === "queued") {
      removed.current.add(item.key);
      aborts.current.get(item.key)?.();
    }
    if (item.status === "done" && item.material && sessionIdRef.current) {
      update(item.key, { status: "removing" });
      try {
        await removeTutorMaterial(sessionIdRef.current, item.material._id);
      } catch (err) {
        update(item.key, { status: "done" });
        setFormError(err?.message || "Faylni olib tashlab bo‘lmadi.");
        return;
      }
    }
    removed.current.add(item.key);
    setItems((prev) => prev.filter((i) => i.key !== item.key));
  };

  const retryItem = (item) => {
    removed.current.delete(item.key);
    update(item.key, { status: "queued", progress: 0, error: "" });
    enqueue(item);
  };

  const doneCount = items.filter((i) => i.status === "done").length;
  const busy = items.some((i) => BUSY.has(i.status));
  const canSubmit = doneCount > 0 && !busy && title.trim().length > 0 && !submitting;
  const retrying = session?.status === "failed";

  const submit = async (e) => {
    e.preventDefault();
    if (!canSubmit) {
      if (!doneCount) setFormError("Avval kamida bitta dars materialini yuklang.");
      else if (!title.trim()) setFormError("Dars nomini kiriting.");
      return;
    }
    setSubmitting(true);
    setFormError("");
    try {
      await analyzeTutorSession(sessionIdRef.current, { title: title.trim(), level, language, audience });
      queryClient.invalidateQueries({ queryKey: ["aiTutor"] });
      onStarted?.(sessionIdRef.current);
    } catch (err) {
      setFormError(err?.message || "Tahlilni boshlab bo‘lmadi. Qayta urinib ko‘ring.");
      setSubmitting(false);
    }
  };

  const slotsLeft = MAX_TUTOR_FILES - items.filter((i) => i.status !== "error" && i.status !== "invalid").length;

  return (
    <form className="tutor-create" onSubmit={submit} noValidate>
      <div
        className={`tutor-drop ${dragOver ? "is-over" : ""} ${slotsLeft <= 0 ? "is-full" : ""}`}
        onDragEnter={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragOver={(e) => {
          e.preventDefault();
          e.dataTransfer.dropEffect = "copy";
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) setDragOver(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          if (slotsLeft > 0) addFiles(e.dataTransfer.files);
        }}
        onClick={(e) => {
          if (e.target === e.currentTarget && slotsLeft > 0) inputRef.current?.click();
        }}
      >
        <input
          ref={inputRef}
          type="file"
          accept={TUTOR_ACCEPT}
          multiple
          hidden
          onChange={(e) => {
            addFiles(e.target.files);
            e.target.value = "";
          }}
        />
        <span className="tutor-drop__icon" aria-hidden="true">
          <TbCloudUpload />
        </span>
        <p className="tutor-drop__title">
          {slotsLeft > 0 ? "PDF yoki PowerPoint faylni shu yerga tashlang" : "Fayllar soni chegarasiga yetdi"}
        </p>
        <p className="tutor-drop__hint">PDF — 25 MB, PPTX — 50 MB, PPT — 30 MB gacha · bitta darsga {MAX_TUTOR_FILES} tagacha fayl</p>
        <button
          type="button"
          className="ui-btn ui-btn--outline tutor-drop__btn"
          onClick={() => inputRef.current?.click()}
          disabled={slotsLeft <= 0}
        >
          Fayl tanlash
        </button>
      </div>

      {items.length > 0 && (
        <ul className="tutor-files" aria-label="Yuklangan materiallar">
          {items.map((item) => (
            <FileRow key={item.key} item={item} onRemove={removeItem} onRetry={retryItem} />
          ))}
        </ul>
      )}

      <fieldset className="tutor-audience">
        <legend className="tutor-field__label">Kim uchun?</legend>
        <div className="tutor-audience__options" role="radiogroup" aria-label="Kim uchun">
          {AUDIENCE_OPTIONS.map((o) => {
            const Icon = o.value === "class" ? TbUsersGroup : TbUser;
            return (
              <button
                key={o.value}
                type="button"
                role="radio"
                aria-checked={audience === o.value}
                className={`tutor-audience__option ${audience === o.value ? "is-active" : ""}`}
                onClick={() => setAudience(o.value)}
              >
                <span className="tutor-audience__icon" aria-hidden="true">
                  <Icon />
                </span>
                <span className="tutor-audience__text">
                  <strong>{o.label}</strong>
                  <small>{o.hint}</small>
                </span>
              </button>
            );
          })}
        </div>
      </fieldset>

      <div className="tutor-fields">
        <label className="tutor-field tutor-field--wide">
          <span className="tutor-field__label">Dars nomi</span>
          <input
            className="tutor-input"
            type="text"
            value={title}
            maxLength={120}
            placeholder="Masalan: Fotosintez"
            onChange={(e) => {
              setTitle(e.target.value);
              setTitleTouched(true);
            }}
          />
        </label>

        <fieldset className="tutor-field">
          <legend className="tutor-field__label">Daraja</legend>
          <div className="tutor-segment" role="radiogroup" aria-label="Daraja">
            {LEVEL_OPTIONS.map((o) => (
              <button
                key={o.value}
                type="button"
                role="radio"
                aria-checked={level === o.value}
                className={`tutor-segment__item ${level === o.value ? "is-active" : ""}`}
                onClick={() => setLevel(o.value)}
                title={o.hint}
              >
                {o.label}
              </button>
            ))}
          </div>
        </fieldset>

        <label className="tutor-field">
          <span className="tutor-field__label">Dars tili</span>
          <select className="tutor-input" value={language} onChange={(e) => setLanguage(e.target.value)}>
            {LANGUAGE_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {formError && (
        <p className="tutor-form-error" role="alert">
          <TbAlertTriangle aria-hidden="true" /> {formError}
        </p>
      )}

      <div className="tutor-create__footer">
        <p className="tutor-create__note">
          Materiallar faqat sizga ko‘rinadi. AI ularni o‘qib, dars rejasi, misollar va imtihon savollarini tayyorlaydi — odatda 1–2 daqiqa.
        </p>
        <button type="submit" className="ui-btn ui-btn--primary tutor-create__submit" disabled={submitting || busy}>
          {submitting ? <span className="tutor-spinner" aria-hidden="true" /> : <TbSparkles aria-hidden="true" />}
          {retrying ? "Qayta tahlil qilish" : "Darsni tayyorlash"}
        </button>
      </div>
    </form>
  );
}
