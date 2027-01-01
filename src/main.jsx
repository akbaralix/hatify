import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import "./index.css";
import App from "./App.jsx";
import { initTheme } from "./theme/theme.js";
import { initInstalledApp } from "./app/installedApp.js";
import { initOffline } from "./app/offline.js";

initTheme();
initInstalledApp();

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 5,
      gcTime: 1000 * 60 * 30,
      refetchOnWindowFocus: false,
      // Internet yo'qda ham so'rov yuboriladi: javobni service worker saqlanganidan beradi
      networkMode: "always",
      refetchOnReconnect: true,
      // Mijoz xatosi (401/403/404...) qayta urinish bilan tuzalmaydi — faqat tarmoq/server
      // xatolarida (sekin mobil internet, server uyg'onishi) 2 martagacha qayta urinadi
      retry: (failureCount, error) => {
        if (!navigator.onLine) return false;
        const status = Number(error?.status) || 0;
        if (status >= 400 && status < 500 && status !== 408 && status !== 429) return false;
        return failureCount < 2;
      },
      retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 8000),
    },
    // Internet yo'qda tugma abadiy "yuklanmoqda" holatida qolmay, xato chiqsin
    mutations: { networkMode: "always" },
  },
});

initOffline({ refetch: () => queryClient.refetchQueries() });

const rootElement = document.getElementById("hatify");

createRoot(rootElement).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
