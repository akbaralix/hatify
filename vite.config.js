import net from "node:net";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const PROXY_TARGET = process.env.VITE_PROXY_TARGET || "http://localhost:3001";
const PROBE_CACHE_MS = 2000;

let cachedProbe = { ok: false, checkedAt: 0 };
let inFlightProbe = null;

function isBackendReachable(targetUrl) {
  const now = Date.now();
  if (now - cachedProbe.checkedAt < PROBE_CACHE_MS) {
    return Promise.resolve(cachedProbe.ok);
  }
  if (inFlightProbe) return inFlightProbe;

  let host = "127.0.0.1";
  let port = 3001;
  try {
    const parsed = new URL(targetUrl);
    host = parsed.hostname || "127.0.0.1";
    port = Number(parsed.port) || (parsed.protocol === "https:" ? 443 : 80);
  } catch {
    return Promise.resolve(false);
  }

  inFlightProbe = new Promise((resolve) => {
    const socket = net.createConnection({ host, port });
    let settled = false;
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      cachedProbe = { ok, checkedAt: Date.now() };
      inFlightProbe = null;
      resolve(ok);
    };
    socket.setTimeout(150);
    socket.once("connect", () => finish(true));
    socket.once("timeout", () => finish(false));
    socket.once("error", () => finish(false));
  });

  return inFlightProbe;
}

async function bypassWhenBackendOffline(req, res) {
  const reachable = await isBackendReachable(PROXY_TARGET);
  if (reachable) return undefined;

  if (res && !res.writableEnded) {
    const body = JSON.stringify({
      success: false,
      offline: true,
      message: "Backend server ishlamayapti",
    });
    res.writeHead(503, {
      "Content-Type": "application/json",
      "Content-Length": Buffer.byteLength(body),
      "Cache-Control": "no-store",
    });
    res.end(body);
    return "";
  }
  return false;
}

export default defineConfig(({ command }) => ({
  plugins: [react()],
  ...(command === "serve" && process.env.VITE_FORCE_REMOTE_API !== "true"
    ? {
        define: {
          "import.meta.env.VITE_API_URL": JSON.stringify(""),
        },
      }
    : {}),
  server: {
    host: "0.0.0.0",
    port: 3000,
    strictPort: true,
    allowedHosts: true,
    proxy: {
      "/api": {
        target: PROXY_TARGET,
        changeOrigin: true,
        bypass: bypassWhenBackendOffline,
      },
      "/socket.io": {
        target: PROXY_TARGET,
        changeOrigin: true,
        ws: true,
        bypass: bypassWhenBackendOffline,
      },
    },
  },
}));
