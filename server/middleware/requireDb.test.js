import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { requireDb } from "./requireDb.js";

let readyState = 0;
Object.defineProperty(mongoose.connection, "readyState", { get: () => readyState });
const connection = {
  up: () => {
    readyState = 1;
    mongoose.connection.emit("connected");
  },
  down: () => {
    readyState = 0;
    mongoose.connection.emit("disconnected");
  },
};

/** So'rov o'tib ketsa "next", aks holda { status, headers, body }. */
async function run() {
  const res = {
    headers: {},
    set(key, value) {
      this.headers[key] = value;
      return this;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
  let passed = false;
  await requireDb({}, res, () => (passed = true));
  return passed ? "next" : { status: res.statusCode, headers: res.headers, body: res.body };
}

test("baza hech ulanmagan bo'lsa darhol 503: hech narsa \"saqlandi\" deb aytilmaydi", async () => {
  const answer = await run();
  assert.equal(answer.status, 503);
  assert.equal(answer.headers["Retry-After"], "5");
  assert.equal(answer.body.success, false);
  assert.equal(answer.body.offline, true, "mijoz shu belgi bo'yicha qayta urinadi");
});

test("baza ulangan bo'lsa so'rov o'tadi", async () => {
  connection.up();
  assert.equal(await run(), "next");
});

test("aloqa endigina uzilgan bo'lsa so'rovlar qayta ulanishni kutadi", async () => {
  connection.up();
  connection.down();
  const answers = Promise.all([run(), run()]);
  setTimeout(connection.up, 20);
  assert.deepEqual(await answers, ["next", "next"]);
});

test("qayta ulanish cho'zilsa kutish tugaydi va keyingi so'rovlar darhol 503 oladi", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: Date.now() });
  connection.up();
  connection.down();
  const waiting = run();
  t.mock.timers.tick(4000);
  assert.equal((await waiting).status, 503);
  assert.equal((await run()).status, 503);
});
