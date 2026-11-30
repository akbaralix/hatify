export function sanitizeBarabanQuestionOptions(options = [], correctAnswer = 0) {
  const rawList = Array.isArray(options) ? options : [];
  const rawCorrect = Number(correctAnswer);
  const kept = [];

  for (let idx = 0; idx < rawList.length; idx += 1) {
    const trimmed = String(rawList[idx] ?? "").trim();
    if (trimmed.length > 0) {
      kept.push({ text: trimmed, oldIndex: idx });
    }
  }

  let nextCorrect = 0;
  if (Number.isFinite(rawCorrect)) {
    const matchedIdx = kept.findIndex((entry) => entry.oldIndex === rawCorrect);
    if (matchedIdx !== -1) {
      nextCorrect = matchedIdx;
    }
  }

  return {
    options: kept.map((entry) => entry.text),
    correctAnswer: nextCorrect,
  };
}

export function cleanBarabanQuestion(questionItem = {}) {
  const { options, correctAnswer } = sanitizeBarabanQuestionOptions(
    questionItem.options,
    questionItem.correctAnswer,
  );
  return {
    question: String(questionItem.question ?? "").trim(),
    options,
    correctAnswer,
  };
}
