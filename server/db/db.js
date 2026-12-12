import mongoose from "mongoose";
import { env } from "../config/env.js";

export const isDbConnected = () => mongoose.connection.readyState === 1;

// Baza hech bo'lmasa bir marta ulanganmi (in-memory rejimdan farqlash uchun)
let dbEverConnected = false;
mongoose.connection.on("connected", () => {
  dbEverConnected = true;
});

export const hasDbEverConnected = () => dbEverConnected;

/**
 * Baza vaqtincha uzilgan bo'lsa qayta ulanishini qisqa muddat kutadi.
 * Ulangan bo'lsa true, muddat tugasa false qaytaradi.
 */
export function waitForDbConnection(timeoutMs = 4000) {
  if (isDbConnected()) return Promise.resolve(true);
  return new Promise((resolve) => {
    const onConnected = () => {
      clearTimeout(timer);
      resolve(true);
    };
    const timer = setTimeout(() => {
      mongoose.connection.off("connected", onConnected);
      resolve(isDbConnected());
    }, timeoutMs);
    mongoose.connection.once("connected", onConnected);
  });
}

export const connectDB = async () => {
  mongoose.set("bufferCommands", false);

  if (!env.dbUrl) {
    console.warn(
      "⚠️ DB_URL belgilanmagan — ma'lumotlar bazasisiz in-memory zaxira rejimida ishlayapti",
    );
    return;
  }

  try {
    await mongoose.connect(env.dbUrl, {
      serverSelectionTimeoutMS: 5000,
    });
    console.log("✅ MongoDB ga muvaffaqiyatli ulandi");
  } catch (err) {
    console.warn(
      "MongoDB ulanmadi — in-memory zaxira rejimi ishlatilmoqda:",
      err.message,
    );
  }
};
