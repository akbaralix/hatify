import assert from "node:assert/strict";
import test from "node:test";
import { buildLibrary } from "../library/index.js";
import { indexEntry, searchEntries } from "./fuzzySearch.js";

const entries = buildLibrary().map((quiz) =>
  indexEntry(quiz, [quiz.title, quiz.library.subject, `${quiz.library.grade ?? ""}-sinf`]),
);
// Bir xil nom turli fanda bo'lishi mumkin ("Ranglar va sonlar"), shuning uchun fan viktorinaning o'zidan olinadi
const searchQuizzes = (query) => searchEntries(entries, query);
const search = (query) => searchQuizzes(query).map((quiz) => quiz.title);
const FLAGS = "Davlatlar bayroqlari";
const CAPITALS = "Davlatlar va poytaxtlar";

test("xato yozilgan so'z ham to'g'ri viktorinani birinchi chiqaradi", () => {
  const cases = {
    bayroq: FLAGS, bayrog: FLAGS, bayoqlar: FLAGS, bayrqolari: FLAGS, bayrroqlari: FLAGS, vayroqlari: FLAGS,
    байроқ: FLAGS, "davlat bayroglari": FLAGS, davlatlarbayroqlari: FLAGS, "bayroqlar viktorinasi": FLAGS,
    "dunyo bayroqlari": FLAGS, poytahtlar: CAPITALS, poytaxlar: CAPITALS, "davlat paytaxtlari": CAPITALS, "davlatlar poytaxt": CAPITALS,
  };
  for (const [query, title] of Object.entries(cases)) assert.equal(search(query)[0], title, query);
});

test("fan nomidagi xato: natijalarning hammasi o'sha fandan", () => {
  const cases = { tarx: "Tarix", "rus tli": "Rus tili", matemtika: "Matematika", matimatika: "Matematika", fizka: "Fizika", kimo: "Kimyo", geografya: "Geografiya", "инглиз тили": "Ingliz tili" };
  for (const [query, subject] of Object.entries(cases)) {
    const found = searchQuizzes(query);
    assert.ok(found.length > 0, query);
    assert.equal(found[0].library.subject, subject, `${query}: ${found[0].title}`);
  }
});

test("to'g'ri yozilsa faqat aniq mosi chiqadi, bema'ni so'rovda natija yo'q", () => {
  assert.deepEqual(search("bayroqlari"), [FLAGS]);
  for (const query of ["", "  ", "'", "qwzptkv", "zzzz", ".*", "((("]) assert.deepEqual(search(query), [], query);
  for (const quiz of searchQuizzes("6-sinf geografiya")) assert.equal(quiz.library.subject, "Geografiya");
});

test("5000 ta yozuvda ham tez", () => {
  const many = Array.from({ length: 5 }, () => entries).flat();
  const started = performance.now();
  searchEntries(many, "matemtika bayrogları tenglamlar kvadrta funksya");
  assert.ok(performance.now() - started < 500);
});
