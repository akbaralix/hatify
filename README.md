# Hatify

Jonli viktorinalar, AI yordamida test/slayd yaratish va intellektual o'yinlar platformasi.

## Tuzilma

| Papka | Tavsif |
| --- | --- |
| `src/` | React 19 + Vite frontend (sahifalar `React.lazy` orqali bo'lib yuklanadi) |
| `src/components/` | Umumiy UI: `ErrorBoundary`, `PageLoader` (skelet), `EmptyState`, `ModalOverlay`, `ProtectedRoute` |
| `src/hooks/` | `useAuthToken`, `useAuthUser`, `usePresenceSocket`, `usePageMeta`, `useTelegramWebApp`, `useTelegramBackGuard` |
| `server/` | Express 5 + Socket.IO + MongoDB (DB yo'q bo'lsa in-memory zaxira rejimi) |
| `server/middleware/` | Auth, rate limit, xavfsizlik sarlavhalari, markazlashgan xato ishlovchi |

## Ishga tushirish

```bash
cp .env.example .env        # qiymatlarni to'ldiring
npm install
npm --prefix server install

npm --prefix server run dev  # API: http://localhost:3001
npm run dev                  # Frontend: http://localhost:3000 (/api va /socket.io proksi qilinadi)
```

## Buyruqlar

| Buyruq | Vazifasi |
| --- | --- |
| `npm run build` | Production build (`.env` dagi `NODE_ENV` dan qat'i nazar React production rejimida yig'iladi) |
| `npm start` | Serverni ishga tushirish (`dist/` ni ham beradi) |
| `npm test` | Unit testlar (`node --test`) |
| `npm run lint` | `oxlint` tekshiruvi |
