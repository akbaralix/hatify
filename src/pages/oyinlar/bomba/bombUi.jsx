import { useState } from "react";
import { TbBomb, TbCheck, TbUsers, TbX } from "react-icons/tb";
import { avatarImageSrc } from "../../quiz/hatifyAvatar.js";
import { getOptionPalette } from "../../quiz/liveGameShared.js";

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

/** Savol muddati chizig'i. Qolgan vaqt server soatidan hisoblanadi (qurilma soati farqi muhim emas). */
export function TrialTimer({ trial, now }) {
  const [delay] = useState(() => trial.endsAt - now - trial.limitMs);
  return (
    <span className="bomb-timer" aria-hidden="true">
      <span style={{ animationDuration: `${trial.limitMs}ms`, animationDelay: `${delay}ms` }} />
    </span>
  );
}

function OptionList({ trial }) {
  const palette = getOptionPalette(trial.type === "true_false");
  return (
    <ol className="bomb-feed__options">
      {trial.options.map((option, i) => (
        <li key={i} style={{ "--option": palette[i].bg }}>
          <span aria-hidden="true">{palette[i].shape}</span> {option}
        </li>
      ))}
    </ol>
  );
}

function VerdictCard({ verdict }) {
  const saved = verdict.type === "saved";
  return (
    <li className={`bomb-feed__item ${saved ? "is-saved" : "is-out"}`}>
      <span className="bomb-feed__icon" aria-hidden="true">
        {saved ? <TbCheck /> : <TbX />}
      </span>
      <div>
        <strong>{saved ? `${verdict.name} topdi va o'yinda qoldi` : `${verdict.name} o'yindan chiqdi`}</strong>
        <p>To'g'ri javob: {verdict.answer}</p>
      </div>
    </li>
  );
}

/**
 * Hozir nima bo'lyapti: savolga javob berayotganlar, oxirgi natija, aks holda bomba kimdaligi.
 * Variantlar hammaga ko'rinadi, lekin faqat bombasi portlagan o'yinchi javob bera oladi.
 */
export function BombFeed({ state, verdict, meId = null, limit = 3 }) {
  const names = new Map(state.players.map((p) => [p.id, p]));
  const trials = state.trials.filter((t) => names.has(t.playerId)).slice(0, limit);
  const showVerdict = verdict && trials.length < limit;
  if (!trials.length && !showVerdict) {
    const holders = state.bombs.map((b) => (b.holderId === meId ? "sizda" : names.get(b.holderId)?.name)).filter(Boolean);
    if (!holders.length) return null;
    return (
      <p className="bomb-holders">
        <TbBomb aria-hidden="true" /> <span>
          Bomba: {holders.join(", ")}
          <small>Telefonida do'stini tanlab, bombani unga otadi</small>
        </span>
      </p>
    );
  }
  return (
    <ul className="bomb-feed" data-count={trials.length + Number(Boolean(showVerdict))}>
      {trials.map((t) => {
        const player = names.get(t.playerId);
        return (
          <li key={t.id} className="bomb-feed__item">
            <img src={avatarImageSrc(player.avatar, { portrait: true })} alt="" />
            <div>
              <strong>{player.name}da portladi! Savol:</strong>
              <p>{t.text}</p>
              <OptionList trial={t} />
              <TrialTimer trial={t} now={state.now} />
            </div>
          </li>
        );
      })}
      {showVerdict && <VerdictCard verdict={verdict} />}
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
