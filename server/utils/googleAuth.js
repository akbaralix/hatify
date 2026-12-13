import { OAuth2Client } from "google-auth-library";

const MAX_TOKEN_LENGTH = 4096;
const NAME_MAX_LENGTH = 50;
const USERINFO_URL = "https://openidconnect.googleapis.com/v1/userinfo";
const USERINFO_TIMEOUT_MS = 8000;

let client = null;
function getClient() {
  if (!client) client = new OAuth2Client();
  return client;
}

const cleanName = (value) =>
  typeof value === "string" ? value.trim().slice(0, NAME_MAX_LENGTH) : "";

/**
 * Google OAuth popup bergan access tokenni tekshiradi.
 * 1) Google'ning tokeninfo xizmati: token haqiqiy, muddati o'tmagan va aynan bizning
 *    Client ID uchun berilgan (boshqa saytning tokeni bilan kirib bo'lmaydi).
 * 2) userinfo: ism-familiya va pochta (sub tokeninfo bilan bir xil bo'lishi shart).
 * Mijozdan kelgan boshqa hech narsaga ishonilmaydi. Yaroqsiz bo'lsa null qaytaradi.
 */
export async function verifyGoogleAccessToken(accessToken, clientId) {
  if (!clientId) return null;
  if (
    typeof accessToken !== "string" ||
    !accessToken ||
    accessToken.length > MAX_TOKEN_LENGTH
  ) {
    return null;
  }

  let info;
  try {
    info = await getClient().getTokenInfo(accessToken);
  } catch {
    return null;
  }
  if (!info?.sub || (info.aud !== clientId && info.azp !== clientId)) return null;

  let profile = {};
  try {
    const res = await fetch(USERINFO_URL, {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(USERINFO_TIMEOUT_MS),
    });
    if (res.ok) profile = await res.json();
  } catch {
    // Ism olinmasa ham kirish mumkin — foydalanuvchi bosqichlarda o'zi yozadi
  }
  if (profile?.sub && String(profile.sub) !== String(info.sub)) return null;

  const emailVerified =
    info.email_verified === true || info.email_verified === "true";
  const fullName = cleanName(profile?.name);
  const [nameFirst = "", ...nameRest] = fullName.split(/\s+/);

  return {
    googleId: String(info.sub),
    // Faqat Google tasdiqlagan pochta saqlanadi
    email:
      emailVerified && typeof info.email === "string"
        ? info.email.trim().toLowerCase().slice(0, 254)
        : "",
    firstName: cleanName(profile?.given_name) || nameFirst,
    lastName: cleanName(profile?.family_name) || nameRest.join(" "),
  };
}
