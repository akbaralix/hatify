import mongoose from "mongoose";
import { env } from "../config/env.js";

export const isDbConnected = () => mongoose.connection.readyState === 1;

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
