const numbered = (count, unit) => Array.from({ length: count }, (_, i) => `${i + 1}-${unit}`);

/**
 * Foydalanuvchi roli va uning sinfi, kursi yoki (ustozda) dars beradigan joyi: ro'yxatdan o'tish va profil uchun yagona manba.
 * Qiymatlar serverdagi STUDY_PLACES va STUDY_COURSES (server/config/constants.js) bilan bir xil.
 */
export const STUDY_ROLES = [
  {
    value: "ustoz",
    label: "O'qituvchi",
    profileLabel: "Ustoz",
    courseLabel: "Dars beradigan joy",
    courseQuestion: "Qayerda dars berasiz?",
    courses: ["Maktab", "Institut", "Maktab va institut"],
  },
  {
    value: "maktab",
    label: "O'quvchi",
    profileLabel: "Maktab o'quvchisi",
    courseLabel: "Sinf",
    courseQuestion: "Nechanchi sinfda o'qiysiz?",
    courses: numbered(11, "sinf"),
  },
  {
    value: "institut",
    label: "Talaba",
    profileLabel: "Institut talabasi",
    courseLabel: "Kurs",
    courseQuestion: "Nechanchi kursda o'qiysiz?",
    courses: numbered(6, "kurs"),
  },
];

export const findStudyRole = (value) => STUDY_ROLES.find((role) => role.value === value) || null;

/** Hatify to'plami foydalanuvchiga mos ochilishi uchun boshlang'ich filtr: { level, grade }. */
export function libraryDefaultsFor(user) {
  const { studyPlace, course = "" } = user || {};
  if (studyPlace === "ustoz") {
    return { level: { Maktab: "maktab", Institut: "institut" }[course] || "", grade: "" };
  }
  if (studyPlace === "maktab") return { level: "maktab", grade: /^(\d+)-sinf$/.exec(course)?.[1] || "" };
  return { level: studyPlace === "institut" ? "institut" : "", grade: "" };
}
