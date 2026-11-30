import test from "node:test";
import assert from "node:assert/strict";
import {
  getMigratedStorageItem,
  migrateStoragePrefix,
  parseStoredJson,
  removeStorageKeys,
} from "../src/utils/storageMigration.js";
import {
  buildDeckSyncSignature,
  getActiveSlideIndexAfterDelete,
} from "../src/pages/slayd/slideStateUtils.js";
import {
  cleanBarabanQuestion,
  sanitizeBarabanQuestionOptions,
} from "../src/pages/oyinlar/baraban/barabanUtils.js";
import { getBattleQuestions } from "../shared/octagonQuestions.js";
import { getPageLabel } from "../server/services/analyticsService.js";

function createMemoryStorage(initial = {}) {
  const store = new Map(Object.entries(initial));
  return {
    get length() {
      return store.size;
    },
    key(index) {
      return Array.from(store.keys())[index] ?? null;
    },
    getItem(k) {
      return store.has(k) ? store.get(k) : null;
    },
    setItem(k, v) {
      store.set(k, String(v));
    },
    removeItem(k) {
      store.delete(k);
    },
    snapshot() {
      return Object.fromEntries(store.entries());
    },
  };
}

test("storageMigration: migrates legacy ziyo_* key to hatify_* and deletes legacy", () => {
  const storage = createMemoryStorage({ ziyo_user: '{"id":1,"name":"Ali"}' });
  const value = getMigratedStorageItem("hatify_user", "ziyo_user", storage);
  assert.equal(value, '{"id":1,"name":"Ali"}');
  assert.equal(storage.getItem("hatify_user"), '{"id":1,"name":"Ali"}');
  assert.equal(storage.getItem("ziyo_user"), null);
});

test("storageMigration: keeps newer hatify_* key when both exist and cleans legacy", () => {
  const storage = createMemoryStorage({
    hatify_user: '{"id":2,"name":"Vali"}',
    ziyo_user: '{"id":1,"name":"Ali"}',
  });
  const value = getMigratedStorageItem("hatify_user", "ziyo_user", storage);
  assert.equal(value, '{"id":2,"name":"Vali"}');
  assert.equal(storage.getItem("ziyo_user"), null);
});

test("storageMigration: migrateStoragePrefix moves matching keys without overwriting", () => {
  const storage = createMemoryStorage({
    ziyo_last_page_book1: "12",
    ziyo_last_page_book2: "7",
    hatify_last_page_book2: "25",
    other_key: "keep",
  });
  const migrated = migrateStoragePrefix(
    "ziyo_last_page_",
    "hatify_last_page_",
    storage,
  );
  assert.equal(migrated.length, 2);
  assert.deepEqual(storage.snapshot(), {
    hatify_last_page_book1: "12",
    hatify_last_page_book2: "25",
    other_key: "keep",
  });
  removeStorageKeys(["hatify_last_page_book1"], storage);
  assert.equal(storage.getItem("hatify_last_page_book1"), null);
  assert.deepEqual(parseStoredJson("{bad json", []), []);
});

test("slideStateUtils: getActiveSlideIndexAfterDelete preserves intuitive cursor position", () => {
  // Deleting slide before current decrements active index
  assert.equal(getActiveSlideIndexAfterDelete(3, 1, 4), 2);
  // Deleting slide after current keeps active index
  assert.equal(getActiveSlideIndexAfterDelete(1, 3, 4), 1);
  // Deleting active last slide moves back to new last slide
  assert.equal(getActiveSlideIndexAfterDelete(4, 4, 4), 3);
  // Deleting first slide while active stays at 0
  assert.equal(getActiveSlideIndexAfterDelete(0, 0, 3), 0);
  // Empty guard
  assert.equal(getActiveSlideIndexAfterDelete(0, 0, 0), 0);
});

test("slideStateUtils: buildDeckSyncSignature matches identical deck inputs across StrictMode mounts", () => {
  const sig1 = buildDeckSyncSignature("Mavzu", "ziyo-purple", [{ id: 1, title: "A" }]);
  const sig2 = buildDeckSyncSignature("Mavzu", "ziyo-purple", [{ id: 1, title: "A" }]);
  const sig3 = buildDeckSyncSignature("Mavzu 2", "ziyo-purple", [{ id: 1, title: "A" }]);
  assert.equal(sig1, sig2);
  assert.notEqual(sig1, sig3);
});

test("barabanUtils: removes empty options and remaps correctAnswer index", () => {
  const res = sanitizeBarabanQuestionOptions(["", "Bir", "  ", "Ikki"], 3);
  assert.deepEqual(res.options, ["Bir", "Ikki"]);
  assert.equal(res.correctAnswer, 1);

  const fallbackRes = sanitizeBarabanQuestionOptions(["", "Bir", "Ikki"], 0);
  assert.deepEqual(fallbackRes.options, ["Bir", "Ikki"]);
  assert.equal(fallbackRes.correctAnswer, 0);

  const cleaned = cleanBarabanQuestion({
    question: "  Savol? ",
    options: [" A ", "", " B ", " "],
    correctAnswer: 2,
  });
  assert.equal(cleaned.question, "Savol?");
  assert.deepEqual(cleaned.options, ["A", "B"]);
  assert.equal(cleaned.correctAnswer, 1);
});

test("shared/octagonQuestions: generates valid multiple-choice questions for all categories", () => {
  for (const diff of ["oson", "qiyin", "murakkab"]) {
    const qs = getBattleQuestions("matematika", 5, diff);
    assert.equal(qs.length, 5);
    for (const q of qs) {
      assert.equal(q.options.length, 4);
      assert.ok(q.correctIndex >= 0 && q.correctIndex < 4);
    }
  }
  const hist = getBattleQuestions("tarix", 5);
  const eng = getBattleQuestions("ingliz-tili", 5);
  assert.equal(hist.length, 5);
  assert.equal(eng.length, 5);
});

test("analyticsService: getPageLabel maps /slayd to Slayd studiyasi", () => {
  assert.equal(getPageLabel("/slayd"), "Slayd studiyasi");
  assert.equal(getPageLabel("/kutubxona"), "Kutubxona");
});
