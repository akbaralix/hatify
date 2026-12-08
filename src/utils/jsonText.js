/**
 * AI javobidan nusxalangan matndagi ```json ... ``` o'rovchisini olib tashlaydi,
 * shunda uni to'g'ridan-to'g'ri JSON.parse qilish mumkin.
 */
export function stripJsonCodeFence(rawText) {
  return rawText
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/, "")
    .replace(/```$/, "")
    .trim();
}
