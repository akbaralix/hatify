import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { TbArrowRight } from "react-icons/tb";
import { joinByPin } from "../../api/quizApi.js";

const PIN_NOT_FOUND = "Bunday kodli faol o'yin topilmadi";

/**
 * O'quvchilar uchun tezkor qo'shilish: PIN shu yerning o'zida server orqali
 * tekshiriladi. To'g'ri bo'lsa jonli o'yin sahifasiga (ism kiritish bosqichiga)
 * o'tiladi, noto'g'ri bo'lsa xato forma ostida ko'rsatiladi.
 */
export default function JoinForm({ variant = "main" }) {
  const navigate = useNavigate();
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [isChecking, setIsChecking] = useState(false);

  const inputId = `landing-pin-${variant}`;
  const errorId = `${inputId}-error`;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isChecking) return;

    const clean = pin.trim();
    if (!clean) {
      setError("O'yin kodini kiriting");
      return;
    }

    setError("");
    setIsChecking(true);
    try {
      const res = await joinByPin(clean);
      if (!res?.sessionId) {
        setError(PIN_NOT_FOUND);
        setIsChecking(false);
        return;
      }
      navigate(`/live/${encodeURIComponent(clean)}`);
    } catch (err) {
      setError(err?.message || PIN_NOT_FOUND);
      setIsChecking(false);
    }
  };

  return (
    <div className={`landing-join-wrap landing-join-wrap--${variant}`}>
      <form
        className={`landing-join ${variant === "cta" ? "cta" : ""} ${error ? "has-error" : ""}`.trim()}
        onSubmit={handleSubmit}
        noValidate
      >
        <label htmlFor={inputId} className="sr-only">
          O'yin kodi (PIN)
        </label>
        <input
          id={inputId}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          placeholder="O'yin kodi (PIN)"
          value={pin}
          maxLength={10}
          disabled={isChecking}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? errorId : undefined}
          onChange={(e) => {
            setPin(e.target.value.replace(/\D/g, ""));
            if (error) setError("");
          }}
        />
        <button type="submit" disabled={isChecking} aria-busy={isChecking}>
          {isChecking ? (
            <>
              <span className="landing-join-spinner" aria-hidden="true" />
              Tekshirilmoqda
            </>
          ) : (
            <>
              Qo'shilish
              <TbArrowRight aria-hidden="true" />
            </>
          )}
        </button>
      </form>
      <p id={errorId} className="landing-join-error" role="alert">
        {error}
      </p>
    </div>
  );
}
