import { hasActivePro } from "../db/User/User.js";

/** "Ism Familiya" ko'rinishidagi to'liq ism (bo'sh bo'lsa — bo'sh qator). */
export function getFullName(user) {
  return `${user?.firstName || ""} ${user?.lastName || ""}`.trim();
}

/** Ko'rsatish uchun username ("@" belgisisiz): avval sayt username, keyin Telegram username. */
export function getUserHandle(user) {
  return (user?.username || user?.telegramUsername || "").replace(/^@/, "");
}

/** Ommaviy viktorina kartochkasidagi muallif ma'lumoti. */
export function buildQuizAuthor(hostUser, fallbackId = null) {
  const fullName = hostUser ? getFullName(hostUser) : "";
  const username = getUserHandle(hostUser);
  return {
    _id: hostUser?._id || fallbackId,
    name: fullName || (username ? `@${username}` : "Hatify a'zosi"),
    username,
    profilePic: hostUser?.profilePic || "",
    isPro: hasActivePro(hostUser),
  };
}
