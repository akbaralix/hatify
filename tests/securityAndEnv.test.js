import test from "node:test";
import assert from "node:assert/strict";
import { validateRequiredEnv, assertRequiredEnv } from "../server/utils/envConfig.js";
import { escapeRegex, isValidObjectId } from "../server/utils/validators.js";
import { TtlMap } from "../server/utils/ttlMap.js";
import { sanitizeMediaUrl } from "../server/utils/safeUrl.js";

test("validateRequiredEnv fails clearly when ADMIN_CHAT_ID, BOT_USERNAME, or APP_URL are missing", () => {
  const res = validateRequiredEnv({});
  assert.equal(res.valid, false);
  assert.equal(res.errors.length, 3);
  assert.throws(() => assertRequiredEnv({}), /ADMIN_CHAT_ID/);
});

test("validateRequiredEnv validates URL protocol and strips @ and trailing slash", () => {
  const badUrl = validateRequiredEnv({
    ADMIN_CHAT_ID: "12345",
    BOT_USERNAME: "@hatifybot",
    APP_URL: "not-a-url",
  });
  assert.equal(badUrl.valid, false);

  const ok = validateRequiredEnv({
    ADMIN_CHAT_ID: "12345",
    BOT_USERNAME: "@hatifybot",
    APP_URL: "https://hatify.example.com/",
  });
  assert.equal(ok.valid, true);
  assert.equal(ok.config.botUsername, "hatifybot");
  assert.equal(ok.config.appUrl, "https://hatify.example.com");
});

test("isValidObjectId requires exact 24-hex ObjectId and escapeRegex escapes special chars", () => {
  assert.equal(isValidObjectId("507f1f77bcf86cd799439011"), true);
  assert.equal(isValidObjectId("12-byte-str!"), false);
  assert.equal(isValidObjectId("short"), false);
  assert.equal(isValidObjectId(null), false);
  assert.equal(escapeRegex("a.b+c*(d)?"), "a\\.b\\+c\\*\\(d\\)\\?");
});

test("TtlMap expires stale entries automatically", () => {
  const map = new TtlMap(1000, 0);
  try {
    map.set("k1", "v1", 50);
    assert.equal(map.get("k1", Date.now()), "v1");
    assert.equal(map.get("k1", Date.now() + 200), undefined);
  } finally {
    map.destroy();
  }
});

test("sanitizeMediaUrl rejects javascript: and arbitrary data: URLs while allowing safe https/relative/image data URLs", () => {
  assert.equal(sanitizeMediaUrl("javascript:alert(1)", ""), "");
  assert.equal(sanitizeMediaUrl("data:text/html,<script>", null), null);
  assert.equal(sanitizeMediaUrl("https://cdn.example.com/a.png", ""), "https://cdn.example.com/a.png");
  assert.equal(sanitizeMediaUrl("/avatars/a.png", ""), "/avatars/a.png");
  assert.equal(sanitizeMediaUrl("//evil.com/x.png", ""), "");
});
