/**
 * Jonli o'yin boshlanganda viktorinaning nusxasi sessiyaga saqlanadi.
 * Shunda o'yin davomida viktorina tahrirlansa yoki o'chirilsa ham
 * savollar, to'g'ri javoblar va savollar soni o'zgarmaydi.
 */
export function buildQuizSnapshot(quiz) {
  if (!quiz) return null;
  const obj = typeof quiz.toObject === "function" ? quiz.toObject() : quiz;
  return JSON.parse(
    JSON.stringify({
      _id: obj._id,
      title: obj.title || "",
      host: obj.host,
      questions: Array.isArray(obj.questions) ? obj.questions : [],
    }),
  );
}

export function hasQuizSnapshot(snapshot) {
  return Boolean(
    snapshot && Array.isArray(snapshot.questions) && snapshot.questions.length > 0,
  );
}
