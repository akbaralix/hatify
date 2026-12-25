import { useEffect, useRef } from "react";
import { FcGoogle } from "react-icons/fc";
import { toast } from "../../components/Toast/toast.js";
import { getGoogleAuthConfig } from "../../api/authApi.js";
import { createGoogleTokenClient, loadGoogleOAuth } from "../../auth/googleIdentity.js";

/**
 * "Google orqali kirish" tugmasi (saytning o'z dizayni). Bosilganda Google oynasi ochiladi,
 * ruxsat berilgach onAccessToken(token) chaqiriladi — token serverda tekshiriladi.
 * Google sozlamasi va skripti sahifa ochilishi bilan oldindan tayyorlanadi: brauzer
 * oynani faqat bosish paytida darhol ochilsa bloklamaydi.
 */
function GoogleSignInButton({ onAccessToken, disabled, loading = false }) {
  const clientRef = useRef(null);
  const setupRef = useRef(null); // tayyorlash jarayoni (Promise)

  const onAccessTokenRef = useRef(onAccessToken);
  useEffect(() => {
    onAccessTokenRef.current = onAccessToken;
  }, [onAccessToken]);

  useEffect(() => {
    let cancelled = false;
    const setup = (async () => {
      const config = await getGoogleAuthConfig();
      if (!config?.clientId) throw new Error("not-configured");
      const oauth2 = await loadGoogleOAuth();
      if (cancelled) return null;
      clientRef.current = createGoogleTokenClient(oauth2, config.clientId, {
        onToken: (token) => onAccessTokenRef.current?.(token),
        onError: (type) => {
          if (type === "popup_failed_to_open") {
            toast.error("Google oynasi ochilmadi. Brauzerda qalqib chiquvchi oynalarga ruxsat bering.");
          }
          // popup_closed / access_denied — foydalanuvchi o'zi bekor qildi, xabar shart emas
        },
      });
      return clientRef.current;
    })();
    setup.catch(() => {});
    setupRef.current = setup;
    return () => {
      cancelled = true;
    };
  }, []);

  const handleClick = async () => {
    if (disabled) return;
    if (clientRef.current) {
      clientRef.current.requestAccessToken();
      return;
    }
    // Hali tayyor emas (sekin internet) — tugashini kutib ochamiz
    try {
      const client = await setupRef.current;
      if (client) client.requestAccessToken();
    } catch (err) {
      toast.error(
        err?.message === "not-configured"
          ? "Google orqali kirish hozircha sozlanmagan."
          : "Google bilan bog'lanib bo'lmadi. Internetni tekshirib, qaytadan urinib ko'ring.",
      );
    }
  };

  return (
    <button type="button" className="btn-google" onClick={handleClick} disabled={disabled}>
      {loading ? <span className="ui-spinner" aria-hidden="true" /> : <FcGoogle />}
      {loading ? "Yuklanmoqda..." : "Google orqali kirish"}
    </button>
  );
}

export default GoogleSignInButton;
