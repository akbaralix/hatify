import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import QRCode from "qrcode";
import { TbArrowLeft, TbCopy, TbMaximize, TbPlayerPlayFilled, TbRefresh, TbVolume, TbVolumeOff, TbX } from "react-icons/tb";
import { toast } from "../../../components/Toast/toast.js";
import { avatarImageSrc } from "../../quiz/hatifyAvatar.js";
import { sfx } from "../../../utils/soundEffects.js";
import BombStage from "./BombStage.jsx";
import { AliveCounter, BombFeed, ConnectionNote, CountdownOverlay } from "./bombUi.jsx";
import { bombSounds } from "./bombSounds.js";
import { useBombRoom, useCountdown, useTicking, useVerdict } from "./useBombRoom.js";
import "./bomba.css";

const MIN_PLAYERS = 2;
/** Sahna ustidagi panellar joyi: 3D maydon ular orasida markazlashadi. */
const INSETS = {
  wide: {
    lobby: { top: 64, right: 0, bottom: 0, left: 0 },
    playing: { top: 64, right: 0, bottom: 130, left: 0 },
    trial: { top: 60, right: 0, bottom: 250, left: 0 },
    ended: { top: 40, right: 420, bottom: 20, left: 0 },
  },
  narrow: {
    lobby: { top: 60, right: 0, bottom: 0, left: 0 },
    playing: { top: 60, right: 0, bottom: 120, left: 0 },
    trial: { top: 60, right: 0, bottom: 300, left: 0 },
    ended: { top: 60, right: 0, bottom: 380, left: 0 },
  },
};

function sceneMode(state) {
  if (state?.status === "countdown") return "playing";
  return state?.status === "playing" && state.trials.length ? "trial" : state?.status;
}

function JoinPanel({ state, onStart, onKick, starting }) {
  const [qr, setQr] = useState("");
  const url = `${window.location.origin}/bomba/${state.pin}`;
  useEffect(() => {
    QRCode.toDataURL(url, { width: 640, margin: 1 }).then(setQr).catch(console.error);
  }, [url]);

  const copy = () =>
    navigator.clipboard.writeText(url).then(
      () => toast.success("Havola nusxalandi"),
      () => toast.error("Havolani nusxalab bo'lmadi"),
    );

  const count = state.players.length;
  return (
    <aside className="bomb-join">
      <div className="bomb-join__code">
        {qr && <img src={qr} alt="O'yinga kirish uchun QR kod" />}
        <div>
          <p>O'yin kodi</p>
          <strong className="bomb-pin">
            {state.pin.slice(0, 3)} {state.pin.slice(3)}
          </strong>
          <button type="button" className="bomb-link no-glass" onClick={copy}>
            <TbCopy aria-hidden="true" /> {window.location.host}/live
          </button>
        </div>
      </div>

      <div className="bomb-join__players">
        <h2>
          O'yinchilar <span>{count}</span>
        </h2>
        {count === 0 ? (
          <p className="bomb-join__empty">Telefon kamerasi bilan QR kodni skanerlang yoki kodni kiriting.</p>
        ) : (
          <ul>
            {state.players.map((p) => (
              <li key={p.id}>
                <img src={avatarImageSrc(p.avatar, { portrait: true })} alt="" />
                <span>{p.name}</span>
                <button type="button" className="no-glass" onClick={() => onKick(p)} aria-label={`${p.name}ni chiqarish`} title="Chiqarish">
                  <TbX aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <button type="button" className="bomb-btn bomb-btn--primary" onClick={onStart} disabled={count < MIN_PLAYERS || starting}>
        <TbPlayerPlayFilled aria-hidden="true" />
        {count < MIN_PLAYERS ? `Kamida ${MIN_PLAYERS} o'yinchi kerak` : "O'yinni boshlash"}
      </button>
    </aside>
  );
}

function Results({ state, onAgain, onClose, busy }) {
  const [winner, ...rest] = state.results || [];
  return (
    <section className="bomb-results" aria-label="Natijalar">
      <p>G'olib</p>
      <h1>{winner?.name || "Hech kim qolmadi"}</h1>
      <ol>
        {rest.slice(0, 4).map((r) => (
          <li key={r.id}>
            <b>{r.place}</b>
            <img src={avatarImageSrc(r.avatar, { portrait: true })} alt="" />
            <span>{r.name}</span>
            <small>{r.correct} to'g'ri</small>
          </li>
        ))}
      </ol>
      <div className="bomb-results__actions">
        <button type="button" className="bomb-btn bomb-btn--primary" onClick={onAgain} disabled={busy}>
          <TbRefresh aria-hidden="true" /> Yana o'ynash
        </button>
        <button type="button" className="bomb-btn" onClick={onClose}>
          Tugatish
        </button>
      </div>
    </section>
  );
}

export default function BombaHost() {
  const { roomId } = useParams();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [muted, setMuted] = useState(sfx.isMuted);
  const [confirmClose, setConfirmClose] = useState(false);
  const [narrow] = useState(() => window.matchMedia("(max-width: 820px)"));
  const rootRef = useRef(null);
  const enter = useCallback((request) => request("bomb:host", { roomId }), [roomId]);
  const [verdict, showVerdict] = useVerdict();
  const { state, connected, error, request, stageRef } = useBombRoom({ enter, onEvents: showVerdict });
  const left = useCountdown(state);
  const playing = state?.status === "playing";
  useTicking(playing && state.bombs.length ? Math.max(...state.bombs.map((b) => b.stage)) : null);

  const joined = state?.status === "lobby" ? state.players.length : 0;
  const prevJoined = useRef(0);
  useEffect(() => {
    if (joined > prevJoined.current) bombSounds.join();
    prevJoined.current = joined;
  }, [joined]);

  const run = async (event, payload) => {
    setBusy(true);
    const res = await request(event, payload);
    setBusy(false);
    if (!res.ok) toast.error(res.message || "Amal bajarilmadi");
    return res.ok;
  };
  const close = async () => {
    await request("bomb:close");
    navigate("/oyinlar/bomba");
  };

  if (error) {
    return (
      <main className="bomb-screen bomb-screen--message">
        <h1>{error.message}</h1>
        <button type="button" className="bomb-btn bomb-btn--primary" onClick={() => navigate("/oyinlar/bomba")}>
          Yangi xona ochish
        </button>
      </main>
    );
  }

  return (
    <main ref={rootRef} className={`bomb-screen bomb-host is-${state?.status || "loading"}`}>
      <header className="bomb-top">
        <button
          type="button"
          className="bomb-icon-btn"
          onClick={() => (state?.players.length ? setConfirmClose(true) : close())}
          aria-label="O'yinni yopish"
        >
          <TbArrowLeft aria-hidden="true" />
        </button>
        <span className="bomb-top__title">{state?.quizTitle}</span>
        {playing && <AliveCounter state={state} />}
        {state && state.status !== "lobby" && <span className="bomb-pill bomb-pill__muted bomb-only-wide">Kod {state.pin}</span>}
        <button type="button" className="bomb-icon-btn" onClick={() => setMuted(sfx.toggleMute())} aria-label={muted ? "Ovozni yoqish" : "Ovozni o'chirish"}>
          {muted ? <TbVolumeOff aria-hidden="true" /> : <TbVolume aria-hidden="true" />}
        </button>
        <button
          type="button"
          className="bomb-icon-btn bomb-only-wide"
          onClick={() => (document.fullscreenElement ? document.exitFullscreen() : rootRef.current.requestFullscreen?.())}
          aria-label="To'liq ekran"
        >
          <TbMaximize aria-hidden="true" />
        </button>
      </header>

      <div className="bomb-body">
        {state?.status === "lobby" && (
          <JoinPanel state={state} starting={busy} onStart={() => run("bomb:start")} onKick={(p) => run("bomb:kick", { playerId: p.id })} />
        )}
        <div className="bomb-main">
          <BombStage ref={stageRef} state={state} insets={INSETS[narrow.matches ? "narrow" : "wide"][sceneMode(state)] || INSETS.wide.lobby} />
          <CountdownOverlay left={left} />
          {playing && <BombFeed state={state} verdict={verdict} />}
          {state?.status === "ended" && <Results state={state} busy={busy} onAgain={() => run("bomb:again")} onClose={close} />}
        </div>
      </div>
      <ConnectionNote show={state && !connected} />

      {confirmClose && (
        <div className="bomb-dialog" role="dialog" aria-modal="true" aria-label="O'yinni yopish">
          <div>
            <h2>O'yinni yopasizmi?</h2>
            <p>Barcha o'yinchilar xonadan chiqadi.</p>
            <div className="bomb-results__actions">
              <button type="button" className="bomb-btn" onClick={() => setConfirmClose(false)}>
                Davom etish
              </button>
              <button type="button" className="bomb-btn bomb-btn--danger" onClick={close}>
                Yopish
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
