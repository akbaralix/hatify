import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const proxyTarget = process.env.VITE_API_PROXY_TARGET || "http://localhost:3001";

export default defineConfig({
  plugins: [react()],
  // Faqat lazy sahifalar (LiveHost, slayd, viktorina) ichida ishlatiladigan paketlar
  // dev server ishga tushganda oldindan tayyorlanadi. Aks holda Vite ularni sahifa
  // birinchi ochilganda topib, paketlarni qayta optimallashtiradi va brauzerdagi eski
  // havolalar "504 Outdated Optimize Dep" / "Failed to fetch dynamically imported module"
  // xatosini beradi.
  optimizeDeps: {
    include: [
      "qrcode",
      "jszip",
      "pptxgenjs",
      "canvas-confetti",
      "socket.io-client",
      "framer-motion",
      "lucide-react",
      // AI Tutor jonli darsi (Gemini Live) — faqat dars boshlanganda dinamik yuklanadi
      "@google/genai",
      // "Bomba" o'yinining 3D sahnasi
      "three",
      "three/addons/environments/RoomEnvironment.js",
      "three/addons/geometries/RoundedBoxGeometry.js",
    ],
  },
  server: {
    host: "0.0.0.0",
    port: 3000,
    strictPort: true,
    allowedHosts: true,
    proxy: {
      "/api": {
        target: proxyTarget,
        changeOrigin: true,
      },
      "/socket.io": {
        target: proxyTarget,
        changeOrigin: true,
        ws: true,
      },
    },
  },
});
