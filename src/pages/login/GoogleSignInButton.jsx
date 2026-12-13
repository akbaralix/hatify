import { useEffect, useRef, useState } from "react";
import { FcGoogle } from "react-icons/fc";
import { toast } from "../../components/Toast/toast.js";
import { getGoogleAuthConfig } from "../../api/authApi.js";
import {
  clearGoogleCredentialListener,
  initGoogleIdentity,
  loadGoogleIdentity,
} from "../../auth/googleIdentity.js";
import { isTelegramEnvironment } from "../../telegram/telegramWebApp.js";

// Google tugmasi kengligi 200–400px oralig'ida bo'lishi mumkin
const MIN_BUTTON_WIDTH = 200;
const MAX_BUTTON_WIDTH = 400;

/**
 * Google'ning rasmiy "Google orqali kirish" tugmasi. Bosilganda Google oynasi ochiladi,
 * tasdiqlangach onCredential(ID token) chaqiriladi — token serverda tekshiriladi.
 * Server Client ID bermasa yoki skript yuklanmasa, oddiy (o'chiq) tugma ko'rinadi.
 */
function GoogleSignInButton({ onCredential, isDark, disabled }) {
  const containerRef = useRef(null);
  const [status, setStatus] = useState("loading"); // loading | ready | unavailable
  const [gis, setGis] = useState(null);

  const onCredentialRef = useRef(onCredential);
  useEffect(() => {
    onCredentialRef.current = onCredential;
  }, [onCredential]);

  // Telegram ichida Google o'z oynasini ochishga ruxsat bermaydi — u yerda tugma ko'rsatilmaydi
  const [inTelegram] = useState(() => isTelegramEnvironment());

  useEffect(() => {
    if (inTelegram) return undefined;
    let cancelled = false;
    const listener = (credential) => onCredentialRef.current?.(credential);

    (async () => {
      try {
        const config = await getGoogleAuthConfig();
        if (!config?.clientId) throw new Error("not-configured");
        const api = await loadGoogleIdentity();
        if (cancelled) return;
        initGoogleIdentity(api, config.clientId, listener);
        setGis(api);
        setStatus("ready");
      } catch {
        if (!cancelled) setStatus("unavailable");
      }
    })();

    return () => {
      cancelled = true;
      clearGoogleCredentialListener(listener);
    };
  }, [inTelegram]);

  // Tugmani chizish (mavzu o'zgarsa qayta chiziladi)
  useEffect(() => {
    const el = containerRef.current;
    if (status !== "ready" || !gis || !el) return;
    const width = Math.round(
      Math.min(MAX_BUTTON_WIDTH, Math.max(MIN_BUTTON_WIDTH, el.clientWidth || MAX_BUTTON_WIDTH)),
    );
    el.innerHTML = "";
    gis.renderButton(el, {
      type: "standard",
      theme: isDark ? "filled_black" : "outline",
      size: "large",
      shape: "pill",
      text: "signin_with",
      logo_alignment: "center",
      width,
      locale: "uz",
    });
  }, [status, gis, isDark]);

  if (inTelegram) return null;

  if (status === "unavailable") {
    return (
      <button
        type="button"
        className="btn-google"
        onClick={() => toast.info("Google orqali kirish tez kunda ishga tushiriladi.")}
      >
        <FcGoogle />
        Google orqali kirish
      </button>
    );
  }

  return (
    <div
      className={`google-signin-slot${disabled ? " is-disabled" : ""}`}
      aria-busy={status === "loading"}
    >
      <div ref={containerRef} className="google-signin-button" />
    </div>
  );
}

export default GoogleSignInButton;
