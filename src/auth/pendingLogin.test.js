import test from "node:test";
import assert from "node:assert/strict";
import {
  clearPendingLogin, expireRegistration, readDraft, readRegistration, readWaiting, saveDraft, saveWaiting, startRegistration,
} from "./pendingLogin.js";
import { STUDY_ROLES, libraryDefaultsFor } from "../utils/studyOptions.js";
import { STUDY_COURSES, STUDY_PLACES } from "../../server/config/constants.js";

function fakeStorage() {
  const map = new Map();
  globalThis.window = {
    sessionStorage: { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v), removeItem: (k) => map.delete(k) },
  };
}
const session = (telegramId) => ({ token: "t", secret: "s", person: { telegramId, firstName: "Ali" } });

test("yozilganlar muddat tugaganda ham qoladi, lekin faqat o'sha hisob uchun", () => {
  fakeStorage();
  const { owner } = startRegistration("telegram", session("1"));
  saveDraft(owner, { step: 2, firstName: "Vali" });
  assert.equal(readRegistration().firstName, "Ali");
  expireRegistration();
  assert.equal(readRegistration(), null);
  assert.equal(readDraft(startRegistration("telegram", session("1")).owner).firstName, "Vali");
  assert.equal(readDraft(startRegistration("telegram", session("2")).owner), null);
  clearPendingLogin();
  assert.equal(readDraft(owner), null);
});

test("eskirgan holatdan davom etilmaydi", (t) => {
  fakeStorage();
  t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  saveWaiting({ token: "t", secret: "s", botUrl: "u" });
  assert.equal(readWaiting().botUrl, "u");
  t.mock.timers.tick(10 * 60_000);
  assert.equal(readWaiting(), null);
  startRegistration("google", session("1"));
  t.mock.timers.tick(20 * 60_000);
  assert.ok(readRegistration());
  t.mock.timers.tick(10 * 60_000);
  assert.equal(readRegistration(), null);
});

test("rol va sinflar sayt va serverda bir xil", () => {
  assert.deepEqual(STUDY_ROLES.map((r) => r.value).sort(), [...STUDY_PLACES].sort());
  for (const role of STUDY_ROLES) assert.deepEqual(role.courses, [...STUDY_COURSES[role.value]]);
});

test("to'plam foydalanuvchining maskaniga mos ochiladi", () => {
  const defaults = (studyPlace, course) => Object.values(libraryDefaultsFor({ studyPlace, course })).join("|");
  assert.equal(defaults("ustoz", "Institut"), "institut|");
  assert.equal(defaults("ustoz", "Maktab"), "maktab|");
  assert.equal(defaults("ustoz", "Maktab va institut"), "|");
  assert.equal(defaults("ustoz", ""), "|");
  assert.equal(defaults("maktab", "7-sinf"), "maktab|7");
  assert.equal(defaults("institut", "2-kurs"), "institut|");
  assert.deepEqual(libraryDefaultsFor(null), { level: "", grade: "" });
});
