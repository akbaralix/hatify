import { factQuizzes } from "./facts.js";
import { flagQuizzes } from "./flags.js";
import { instituteQuizzes } from "./institute.js";
import { languageQuizzes } from "./languages.js";
import { mathQuizzes } from "./math.js";
import { scienceQuizzes } from "./science.js";

/** Hatify to'plamidagi hamma viktorinalar (bazaga server/library/seed.js yuklaydi). */
export const buildLibrary = () => [
  ...mathQuizzes(),
  ...scienceQuizzes(),
  ...languageQuizzes(),
  ...factQuizzes(),
  ...flagQuizzes(),
  ...instituteQuizzes(),
];
