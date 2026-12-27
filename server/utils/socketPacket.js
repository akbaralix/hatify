/**
 * Socket paketini handler'lar kutgan aniq shaklga keltiradi: [hodisa, obyekt, ack?]. Paket joyida
 * o'zgartiriladi (Socket.IO keyin shu massivning o'zini handler'ga beradi).
 *
 * Handler'lar `({ sessionId } = {}, callback) => …` ko'rinishida yozilgan, standart qiymat esa faqat
 * `undefined` uchun ishlaydi: mijoz `null` yuborsa sinxron handler xato tashlab, butun server
 * jarayonini (va undagi hamma jonli o'yinni) to'xtatardi.
 */
export function normalizeSocketPacket(packet) {
  const payload = packet[1];
  const ack = packet.at(-1); // Socket.IO ack funksiyasini har doim oxiriga qo'yadi
  const isObject = payload !== null && typeof payload === "object" && !Array.isArray(payload);

  packet.length = 1;
  packet.push(isObject ? payload : {});
  if (typeof ack === "function") packet.push(ack);
  return packet;
}
