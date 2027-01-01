const FLAG_QUESTION_TEXT = "Bu qaysi davlatning bayrog'i?";
const same = (a, b) => String(a ?? "").trim() === String(b ?? "").trim();
const explanationOf = (flag) => `${flag.name} — ${flag.region}.`;

function shuffle(list, random) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Shu qit'adagi 3 ta xato variant; bayrog'i deyarli bir xil davlatlar birga chiqmaydi. */
function pickWrongs(flag, flags, random) {
  const wrongs = [];
  for (const other of shuffle(flags.filter((f) => f.region === flag.region && f.name !== flag.name), random)) {
    if (wrongs.length === 3) break;
    if (![flag, ...wrongs].some((f) => f.alike.includes(other.name))) wrongs.push(other);
  }
  return wrongs.map((f) => f.name);
}

/**
 * Savol bayrog'ini almashtiradi: { question, synced }.
 * To'g'ri javob eski bayroqning davlati bo'lsa (yoki variantlar hali bo'sh bo'lsa) javob ham
 * yangi davlatga o'tadi. Ustoz o'zi yozgan javoblarga tegilmaydi: synced = false.
 */
export function swapFlag(question, next, flags, random = Math.random) {
  const withImage = { ...question, image: next.image };
  const prev = flags.find((f) => f.image === question.image);
  const options = question.options ?? [];
  const correct = question.correctIndex;
  const isBlank = options.every((o) => same(o, ""));
  if (question.type === "true_false" || !(isBlank || (prev && same(options[correct], prev.name)))) {
    return { question: withImage, synced: false };
  }

  const wrongs = options.filter((_, i) => i !== correct);
  const wrongFlags = wrongs.map((o) => flags.find((f) => same(f.name, o)));
  const onlyCountries = isBlank || wrongFlags.every(Boolean);
  // Boshqa qit'adan yoki juda o'xshash variant qolsa, javob bilinib yoki chalkashib qoladi
  const wrongsFit =
    !isBlank && wrongFlags.every((f) => f && f.region === next.region && f !== next && !next.alike.includes(f.name));

  let nextOptions = [...options];
  let correctIndex = correct;
  if (onlyCountries && !wrongsFit) {
    const fresh = pickWrongs(next, flags, random);
    nextOptions = options.map((_, i) => (i === correct ? next.name : fresh.pop()));
  } else {
    const existing = options.findIndex((o) => same(o, next.name));
    if (existing >= 0) correctIndex = existing;
    else nextOptions[correct] = next.name;
  }

  const autoExplanation = same(question.explanation, "") || (prev && same(question.explanation, explanationOf(prev)));
  return {
    question: {
      ...withImage,
      text: same(question.text, "") ? FLAG_QUESTION_TEXT : question.text,
      options: nextOptions,
      correctIndex,
      explanation: autoExplanation ? explanationOf(next) : question.explanation,
    },
    synced: true,
  };
}
