import { ensureDbConnected } from "../db/db.js";
import { sendDbOffline } from "./errorHandler.js";

/**
 * Bazaga tayanadigan yo'llar uchun. Baza uzilgan paytda so'rov 503 oladi: avval ma'lumot
 * server xotirasiga yozilib "saqlandi" deb javob berilardi va qayta ulanganda yo'qolardi.
 */
export async function requireDb(req, res, next) {
  if (await ensureDbConnected()) return next();
  return sendDbOffline(res);
}
