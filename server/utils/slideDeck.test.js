import { test } from "node:test";
import assert from "node:assert/strict";
import { arrangeSlideDeck } from "./slideDeck.js";

const TOPIC = "Sun'iy intellekt ta'limda";

test("muqova sarlavhasi foydalanuvchi mavzusining aynan o'zi", () => {
  const deck = arrangeSlideDeck(
    [
      { layout: "cover", title: "AI: Ta'limning kelajagi!", subtitle: "x" },
      { layout: "split", title: "Kirish", bullets: ["a"] },
      { layout: "conclusion", title: "Xulosa", quote: "q" },
    ],
    TOPIC,
    8,
  );
  assert.equal(deck[0].layout, "cover");
  assert.equal(deck[0].title, TOPIC);
});

test("2-slayd doim reja, bandlari keyingi sarlavhalardan", () => {
  const deck = arrangeSlideDeck(
    [
      { layout: "cover", title: "x" },
      { layout: "cards", title: "Asosiy yo'nalishlar", cards: [] },
      { layout: "split", title: "Nima bu?", bullets: [] },
      { layout: "conclusion", title: "Yakun" },
    ],
    TOPIC,
    8,
  );
  assert.equal(deck[1].layout, "agenda");
  assert.deepEqual(deck[1].bullets, ["Asosiy yo'nalishlar", "Nima bu?", "Yakun"]);
});

test("xulosa oxirda, ortiqcha slaydlar kesiladi, rasm maydonlari olinadi", () => {
  const body = Array.from({ length: 10 }, (_, i) => ({
    layout: i === 4 ? "unknown" : "split",
    title: `S${i}`,
    imageUrl: "http://x",
  }));
  const deck = arrangeSlideDeck(
    [{ layout: "conclusion", title: "Xulosa" }, ...body],
    TOPIC,
    6,
  );
  assert.equal(deck.length, 6);
  assert.equal(deck.at(-1).layout, "conclusion");
  assert.ok(deck.every((s) => !("imageUrl" in s)));
  assert.deepEqual(deck.map((s) => s.id), [1, 2, 3, 4, 5, 6]);
});

test("AI reja va xulosani bermasa ham to'ldiriladi", () => {
  const deck = arrangeSlideDeck([{ layout: "unknown", title: "A" }, null, "x"], TOPIC, 5);
  assert.deepEqual(
    deck.map((s) => s.layout),
    ["cover", "agenda", "split", "conclusion"],
  );
  assert.equal(deck[3].title, "Xulosa");
});
