const SLOW_MS = 10_000;

/**
 * Botda tasdiqlash kutilayotganda keyingi tekshiruvgacha qancha kutish (ms).
 *
 * Butun sinf bitta Wi-Fi orqali birga kirishi mumkin, shuning uchun kutish cho'zilgan sari so'rov
 * siyraklashadi. Yashirin oynada undan ham kam: foydalanuvchi qaytishi bilan baribir darhol tekshiriladi.
 */
export function getPollDelay({ waitedMs, hidden, status }) {
  if (hidden || status === 429) return SLOW_MS;
  if (waitedMs < 30_000) return 2000;
  if (waitedMs < 120_000) return 3000;
  return 5000;
}
