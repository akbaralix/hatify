/**
 * Sinf (auditoriya) rejimi: o'qituvchi darsda AI ustozni yoqadi, ustoz butun auditoriyaga dars
 * o'tadi, oxirida 3-4 talaba bilan navbatma-navbat savol-javob qiladi va har biriga alohida baho
 * qo'yiladi. Yangi darslarning hammasi shunday; "individual" — faqat avval yaratilgan shaxsiy darslar.
 */

export const TUTOR_AUDIENCES = Object.freeze(["individual", "class"]);

export const CLASS_MAX_STUDENTS = 4;
export const CLASS_QUESTIONS_PER_STUDENT = 2;
export const CLASS_NAME_MAX = 60;

export const isClassSession = (session) => session?.audience === "class";

/**
 * Savollar havzasiga qarab: nechta talaba, har biriga nechta savol. Bir savol ikki talabaga
 * berilmaydi (keyingisi oldingi javobni eshitgan bo'ladi), shuning uchun havza yetmasa avval
 * talabaga beriladigan savollar soni 1 taga tushadi, so'ng talabalar soni kamayadi.
 */
export function classExamPlan(poolSize) {
  const pool = Math.max(0, Math.floor(Number(poolSize) || 0));
  const perStudent = pool >= CLASS_QUESTIONS_PER_STUDENT * 3 ? CLASS_QUESTIONS_PER_STUDENT : 1;
  const students = Math.max(0, Math.min(CLASS_MAX_STUDENTS, Math.floor(pool / perStudent)));
  return { students, perStudent, total: students * perStudent };
}

/** Talaba ismi: bo'shliqlar yig'iladi, uzunlik cheklanadi. */
export function cleanStudentName(value) {
  return String(value ?? "")
    .replace(/[\u0000-\u001f<>[\]{}]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, CLASS_NAME_MAX);
}

/** Ismlarni solishtirish uchun kalit ("ali", "Ali " → bir xil talaba). */
export const studentKey = (name) => cleanStudentName(name).toLocaleLowerCase("uz");
