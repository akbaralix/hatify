import { test } from "node:test";
import assert from "node:assert/strict";
import {
  HERO_COUNT,
  normalizePlayerAvatar,
  randomHeroAvatar,
} from "./playerAvatar.js";
import {
  HERO_COUNT as FRONT_HERO_COUNT,
  buildAvatarId,
  parseAvatar,
} from "../../src/pages/quiz/hatifyAvatar.js";

test("qahramonlar soni frontend bilan bir xil", () => {
  assert.equal(HERO_COUNT, FRONT_HERO_COUNT);
});

test("frontend yaratgan har qanday avatar qabul qilinadi", () => {
  for (let hero = 1; hero <= FRONT_HERO_COUNT; hero++) {
    const plain = buildAvatarId({ hero });
    const dressed = buildAvatarId({ hero, head: "cap", face: "glasses" });
    assert.equal(normalizePlayerAvatar(plain), plain);
    assert.equal(normalizePlayerAvatar(dressed), dressed);
  }
});

test("bo'sh, begona yoki noto'g'ri avatar rad etiladi", () => {
  for (const bad of [
    "",
    "   ",
    null,
    undefined,
    42,
    "https://evil.example/pic.png",
    "//evil.example/hatify-avatar/1",
    "/hatify-avatar/0",
    `/hatify-avatar/${FRONT_HERO_COUNT + 1}`,
    "/hatify-avatar/1/<script>.x.y",
    "/hatify-avatar/1/cap.glasses",
    "/uploads/photo.jpg",
  ]) {
    assert.equal(normalizePlayerAvatar(bad), null, String(bad));
  }
});

test("eski statik avatar yangi formatga o'giriladi", () => {
  assert.equal(
    normalizePlayerAvatar("/assets/hatify-avatar-03-abc123.svg"),
    "/hatify-avatar/3",
  );
});

test("tasodifiy avatar doim yaroqli qahramon", () => {
  for (let i = 0; i < 200; i++) {
    const pic = randomHeroAvatar();
    assert.equal(normalizePlayerAvatar(pic), pic);
    assert.ok(parseAvatar(pic));
  }
});
