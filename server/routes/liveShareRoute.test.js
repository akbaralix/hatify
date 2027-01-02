import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import express from "express";
import mongoose from "mongoose";

const { default: GameSession } = await import("../db/Quiz/GameSession.js");
const { default: env } = await import("../config/env.js");
const { default: route } = await import("./liveShareRoute.js");

test("/share/live/:pin: sarlavhada viktorina nomi, odam o'yinga qaytadi", async (t) => {
  let ready = 1;
  Object.defineProperty(mongoose.connection, "readyState", { get: () => ready });
  const games = {
    111111: { quizSnapshot: { title: 'Ko\'paytirish </title><script>alert("x")</script>' } },
    222222: { quizSnapshot: null, quiz: { title: "Fotosintez" } },
  };
  let lookups = 0;
  t.mock.method(GameSession, "findOne", (filter) => {
    lookups += 1;
    assert.deepEqual(filter.status, { $ne: "ended" });
    const q = { select: () => q, populate: () => q, maxTimeMS: () => q, lean: async () => games[filter.pin] || null };
    return q;
  });

  const server = express().use("/share/live", route).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const open = async (pin) => {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/share/live/${pin}`, { redirect: "manual" });
    return { status: res.status, location: res.headers.get("location"), html: await res.text() };
  };

  const ok = await open("222222");
  assert.equal(ok.status, 200);
  assert.ok(ok.html.includes("<title>Fotosintez</title>"));
  assert.ok(ok.html.includes('<meta property="og:title" content="Fotosintez" />'));
  assert.ok(ok.html.includes(`location.replace("${env.appUrl}/oyin/222222"`));

  const unsafe = await open("111111");
  assert.ok(!unsafe.html.includes("<script>alert"), "nomdagi HTML bajarilmaydi");
  assert.equal(unsafe.html.match(/<script>/g).length, 1);

  const bad = await open("abc");
  assert.equal(bad.status, 302);
  assert.equal(bad.location, `${env.appUrl}/live`);

  ready = 0;
  const offline = await open("222222");
  assert.equal(offline.status, 404);
  assert.ok(offline.html.includes("/oyin/222222"), "baza uzilganda ham odam saytga o'tadi");
  ready = 1;

  for (let i = 0; i < 45; i++) await open("999999");
  const before = lookups;
  const limited = await open("222222");
  assert.equal(limited.status, 429);
  assert.equal(lookups, before, "chegaradan keyin baza so'ralmaydi");
  assert.ok(limited.html.includes("/oyin/222222"));
});

test("firebase.json /live/PIN havolasini serverga yo'naltiradi", () => {
  const { redirects } = JSON.parse(readFileSync(new URL("../../firebase.json", import.meta.url), "utf8")).hosting;
  assert.deepEqual(redirects, [
    { source: "/live/:pin", destination: "https://ziyo.onrender.com/share/live/:pin", type: 302 },
  ]);
});
