/**
 * Muharrirdagi bayroq tanlash oynasi uchun ro'yxat: src/pages/quiz/flags/flagList.json.
 * Manba — server/library/flags.js. Davlatlar o'zgarsa: node scripts/buildFlagList.mjs
 */
import { writeFileSync } from "node:fs";
import { flagList } from "../server/library/flags.js";

const rows = flagList().map((flag) => `  ${JSON.stringify(flag)}`);
writeFileSync(new URL("../src/pages/quiz/flags/flagList.json", import.meta.url), `[\n${rows.join(",\n")}\n]\n`);
console.log(`${rows.length} ta bayroq yozildi`);
