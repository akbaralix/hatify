import { TbBomb, TbUsers } from "react-icons/tb";
import { avatarImageSrc } from "../../quiz/hatifyAvatar.js";

export function CountdownOverlay({ left }) {
  if (!left) return null;
  return (
    <div className="bomb-countdown" role="status">
      <span key={left}>{left}</span>
    </div>
  );
}

export function AliveCounter({ state }) {
  return (
    <span className="bomb-pill">
      <TbUsers aria-hidden="true" />
      <b>{state.players.length}</b>
      <span className="bomb-pill__muted">/ {state.total} qoldi</span>
    </span>
  );
}

/** Hozir bomba kimda va unga qanday savol tushgan. Variantlar ko'rsatilmaydi — aytib yuborilmasin. */
export function BombFeed({ state, limit = 6 }) {
  const names = new Map(state.players.map((p) => [p.id, p]));
  const bombs = [...state.bombs].sort((a, b) => b.stage - a.stage).slice(0, limit);
  return (
    <ul className="bomb-feed" data-count={bombs.length}>
      {bombs.map((b) => {
        const holder = names.get(b.holderId);
        if (!holder) return null;
        return (
          <li key={b.id} className={`bomb-feed__item is-stage-${b.stage}`}>
            <img src={avatarImageSrc(holder.avatar, { portrait: true })} alt="" />
            <div>
              <strong>
                <TbBomb aria-hidden="true" /> {holder.name}
              </strong>
              <p>{b.text}</p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function ConnectionNote({ show }) {
  if (!show) return null;
  return (
    <p className="bomb-offline" role="status">
      Aloqa uzildi, qayta ulanmoqda…
    </p>
  );
}
