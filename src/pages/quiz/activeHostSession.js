/**
 * Host o'yinni boshlab chiqib ketsa, sessiya serverda yopilmaydi va unga qaytish mumkin —
 * profil shu kesh orqali o'sha viktorinada "Boshlash" o'rniga "Davom etish"ni ko'rsatadi.
 * Haqiqiy manba — server; quyidagi yordamchilar keshni o'yin boshlanganda va yakunlanganda
 * darhol yangilaydi, aks holda sahifaga qaytilganda bir lahzaga eski holat ko'rinib qoladi.
 *
 * Kesh shakli server javobi bilan bir xil: { session: { sessionId, quizId } | null }.
 */
export const ACTIVE_HOST_SESSION_KEY = "activeHostSession";

export function rememberActiveHostSession(queryClient, sessionId, quizId) {
  queryClient.setQueryData([ACTIVE_HOST_SESSION_KEY], {
    session: { sessionId: String(sessionId), quizId: String(quizId) },
  });
}

export function forgetActiveHostSession(queryClient, sessionId) {
  queryClient.setQueryData([ACTIVE_HOST_SESSION_KEY], (prev) =>
    prev?.session?.sessionId === String(sessionId) ? { session: null } : prev,
  );
}
