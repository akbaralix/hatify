import Notification from "../db/Notification/Notification.js";
import { isValidObjectId } from "../utils/validators.js";

export const NOTIFICATION_TITLE_MAX = 80;
export const NOTIFICATION_TEXT_MAX = 600;
const PUBLIC_NOTIFICATIONS_LIMIT = 20;

/**
 * Admin yozgan xabarni sarlavha va matnga ajratadi:
 * birinchi qator — sarlavha, qolgan qatorlar — matn.
 * Bitta qator bo'lsa, u sarlavha bo'ladi (uzun bo'lsa matnga ko'chiriladi).
 */
export function parseNotificationInput(rawText) {
  const clean = String(rawText || "").replace(/\r\n/g, "\n").trim();
  if (!clean) return null;

  const [firstLine, ...rest] = clean.split("\n");
  let title = firstLine.trim();
  let text = rest.join("\n").trim();

  if (title.length > NOTIFICATION_TITLE_MAX) {
    text = text ? `${title}\n${text}` : title;
    title = "Hatify yangiliklari";
  }

  return {
    title: title.slice(0, NOTIFICATION_TITLE_MAX),
    text: text.slice(0, NOTIFICATION_TEXT_MAX),
  };
}

/** Mijozga faqat ommaviy maydonlar yuboriladi (createdBy yashiriladi). */
function toPublicNotification(doc) {
  return {
    id: String(doc._id),
    title: doc.title,
    text: doc.text || "",
    createdAt: doc.createdAt,
  };
}

export async function createNotification({ title, text, createdBy }) {
  const doc = await Notification.create({ title, text, createdBy: String(createdBy || "") });
  return toPublicNotification(doc);
}

export async function listNotifications(limit = PUBLIC_NOTIFICATIONS_LIMIT) {
  const safeLimit = Math.min(Math.max(Number(limit) || 1, 1), 50);
  const docs = await Notification.find()
    .sort({ createdAt: -1 })
    .limit(safeLimit)
    .lean();
  return docs.map(toPublicNotification);
}

export async function deleteNotification(id) {
  const cleanId = String(id || "");
  if (!isValidObjectId(cleanId)) return false;
  const res = await Notification.deleteOne({ _id: cleanId });
  return res.deletedCount > 0;
}
