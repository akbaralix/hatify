import test from "node:test";
import assert from "node:assert/strict";
import {
  isOfflineOrNetworkError,
  normalizeApiError,
  shouldSuppressApiConsoleError,
} from "../src/api/apiError.js";

test("apiError: classifies network TypeError: Failed to fetch as offline", () => {
  const err = new TypeError("Failed to fetch");
  assert.equal(isOfflineOrNetworkError(err), true);
  assert.equal(shouldSuppressApiConsoleError(err), true);

  const normalized = normalizeApiError(err);
  assert.equal(normalized.offline, true);
  assert.equal(normalized.isNetworkError, true);
  assert.equal(normalized.status, 503);
  assert.equal(normalized.data.offline, true);
});

test("apiError: classifies HTTP 503 offline JSON responses cleanly", () => {
  const err = new Error("Backend server ishlamayapti");
  err.status = 503;
  err.data = { success: false, offline: true };

  assert.equal(isOfflineOrNetworkError(err), true);
  assert.equal(shouldSuppressApiConsoleError(err), true);

  const normalized = normalizeApiError(err);
  assert.equal(normalized.offline, true);
  assert.equal(normalized.status, 503);
});

test("apiError: suppresses 401 and does not suppress real 500 server errors", () => {
  const unauth = new Error("Unauthorized");
  unauth.status = 401;
  assert.equal(shouldSuppressApiConsoleError(unauth), true);

  const serverErr = new Error("Database crash");
  serverErr.status = 500;
  serverErr.data = { message: "Database crash" };
  assert.equal(isOfflineOrNetworkError(serverErr), false);
  assert.equal(shouldSuppressApiConsoleError(serverErr), false);
});
