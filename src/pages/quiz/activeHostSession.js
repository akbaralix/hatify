/**
 * Host o'yinni boshlab chiqib ketsa, sessiya serverda yopilmaydi va unga qaytish mumkin —
 * profil (o'z viktorinasi kartochkasida) va Ommaviy sahifa (banner) "Davom etish"ni ko'rsatadi.
 * Haqiqiy manba — server; LiveHost keshni o'yinga kirganda va o'yin tugaganda darhol
 * yangilaydi, aks holda sahifaga qaytilganda bir lahzaga eski holat ko'rinib qoladi.
 *
 * Kesh shakli server javobi bilan bir xil:
 * { session: { sessionId, quizId, quizTitle } | null }.
 */
import { useQuery } from "@tanstack/react-query";
import { getActiveHostSession } from "../../api/quizApi.js";

export const ACTIVE_HOST_SESSION_KEY = "activeHostSession";

/** Tugallanmagan o'yin yoki null. Har safar yangilanadi: o'yin boshqa oyna yoki qurilmada tugagan bo'lishi mumkin. */
export function useActiveHostSession(enabled) {
  const { data } = useQuery({
    queryKey: [ACTIVE_HOST_SESSION_KEY],
    queryFn: getActiveHostSession,
    enabled,
    staleTime: 0,
    refetchOnWindowFocus: true,
  });
  return enabled ? data?.session || null : null;
}

export function rememberActiveHostSession(queryClient, { sessionId, quizId, quizTitle }) {
  queryClient.setQueryData([ACTIVE_HOST_SESSION_KEY], {
    session: { sessionId: String(sessionId), quizId: String(quizId), quizTitle },
  });
}

export function forgetActiveHostSession(queryClient, sessionId) {
  queryClient.setQueryData([ACTIVE_HOST_SESSION_KEY], (prev) =>
    prev?.session?.sessionId === String(sessionId) ? { session: null } : prev,
  );
}
