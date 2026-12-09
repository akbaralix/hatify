const LEVELS = [
  [50000, "Eplab bo'mayabdi 😎"],
  [15000, "Grandmaster 🏆"],
  [10000, "Akademik 🎓"],
  [6000, "Master 🌟"],
  [3000, "Bilimdon ⚡"],
  [1000, "Izlanuvchi 🔍"],
  [300, "Harakatdagi 🚀"],
];

export const calculateLevel = (xp = 0) =>
  LEVELS.find(([min]) => xp >= min)?.[1] || "Boshlovchi 🌱";
