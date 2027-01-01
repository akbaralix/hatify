/**
 * Production build.
 *
 * Root `.env` server uchun `NODE_ENV=development` ni o'z ichiga olishi mumkin. Vite uni o'qib,
 * build vaqtida React'ning development versiyasini (jsxDEV, qo'shimcha tekshiruvlar) yig'ib
 * yuboradi. NODE_ENV ni Vite ishga tushishidan OLDIN o'rnatsak, `.env` dagi qiymat e'tiborga olinmaydi.
 */
process.env.NODE_ENV = "production";

const { build } = await import("vite");
await build();

const { writeSeoPages } = await import("./seoPages.mjs");
await writeSeoPages("dist");

const { writeServiceWorker } = await import("./buildServiceWorker.mjs");
await writeServiceWorker("dist");
