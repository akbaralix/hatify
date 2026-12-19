import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DRAFT_MAX_AGE_MS,
  clearDraft,
  draftDiffersFrom,
  draftKey,
  loadDraft,
  saveDraft,
  serializeBuilderState,
} from "./quizDraft.js";

function memoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    size: () => map.size,
  };
}

const state = {
  title: "Fizika",
  description: "",
  isPublic: true,
  questions: [{ type: "quiz", text: "1+1?", options: ["2", "3", "", ""], correctIndex: 0 }],
};

test("kalit foydalanuvchi va viktorina bo'yicha ajraladi", () => {
  assert.equal(draftKey("u1", undefined), "hatify_quiz_draft:u1:new");
  assert.equal(draftKey("u1", "q9"), "hatify_quiz_draft:u1:q9");
  assert.equal(draftKey(null, null), "hatify_quiz_draft:anon:new");
  assert.notEqual(draftKey("u1", "q9"), draftKey("u2", "q9"));
});

test("saqlangan qoralama o'qiladi", () => {
  const storage = memoryStorage();
  assert.equal(saveDraft("k", state, { storage, now: 1000 }), true);
  const d = loadDraft("k", { storage, now: 2000 });
  assert.equal(d.title, "Fizika");
  assert.equal(d.savedAt, 1000);
  assert.deepEqual(d.questions, state.questions);
});

test("eskirgan, buzilgan yoki bo'sh qoralama o'chiriladi", () => {
  const storage = memoryStorage();
  saveDraft("old", state, { storage, now: 0 });
  assert.equal(loadDraft("old", { storage, now: DRAFT_MAX_AGE_MS + 1 }), null);
  storage.setItem("bad", "{oops");
  assert.equal(loadDraft("bad", { storage }), null);
  saveDraft("empty", { ...state, questions: [] }, { storage });
  assert.equal(loadDraft("empty", { storage }), null);
  assert.equal(storage.size(), 0);
});

test("storage yo'q yoki to'lgan bo'lsa xato tashlamaydi", () => {
  assert.equal(loadDraft("k", { storage: null }), null);
  const full = { ...memoryStorage(), setItem: () => { throw new Error("QuotaExceededError"); } };
  assert.equal(saveDraft("k", state, { storage: full }), false);
  clearDraft("k", { storage: null });
});

test("faqat boshlang'ich holatdan farq qilsa tiklash taklif qilinadi", () => {
  const storage = memoryStorage();
  saveDraft("k", state, { storage });
  const d = loadDraft("k", { storage });
  assert.equal(draftDiffersFrom(d, serializeBuilderState(state)), false);
  assert.equal(draftDiffersFrom(d, serializeBuilderState({ ...state, title: "" })), true);
  assert.equal(draftDiffersFrom(null, "x"), false);
});
