import { OAuth2Client } from "google-auth-library";

const MAX_CREDENTIAL_LENGTH = 4096;
const NAME_MAX_LENGTH = 50;

let client = null;
function getClient() {
  // Google'ning ochiq kalitlari kutubxona ichida keshlanadi — bitta mijoz yetarli
  if (!client) client = new OAuth2Client();
  return client;
}

const cleanName = (value) =>
  typeof value === "string" ? value.trim().slice(0, NAME_MAX_LENGTH) : "";

/**
 * Google Identity Services bergan ID tokenini (credential) tekshiradi: imzo Google'ning
 * kalitlari bilan, emitent accounts.google.com, muddati o'tmagan va aynan bizning
 * Client ID uchun berilgan (audience). Mijozdan kelgan boshqa hech narsaga ishonilmaydi.
 * Yaroqsiz bo'lsa null qaytaradi.
 */
export async function verifyGoogleCredential(credential, clientId) {
  if (!clientId) return null;
  if (typeof credential !== "string" || !credential || credential.length > MAX_CREDENTIAL_LENGTH) {
    return null;
  }

  let payload;
  try {
    const ticket = await getClient().verifyIdToken({ idToken: credential, audience: clientId });
    payload = ticket.getPayload();
  } catch {
    return null;
  }
  if (!payload?.sub) return null;

  const fullName = cleanName(payload.name);
  const [nameFirst = "", ...nameRest] = fullName.split(/\s+/);
  return {
    googleId: String(payload.sub),
    // Faqat Google tasdiqlagan pochta saqlanadi
    email:
      payload.email_verified === true && typeof payload.email === "string"
        ? payload.email.trim().toLowerCase().slice(0, 254)
        : "",
    firstName: cleanName(payload.given_name) || nameFirst,
    lastName: cleanName(payload.family_name) || nameRest.join(" "),
  };
}
