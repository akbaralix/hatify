import { useEffect, useImperativeHandle, useRef, useState } from "react";
import { avatarImageSrc } from "../../quiz/hatifyAvatar.js";

/** 3D ochilmasa (WebGL yo'q) o'yin baribir davom etadi: oddiy avatarlar ro'yxati. */
function FlatStage({ state }) {
  const holders = new Set(state?.bombs?.map((b) => b.holderId));
  return (
    <ul className="bomb-flat">
      {state?.players?.map((p) => (
        <li key={p.id} className={holders.has(p.id) ? "is-holder" : ""}>
          <img src={avatarImageSrc(p.avatar, { portrait: true })} alt="" />
          <span>{p.name}</span>
          {holders.has(p.id) && <b aria-label="Bomba shu o'yinchida">💣</b>}
        </li>
      ))}
    </ul>
  );
}

const NO_INSETS = { top: 0, right: 0, bottom: 0, left: 0 };

/**
 * 3D sahna konteyneri. Three.js alohida bo'lak bo'lib yuklanadi: ekran elementlari uni kutmaydi.
 * `ref.play(events, state)` — hodisalar animatsiyasi, so'ng yangi holat.
 * `insets` — interfeys yopib turgan chetlar (px); obyekt har renderda yangilanmasin.
 */
export default function BombStage({ ref, state, meId = null, insets = NO_INSETS, onPick }) {
  const canvasRef = useRef(null);
  const labelsRef = useRef(null);
  const sceneRef = useRef(null);
  const latest = useRef({ state, meId, insets, onPick });
  const [failed, setFailed] = useState(false);

  useImperativeHandle(ref, () => ({
    play: (events) => sceneRef.current?.playEvents(events),
  }));

  useEffect(() => {
    let cancelled = false;
    import("./scene/BombScene.js")
      .then(({ BombScene }) => {
        if (cancelled) return;
        const scene = new BombScene(canvasRef.current, labelsRef.current, {
          meId: latest.current.meId,
          onPick: (id) => latest.current.onPick?.(id),
          reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
        });
        sceneRef.current = scene;
        scene.setInsets(latest.current.insets);
        if (latest.current.state) scene.setState(latest.current.state);
      })
      .catch((err) => {
        console.error("3D sahna ochilmadi:", err);
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
      sceneRef.current?.dispose();
      sceneRef.current = null;
    };
  }, []);

  useEffect(() => {
    latest.current = { state, meId, insets, onPick };
    sceneRef.current?.setInsets(insets);
    sceneRef.current?.setMe(meId);
    if (state) sceneRef.current?.setState(state);
  }, [state, meId, insets, onPick]);

  return (
    <div className="bomb-stage">
      {failed ? (
        <FlatStage state={state} />
      ) : (
        <>
          <canvas ref={canvasRef} className="bomb-canvas" aria-hidden="true" />
          <div ref={labelsRef} className="bomb-labels" aria-hidden="true" />
        </>
      )}
    </div>
  );
}
