# Security Summary

## Reviewed Files

- `/server/controllers/authController.js` — Telegram OTP session creation, polling, registration, profile retrieval, profile update, and reading progress endpoints.
- `/server/controllers/quizController.js` — Quiz CRUD, AI quiz/slide generation, game session creation, PIN join, and session termination endpoints.
- `/server/routes/quizRoutes.js` — Quiz and AI route protection.
- `/server/middleware/authMiddleware.js` — Request token extraction and JWT/user resolution.
- `/server/middleware/visitorTracker.js` — Request visitor tracking across Bearer and cookie sessions.
- `/server/db/User/User.js` — User schema persistence fields.
- `/server/socket/gameSocket.js` — Live quiz Socket.IO authentication, session locks, reaction throttling, and XP anti-farm logic.
- `/server/socket/octagonSocket.js` — Octagon 1v1 matchmaking, answer submission, scoring, timers, and XP updates.
- `/server/bot/bot.js` & `/server/bot/admin.js` — Telegram bot `/start` OTP verification and admin commands.
- `/server/utils/tokenExtractor.js`, `/server/utils/escapeHtml.js`, `/server/utils/geminiClient.js`, `/server/utils/safeUrl.js` — Shared backend helpers.
- `/src/utils/authSession.js`, `/src/api/quizApi.js`, `/src/pages/slayd/slaydyaratish.jsx`, `/src/pages/oktagon/OctagonBattle.jsx`, `/src/pages/profil/profil.jsx`, `/src/pages/quiz/LiveHost.jsx`, `/src/pages/quiz/LivePlayer.jsx`, `/src/pages/home/home.jsx`, `/src/pages/navbar/navbar.jsx`, `/src/pages/reytinglar/reytinglar.jsx`, `/src/pages/oktagon/OctagonHome.jsx`, `/src/pages/oyinlar/jumanji/JumanjiCreate.jsx`, `/src/pages/oyinlar/jumanji/JumanjiPlay.jsx`.

## Issues Resolved

| Area | Issue | Fix Applied |
| :--- | :--- | :--- |
| Telegram Registration (`/server/controllers/authController.js`) | `registerTelegramUser` skipped OTP verification when `token` was omitted, did not enforce `isClaimed`/`expiresAt` checks atomically, and allowed overwriting an already-registered user profile. | Made `token` mandatory, enforced atomic claim on verified, unclaimed, unexpired OTP sessions, and returned `409` if an account already exists for that `telegramId`. |
| Telegram Login Check (`/server/controllers/authController.js`) | `checkTelegramSession` could reissue tokens on an already-claimed OTP session. | Enforced atomic claim check (`isClaimed !== true`) before issuing JWT and setting auth cookie. |
| AI Key Handling (`/src/pages/slayd/slaydyaratish.jsx`, `/server/controllers/quizController.js`, `/server/routes/quizRoutes.js`) | Slide generation read `VITE_GEMINI_API_KEY` in the browser and sent direct requests to the Gemini endpoint. | Moved AI slide generation behind authenticated `POST /api/quiz/ai/slides` using the server-side `GEMINI_API_KEY`. |
| Public Profile Projection (`/server/controllers/authController.js`) | `getUserProfileById` returned full user documents including `telegramId` and `recentQuizSessions`. | Added `sanitizePublicUser` and `sanitizeSelfUser` projections stripping sensitive/internal fields from API responses. |
| Persistent Anti-Farm Field (`/server/db/User/User.js`) | `recentQuizSessions` was missing from the Mongoose schema, causing MongoDB writes for duplicate-XP protection to be ignored. | Added `recentQuizSessions: { type: [String], default: [] }` to `User` schema. |
| Octagon Battle Integrity (`/server/socket/octagonSocket.js`, `/src/pages/oktagon/OctagonBattle.jsx`) | `octagon:submit_answer` did not verify socket ownership in the battle room, did not block duplicate submissions, trusted unbounded `timeRemaining`, trusted client-supplied `user.id` for DB XP updates, and lacked timer guards on forfeit/unmount. | Bound DB XP updates strictly to authenticated `socket.userId`, rejected answers from non-member sockets, blocked duplicate answers per question, clamped `timeRemaining` and `answerIndex`, and guarded/cleared all server & client timers. |
| Media URL Validation (`/server/utils/safeUrl.js`, `/server/controllers/authController.js`, `/src/pages/profil/profil.jsx`) | `profilePic` and `readingBook.img` accepted arbitrary URL schemes (including `javascript:` and non-image `data:` payloads). | Added `sanitizeMediaUrl` and tightened `formatAvatarUrl` to allow only `http://`, `https://`, safe `/...` paths, and base64 raster image data URLs. |
| ObjectId & Error Hygiene (`/server/controllers/quizController.js`, `/server/controllers/authController.js`) | Malformed IDs triggered MongoDB `CastError` 500 responses, and auth 500 responses echoed raw `error.message` strings. | Added `isValidDbId` checks returning `404` on invalid IDs and replaced raw internal error strings with safe user-facing messages. |
| Visitor Session Tracking (`/server/middleware/visitorTracker.js`) | Only `Bearer` headers were checked, missing cookie-authenticated requests. | Switched to shared `extractRequestToken(req)` supporting both Bearer tokens and `hatify_token` cookies. |

## Safeguards Verified

- `authMiddleware` enforces signature verification (`JWT_SECRET`) and active user lookup on all protected quiz, AI, profile, and session management routes.
- `gameSocket` verifies session host ownership via authenticated `socket.userId` on all host actions (`host:join`, `host:start`, `host:next`, `host:end`, `host:toggle-lock`, `host:toggle-reactions`, `host:set-background`) and isolates unauthenticated players with per-player `playerToken` credentials.
- Duplicate code extracted cleanly (`tokenExtractor.js`, `escapeHtml.js`, `geminiClient.js`, `safeUrl.js`, `getStoredAuthUser` / `updateStoredAuthUserFields` in `authSession.js`), and unused stub files (`postController.js`, `postRoutes.js`, `postApi.js`, `JumanjiPlay copy.css`) and unused CSS/imports removed.
- Transitive dependency check (`bun audit`): `pptxgenjs` pulls `image-size@1.2.1` (transitive upstream advisory on malformed JXL/HEIF/ICNS buffers); client-side presentation export only embeds static curated/user-selected assets, not untrusted arbitrary images.

---

## PoC Verification

### 1. Telegram Registration OTP Bypass Blocked
1. **Scenario**: Send `POST /api/auth/telegram/register` omitting `token` (previously skipped OTP check) or passing an unverified/forged `token`.
2. **Command**:
   - `POST http://localhost:3000/api/auth/telegram/register` with `{ telegramId: "123456", firstName: "A", lastName: "B", studyPlace: "maktab", course: "10-sinf" }`
   - `POST http://localhost:3000/api/auth/telegram/register` with `token: "forged-token"`
3. **Observed Result**:
   - Missing `token` -> `HTTP 400`: `{ "success": false, "message": "Tasdiqlangan Telegram sessiya tokeni talab qilinadi." }`
   - Forged `token` -> `HTTP 400`: `{ "success": false, "message": "Tasdiqlangan va faol Telegram sessiyasi topilmadi." }`

### 2. Server-Side Slide AI Proxy & Key Isolation
1. **Scenario**: Attempt unauthenticated slide AI generation and verify built frontend assets contain no direct Gemini endpoint calls or API keys.
2. **Command**:
   - `POST http://localhost:3000/api/quiz/ai/slides` without auth credentials.
   - `grep -rn "generativelanguage\.googleapis\.com" dist/`
3. **Observed Result**:
   - Unauthenticated request -> `HTTP 401`.
   - Zero matches of `generativelanguage.googleapis.com` in built `dist/` bundle.

### 3. Invalid Session / Quiz Identifier Handling
1. **Scenario**: Request results for a malformed session ID (`not-an-objectid`).
2. **Command**: `GET http://localhost:3000/api/quiz/session/not-an-objectid/results`
3. **Observed Result**: `HTTP 404` `{ "error": "Sessiya topilmadi" }` (cleanly handled instead of `500 CastError`).

### 4. Octagon Socket Ownership & Score Clamping
1. **Scenario**: Match two sockets (`s1`, `s2`), then have an unrelated third socket (`s3`) emit `octagon:submit_answer` to their `roomId`, and have `s1` submit `timeRemaining: 99999` (above the 12s limit).
2. **Observed Result**:
   - Non-member socket `s3` rejected (`stranger_rejected: true`, opponent saw no answer event).
   - `s1` points clamped to max `220` (`100 + 12 * 10`) in `octagon:round_result` (`clamped_scores_ok: true 220 0`).
