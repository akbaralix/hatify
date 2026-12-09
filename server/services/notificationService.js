import crypto from "node:crypto";
import Notification from "../db/Notification/Notification.js";
import { isDbConnected } from "../db/db.js";
import { isValidObjectId } from "../utils/validators.js";

export const NOTIFICATION_TITLE_MAX = 80;
export const NOTIFICATION_TEXT_MAX = 600;
export const PUBLIC_NOTIFICATIONS_LIMIT = 20;

// MongoDB ulanmagan holat uchun zaxira (server qayta ishga tushsa tozalanadi)
const memoryNotifications = [];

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
  if (isDbConnected()) {
    const doc = await Notification.create({ title, text, createdBy: String(createdBy || "") });
    return toPublicNotification(doc);
  }
  const doc = {
    _id: crypto.randomBytes(12).toString("hex"),
    title,
    text,
    createdBy: String(createdBy || ""),
    createdAt: new Date(),
  };
  memoryNotifications.unshift(doc);
  memoryNotifications.length = Math.min(memoryNotifications.length, 100);
  return toPublicNotification(doc);
}

export async function listNotifications(limit = PUBLIC_NOTIFICATIONS_LIMIT) {
  const safeLimit = Math.min(Math.max(Number(limit) || 1, 1), 50);
  if (isDbConnected()) {
    const docs = await Notification.find()
      .sort({ createdAt: -1 })
      .limit(safeLimit)
      .lean();
    return docs.map(toPublicNotification);
  }
  return memoryNotifications.slice(0, safeLimit).map(toPublicNotification);
}

export async function deleteNotification(id) {
  const cleanId = String(id || "");
  if (isDbConnected()) {
    if (!isValidObjectId(cleanId)) return false;
    const res = await Notification.deleteOne({ _id: cleanId });
    return res.deletedCount > 0;
  }
  const idx = memoryNotifications.findIndex((n) => n._id === cleanId);
  if (idx === -1) return false;
  memoryNotifications.splice(idx, 1);
  return true;
}
