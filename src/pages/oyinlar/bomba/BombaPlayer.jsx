import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { TbBomb, TbCheck, TbDoorExit, TbEye, TbHanger, TbX } from "react-icons/tb";
import { joinByPin } from "../../../api/quizApi.js";
import AvatarStudio from "../../quiz/AvatarStudio.jsx";
import { avatarImageSrc, randomHeroAvatar } from "../../quiz/hatifyAvatar.js";
import { getOptionPalette } from "../../quiz/liveGameShared.js";
import BombStage from "./BombStage.jsx";
import { AliveCounter, BombFeed, ConnectionNote, CountdownOverlay } from "./bombUi.jsx";
import { readBombPlayer, writeBombPlayer } from "./bombPlayerStore.js";
import { bombSounds } from "./bombSounds.js";
import { useBombRoom, useCountdown, useTicking } from "./useBombRoom.js";
import "./bomba.css";

const MAX_NAME = 20;
const INSETS = { top: 60, right: 0, bottom: 22, left: 0 };
const INSETS_NOTE = { ...INSETS, top: 100 };
const FEEDBACK_MS = 2500;
const vibrate = (pattern) => navigator.vibrate?.(pattern);

function JoinForm({ title, name, avatar, error, busy, onName, onAvatar, onSubmit }) {
  const [studioOpen, setStudioOpen] = useState(false);
  return (
    <main className="bomb-screen bomb-screen--message">
      <form
        className="bomb-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) onSubmit();
        }}
      >
        <p className="bomb-form__game">
          <TbBomb aria-hidden="true" /> Bomba o'yini
        </p>
        {title && <h1>{title}</h1>}
        <button type="button" className="bomb-form__avatar no-glass" onClick={() => setStudioOpen(true)}>
          <img src={avatarImageSrc(avatar)} alt="Tanlangan avatar" />
          <span>
            <TbHanger aria-hidden="true" /> Avatarni o'zgartirish
          </span>
        </button>
        <label className="bomb-form__name">
          <span>Ismingiz</span>
          <input value={name} maxLength={MAX_NAME} autoComplete="given-name" placeholder="Masalan: Malika" onChange={(e) => onName(e.target.value)} />
        </label>
        {error && (
          <p className="bomb-form__error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="bomb-btn bomb-btn--primary" disabled={!name.trim() || busy}>
          {busy ? "Kirilmoqda…" : "O'yinga kirish"}
        </button>
      </form>
      {studioOpen && (
        <AvatarStudio
          value={avatar}
          onClose={() => setStudioOpen(false)}
          onSave={(next) => {
            onAvatar(next);
            setStudioOpen(false);
          }}
        />
      )}
    </main>
  );
}

function QuestionPanel({ question, stage, feedback, sending, onAnswer }) {
  const palette = getOptionPalette(question.type === "true_false");
  const long = question.options.some((o) => o.length > 28);
  return (
    <section className={`bomb-question is-stage-${stage}`} aria-label="Savol">
      <h2>{question.text}</h2>
      <div className={`bomb-options ${long ? "is-long" : ""}`}>
        {question.options.map((option, i) => {
          const mark = !feedback ? "" : i === feedback.correctChoice ? "is-correct" : i === feedback.choice ? "is-wrong" : "is-dim";
          return (
            <button
              key={i}
              type="button"
              className={mark}
              style={{ "--option": palette[i].bg }}
              disabled={sending || Boolean(feedback)}
              onClick={() => onAnswer(i)}
            >
              <span className="bomb-options__shape" aria-hidden="true">
                {mark === "is-correct" ? <TbCheck /> : mark === "is-wrong" ? <TbX /> : palette[i].shape}
              </span>
              <span>{option}</span>
            </button>
          );
        })}
      </div>
      <p className="bomb-question__hint" role="status">
        {feedback ? "Xato! Hozir yangi savol chiqadi" : "To'g'ri javob bering — bomba boshqaga uchadi"}
      </p>
    </section>
  );
}

function Game({ pin, name, avatar, setAvatar, onFatal, onExit }) {
  const [me, setMe] = useState(null);
  const [question, setQuestion] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const [sending, setSending] = useState(false);
  const [studioOpen, setStudioOpen] = useState(false);
  const next = useRef(null); // javob natijasi ko'rsatilayotganda kelgan keyingi savol
  const waiting = useRef(false); // javob yuborilgan yoki natijasi ko'rsatilmoqda
  const feedbackTimer = useRef(null);

  const clearQuestion = useCallback(() => {
    clearTimeout(feedbackTimer.current);
    waiting.current = false;
    next.current = null;
    setQuestion(null);
    setFeedback(null);
    setSending(false);
  }, []);
  useEffect(() => () => clearTimeout(feedbackTimer.current), []);

  const enter = useCallback(
    async (request) => {
      const saved = readBombPlayer();
      const mine = saved.pin === pin ? saved : {};
      const res = await request("bomb:join", { pin, name, avatar, playerId: mine.playerId, token: mine.token });
      if (res.ok) {
        writeBombPlayer({ pin, playerId: res.playerId, token: res.token, name: res.me.name, avatar: res.me.avatar });
        clearQuestion();
        setMe(res.me);
        setQuestion(res.question || null);
      }
      return res;
    },
    [pin, name, avatar, clearQuestion],
  );

  const { state, connected, error, request, stageRef } = useBombRoom({
    enter,
    quiet: true,
    onQuestion: (q) => {
      if (waiting.current) next.current = q;
      else {
        setQuestion(q);
        vibrate(120);
      }
    },
    onEvents: (events, nextState) => {
      if (!me) return;
      for (const e of events) {
        if (e.type === "explode" && e.playerId === me.id) {
          setMe((m) => ({ ...m, alive: false, place: e.place }));
          vibrate([200, 80, 400]);
        }
        if (e.type === "leave" && e.playerId === me.id) setMe((m) => ({ ...m, alive: false, place: e.place }));
        if (e.type === "reset") setMe((m) => ({ ...m, alive: true, late: false, place: 0 }));
        if (e.type === "end" && e.winnerId === me.id) setMe((m) => ({ ...m, place: 1 }));
      }
      if (!nextState.bombs?.some((b) => b.holderId === me.id) && !waiting.current) clearQuestion();
      if (nextState.status !== "playing") clearQuestion();
      if (events.some((e) => e.type === "explode" && e.playerId === me.id)) clearQuestion();
    },
  });

  useEffect(() => {
    if (error) onFatal(error);
  }, [error, onFatal]);

  const left = useCountdown(state);
  const myBomb = me && state?.bombs?.find((b) => b.holderId === me.id);
  useTicking(myBomb && state.status === "playing" ? myBomb.stage : null);

  const answer = async (choice) => {
    waiting.current = true;
    setSending(true);
    const res = await request("bomb:answer", { bombId: question.bombId, qid: question.qid, choice });
    if (!waiting.current) return; // shu orada portladi
    setSending(false);
    const advance = () => {
      waiting.current = false;
      setFeedback(null);
      setQuestion(next.current);
      next.current = null;
    };
    if (res.ok && !res.correct) {
      bombSounds.wrong();
      vibrate([60, 50, 60]);
      setFeedback({ choice, correctChoice: res.correctChoice });
      feedbackTimer.current = setTimeout(advance, FEEDBACK_MS);
    } else if (res.ok) {
      bombSounds.correct();
      advance();
    } else {
      // Javob yetib bormadi yoki bloklangan: savol joyida qoladi, qayta bosish mumkin
      waiting.current = false;
      if (next.current) advance();
    }
  };

  const saveAvatar = async (value) => {
    setStudioOpen(false);
    const res = await request("bomb:avatar", { avatar: value });
    if (!res.ok) return;
    setAvatar(value);
    setMe((m) => ({ ...m, avatar: value }));
    writeBombPlayer({ avatar: value });
  };

  const exit = async () => {
    await request("bomb:leave");
    writeBombPlayer({ pin: null, playerId: null, token: null });
    onExit();
  };

  const status = state?.status;
  const spectating = me && !me.alive && (status === "playing" || status === "countdown");
  const holding = Boolean(question && myBomb);
  return (
    <main className={`bomb-screen bomb-player is-${status || "loading"} ${holding ? "is-holding" : ""} ${myBomb?.stage === 2 ? "is-critical" : ""}`}>
      <header className="bomb-top">
        <button type="button" className="bomb-icon-btn" onClick={exit} aria-label="O'yindan chiqish">
          <TbDoorExit aria-hidden="true" />
        </button>
        <span className="bomb-top__title">{me?.name}</span>
        {status === "playing" && <AliveCounter state={state} />}
      </header>

      <div className="bomb-main">
        <BombStage ref={stageRef} state={state} meId={me?.id} insets={spectating ? INSETS_NOTE : INSETS} />
        <CountdownOverlay left={left} />
        {spectating && (
          <p className="bomb-spectator" role="status">
            <TbEye aria-hidden="true" />
            {me.late ? "O'yin boshlangan. Keyingisida qatnashasiz" : `Siz ${me.place}-o'rindasiz. Endi tomosha qilasiz`}
          </p>
        )}
      </div>

      <div className="bomb-dock">
        {status === "lobby" && (
          <>
            <h2>Siz o'yindasiz!</h2>
            <p>{state.players.length} o'yinchi kutmoqda. Boshlovchi o'yinni boshlaydi.</p>
            <button type="button" className="bomb-btn" onClick={() => setStudioOpen(true)}>
              <TbHanger aria-hidden="true" /> Avatarni o'zgartirish
            </button>
          </>
        )}
        {status === "countdown" && <h2>Tayyor turing!</h2>}
        {status === "playing" && holding && (
          <QuestionPanel question={question} stage={myBomb.stage} feedback={feedback} sending={sending} onAnswer={answer} />
        )}
        {status === "playing" && !holding && (
          <>
            {!spectating && <p>Bomba sizga uchib kelishi mumkin. Savollarga tayyor turing!</p>}
            <BombFeed state={state} limit={spectating ? 2 : 1} />
          </>
        )}
        {status === "ended" && (
          <>
            <h2>{state.winnerId === me?.id ? "Siz g'olib bo'ldingiz!" : `G'olib: ${state.results?.[0]?.name || "—"}`}</h2>
            <p>
              {me?.place > 1 && `Siz ${me.place}-o'rinni egalladingiz. `}
              Boshlovchi yangi o'yin boshlashi mumkin, kutib turing.
            </p>
          </>
        )}
      </div>
      <ConnectionNote show={state && !connected} />
      {studioOpen && <AvatarStudio value={me.avatar} onClose={() => setStudioOpen(false)} onSave={saveAvatar} />}
    </main>
  );
}

export default function BombaPlayer() {
  const { pin = "" } = useParams();
  const navigate = useNavigate();
  const [saved] = useState(readBombPlayer);
  const canResume = saved.pin === pin && Boolean(saved.token);
  const [name, setName] = useState(saved.name || "");
  const [avatar, setAvatar] = useState(() => saved.avatar || randomHeroAvatar());
  // Kirish paytidagi ism/avatar: keyingi o'zgarishlar ulanishni qayta boshlamaydi
  const [entry, setEntry] = useState(canResume ? { name: "", avatar: null } : null);
  const [room, setRoom] = useState({ loading: !canResume, title: "", error: "" });

  useEffect(() => {
    if (canResume) return undefined;
    let cancelled = false;
    joinByPin(pin)
      .then((res) => {
        if (cancelled) return;
        if (res.game !== "bomb") navigate(`/live/${pin}`, { replace: true });
        else setRoom({ loading: false, title: res.quizTitle, error: "" });
      })
      .catch((err) => !cancelled && setRoom({ loading: false, title: "", error: err.message || "O'yin topilmadi", missing: true }));
    return () => {
      cancelled = true;
    };
  }, [pin, canResume, navigate]);

  const onFatal = useCallback((err) => {
    writeBombPlayer({ pin: null, playerId: null, token: null });
    setEntry(null);
    const askName = err.code === "NAME_REQUIRED";
    setRoom((r) => ({ ...r, loading: false, error: askName ? "" : err.message, missing: ["NOT_FOUND", "CLOSED", "KICKED"].includes(err.code) }));
  }, []);

  if (entry) {
    return <Game pin={pin} name={entry.name} avatar={entry.avatar} setAvatar={setAvatar} onFatal={onFatal} onExit={() => navigate("/live")} />;
  }
  if (room.loading) return <main className="bomb-screen bomb-screen--message" aria-busy="true" />;
  if (room.missing) {
    return (
      <main className="bomb-screen bomb-screen--message">
        <h1>{room.error}</h1>
        <button type="button" className="bomb-btn bomb-btn--primary" onClick={() => navigate("/live")}>
          Boshqa kod kiritish
        </button>
      </main>
    );
  }
  return (
    <JoinForm
      title={room.title}
      name={name}
      avatar={avatar}
      error={room.error}
      onName={setName}
      onAvatar={setAvatar}
      onSubmit={() => setEntry({ name: name.trim(), avatar })}
    />
  );
}
