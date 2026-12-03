export const OFFICIAL_SYSTEM_HOST_ID = "660000000000000000000001";

export const QUIZ_CATEGORIES = [
  "Matematika",
  "Tarix",
  "Ingliz tili",
  "IT",
  "Biologiya",
  "Mantiq",
  "Umumiy",
];

const OFFICIAL_SEED_DATA = [
  {
    _id: "660000000000000000000101",
    host: OFFICIAL_SYSTEM_HOST_ID,
    title: "Algebra va Mantiqiy Masalalar",
    description:
      "Tezkor hisoblash, tenglamalar va mantiqiy matematika bo'yicha saralangan savollar to'plami.",
    category: "Matematika",
    gameMode: "quiz",
    isOfficial: true,
    isPublic: true,
    playCount: 128,
    createdAt: new Date("2025-02-01T09:00:00Z"),
    questions: [
      {
        type: "quiz",
        text: "Agar 3x + 7 = 25 bo'lsa, x ning qiymati nechaga teng?",
        options: ["5", "6", "7", "8"],
        correctIndex: 1,
        timeLimit: 20,
        points: 100,
        explanation: "3x = 25 - 7 = 18, demak x = 18 / 3 = 6.",
      },
      {
        type: "quiz",
        text: "2, 6, 12, 20, 30, ... ketma-ketlikning keyingi hadi nechaga teng?",
        options: ["38", "40", "42", "44"],
        correctIndex: 2,
        timeLimit: 25,
        points: 100,
        explanation: "Farqlar +4, +6, +8, +10 va keyingisi +12: 30 + 12 = 42.",
      },
      {
        type: "quiz",
        text: "To'g'ri to'rtburchakning perimetri 36 sm, eni 7 sm bo'lsa, bo'yi necha sm?",
        options: ["11 sm", "12 sm", "14 sm", "22 sm"],
        correctIndex: 0,
        timeLimit: 20,
        points: 100,
        explanation: "P = 2(a + b) => a + 7 = 18 => a = 11 sm.",
      },
      {
        type: "quiz",
        text: "450 sonining 20 foizi nechaga teng?",
        options: ["75", "80", "90", "95"],
        correctIndex: 2,
        timeLimit: 15,
        points: 100,
        explanation: "450 * 0.20 = 90.",
      },
      {
        type: "quiz",
        text: "Uchburchakning ikkita ichki burchagi 48° va 67° bo'lsa, uchinchi burchagini toping.",
        options: ["55°", "65°", "75°", "85°"],
        correctIndex: 1,
        timeLimit: 20,
        points: 100,
        explanation: "180° - (48° + 67°) = 180° - 115° = 65°.",
      },
      {
        type: "quiz",
        text: "5 ta bir xil ruchka narxi 15 000 so'm bo'lsa, 8 ta shunday ruchka necha so'm turadi?",
        options: ["20 000", "22 500", "24 000", "25 000"],
        correctIndex: 2,
        timeLimit: 20,
        points: 100,
        explanation: "Bitta ruchka 3 000 so'm, 8 tasi 8 * 3 000 = 24 000 so'm.",
      },
    ],
  },
  {
    _id: "660000000000000000000102",
    host: OFFICIAL_SYSTEM_HOST_ID,
    title: "O'zbekiston Tarixi: Buyuk Allomalar",
    description:
      "Markaziy Osiyo uyg'onish davri, buyuk sarkardalar va ilmiy meros haqida sinov viktorinasi.",
    category: "Tarix",
    gameMode: "quiz",
    isOfficial: true,
    isPublic: true,
    playCount: 94,
    createdAt: new Date("2025-02-03T10:00:00Z"),
    questions: [
      {
        type: "quiz",
        text: "«Ziji jadidi Ko'ragoniy» astronomik asarining muallifi kim?",
        options: [
          "Abu Rayhon Beruniy",
          "Mirzo Ulug'bek",
          "Ahmad Farg'oniy",
          "Ali Qushchi",
        ],
        correctIndex: 1,
        timeLimit: 20,
        points: 100,
        explanation:
          "Samarqand rasadxonasida tuzilgan mashhur yulduzlar jadvali Mirzo Ulug'bekka tegishli.",
      },
      {
        type: "quiz",
        text: "Al-Xorazmiy qaysi fan tarmog'ining asoschisi sifatida dunyoga tanilgan?",
        options: ["Kimyo", "Algebra", "Botanika", "Geografiya"],
        correctIndex: 1,
        timeLimit: 15,
        points: 100,
        explanation:
          "«Al-jabr val-muqobala» asari nomidan Algebra atamasi kelib chiqqan.",
      },
      {
        type: "quiz",
        text: "Amir Temur davlati poytaxti qaysi shahar bo'lgan?",
        options: ["Buxoro", "Xiva", "Samarqand", "Toshkent"],
        correctIndex: 2,
        timeLimit: 15,
        points: 100,
        explanation:
          "1370-yilda Amir Temur Samarqandni markaziy poytaxt etib belgilagan.",
      },
      {
        type: "quiz",
        text: "Abu Ali ibn Sinoning tibbiyotga oid mashhur 5 jildlik asari qaysi?",
        options: [
          "Tib qonunlari",
          "Qutadg'u bilig",
          "Devonu lug'otit turk",
          "Xamsa",
        ],
        correctIndex: 0,
        timeLimit: 20,
        points: 100,
        explanation:
          "«Al-Qonun fit-tibb» (Tib qonunlari) asrlar davomida Yevropa va Sharqda darslik bo'lgan.",
      },
      {
        type: "quiz",
        text: "«Xamsa» beshligini turkiy tilda birinchi bo'lib kim yaratgan?",
        options: [
          "Zahiriddin Muhammad Bobur",
          "Alisher Navoiy",
          "Lutfiy",
          "Nizomiy Ganjaviy",
        ],
        correctIndex: 1,
        timeLimit: 20,
        points: 100,
        explanation:
          "Alisher Navoiy 1483–1485-yillarda turkiy tilda ilk bor «Xamsa»ni yozgan.",
      },
      {
        type: "quiz",
        text: "Abu Rayhon Beruniy 11-asrda qaysi qit'aning mavjudligini ilmiy taxmin qilgan?",
        options: ["Avstraliya", "Antarktida", "Amerika", "Yevropa"],
        correctIndex: 2,
        timeLimit: 25,
        points: 100,
        explanation:
          "Beruniy «Hindiston» va «Geodeziya» asarlarida g'arbiy yarimsharda quruqlik borligini asoslagan.",
      },
    ],
  },
  {
    _id: "660000000000000000000103",
    host: OFFICIAL_SYSTEM_HOST_ID,
    title: "English Grammar & Vocabulary Pro",
    description:
      "Ingliz tili zamonlari, artikllar va kundalik iboralarni mustahkamlash uchun jonli test.",
    category: "Ingliz tili",
    gameMode: "quiz",
    isOfficial: true,
    isPublic: true,
    playCount: 152,
    createdAt: new Date("2025-02-05T11:00:00Z"),
    questions: [
      {
        type: "quiz",
        text: "To'g'ri shaklni tanlang: She ___ to school every morning.",
        options: ["go", "goes", "going", "is go"],
        correctIndex: 1,
        timeLimit: 15,
        points: 100,
        explanation:
          "Present Simple da 'she' bilan fe'lga -es qo'shiladi: goes.",
      },
      {
        type: "quiz",
        text: "Bo'sh joyni to'ldiring: I have been living in Tashkent ___ 2021.",
        options: ["for", "since", "during", "from"],
        correctIndex: 1,
        timeLimit: 20,
        points: 100,
        explanation:
          "Aniq boshlanish vaqti (2021) bilan 'since' ishlatiladi.",
      },
      {
        type: "quiz",
        text: "'Generous' so'zining antonimi (qarama-qarshi ma'nosi) qaysi?",
        options: ["Kind", "Brave", "Stingy", "Polite"],
        correctIndex: 2,
        timeLimit: 20,
        points: 100,
        explanation: "'Generous' — saxiy, 'Stingy' — xasis degan ma'noni anglatadi.",
      },
      {
        type: "quiz",
        text: "Qaysi gap grammatik jihatdan to'g'ri?",
        options: [
          "If it will rain, we stay home.",
          "If it rains, we will stay home.",
          "If it rained, we will stay home.",
          "If it rain, we stay home.",
        ],
        correctIndex: 1,
        timeLimit: 25,
        points: 100,
        explanation:
          "First Conditional tuzilmasi: If + Present Simple, will + V1.",
      },
      {
        type: "quiz",
        text: "To'g'ri artiklni tanlang: He is ___ honest teacher.",
        options: ["a", "an", "the", "artiklsiz"],
        correctIndex: 1,
        timeLimit: 15,
        points: 100,
        explanation:
          "'honest' so'zida 'h' o'qilmaydi va unli tovush bilan boshlanadi, shu sabab 'an' qo'yiladi.",
      },
      {
        type: "quiz",
        text: "'Break a leg' idiomasi qanday ma'noda ishlatiladi?",
        options: [
          "Omad tilash",
          "Shoshilish",
          "Jahli chiqish",
          "Sirni ochish",
        ],
        correctIndex: 0,
        timeLimit: 20,
        points: 100,
        explanation:
          "Teatr va nutqlardan oldin 'Break a leg!' iborasi 'Omad!' ma'nosida aytiladi.",
      },
    ],
  },
  {
    _id: "660000000000000000000104",
    host: OFFICIAL_SYSTEM_HOST_ID,
    title: "IT va Dasturlash Asoslari",
    description:
      "Web texnologiyalari, algoritmlar va kompyuter savodxonligi bo'yicha aralash viktorina.",
    category: "IT",
    gameMode: "mixed",
    isOfficial: true,
    isPublic: true,
    playCount: 113,
    createdAt: new Date("2025-02-07T12:00:00Z"),
    questions: [
      {
        type: "quiz",
        text: "HTTP qisqartmasining to'liq yoyilmasi qaysi?",
        options: [
          "HyperText Transfer Protocol",
          "High Transmission Text Program",
          "Hyperlink Terminal Transport",
          "Host Transfer Type Process",
        ],
        correctIndex: 0,
        timeLimit: 20,
        points: 100,
        explanation:
          "HTTP — HyperText Transfer Protocol, web-sahifalarni uzatish protokoli.",
      },
      {
        type: "true_false",
        text: "1 bayt aniq 8 ta bitdan tashkil topgan.",
        options: ["To'g'ri", "Noto'g'ri"],
        correctIndex: 0,
        timeLimit: 15,
        points: 100,
        explanation: "Zamonaviy kompyuter arxitekturasida 1 byte = 8 bit.",
      },
      {
        type: "quiz",
        text: "JavaScript dasturlash tilida o'zgarmas qiymat e'lon qilish uchun qaysi kalit so'z ishlatiladi?",
        options: ["var", "let", "const", "static"],
        correctIndex: 2,
        timeLimit: 15,
        points: 100,
        explanation: "'const' qayta tayinlab bo'lmaydigan bog'lanish yaratadi.",
      },
      {
        type: "true_false",
        text: "HTML dasturlash tili bo'lib, unda sikl va shart operatorlarini to'g'ridan-to'g'ri yozish mumkin.",
        options: ["To'g'ri", "Noto'g'ri"],
        correctIndex: 1,
        timeLimit: 15,
        points: 100,
        explanation:
          "HTML — dasturlash tili emas, balki belgilash tili (HyperText Markup Language).",
      },
      {
        type: "quiz",
        text: "Tartiblangan massivda Binary Search algoritmining vaqt murakkabligi qanday?",
        options: ["O(n)", "O(n²)", "O(log n)", "O(1)"],
        correctIndex: 2,
        timeLimit: 20,
        points: 100,
        explanation:
          "Har qadamda qidiruv diapazoni ikkiga bo'lingani uchun O(log n) bo'ladi.",
      },
      {
        type: "quiz",
        text: "Git da lokal o'zgarishlarni masofaviy omborga yuborish buyrug'i qaysi?",
        options: ["git pull", "git clone", "git push", "git merge"],
        correctIndex: 2,
        timeLimit: 15,
        points: 100,
        explanation: "git push lokal commitlarni remote repository ga jo'natadi.",
      },
    ],
  },
  {
    _id: "660000000000000000000105",
    host: OFFICIAL_SYSTEM_HOST_ID,
    title: "Biologiya: To'g'ri yoki Noto'g'ri?",
    description:
      "Tabiat, tirik organizmlar va inson tanasi haqidagi qiziqarli faktlarni tezda tekshiring.",
    category: "Biologiya",
    gameMode: "true_false",
    isOfficial: true,
    isPublic: true,
    playCount: 79,
    createdAt: new Date("2025-02-09T14:00:00Z"),
    questions: [
      {
        type: "true_false",
        text: "Inson tanasidagi eng katta a'zo — teri hisoblanadi.",
        options: ["To'g'ri", "Noto'g'ri"],
        correctIndex: 0,
        timeLimit: 15,
        points: 100,
        explanation: "Teri umumiy maydoni va vazni bo'yicha eng katta tashqi a'zodir.",
      },
      {
        type: "true_false",
        text: "O'simliklarda fotosintez jarayoni faqat tunda sodir bo'ladi.",
        options: ["To'g'ri", "Noto'g'ri"],
        correctIndex: 1,
        timeLimit: 15,
        points: 100,
        explanation: "Fotosintezning yorug'lik bosqichi quyosh nuri ostida kechadi.",
      },
      {
        type: "true_false",
        text: "DNK molekulasi qo'sh spiral shakliga ega.",
        options: ["To'g'ri", "Noto'g'ri"],
        correctIndex: 0,
        timeLimit: 15,
        points: 100,
        explanation:
          "DNK tuzilmasi 1953-yilda Uotson va Krik tomonidan qo'sh spiral sifatida ta'riflangan.",
      },
      {
        type: "true_false",
        text: "Voyaga yetgan odamda jami 400 dan ortiq suyak bo'ladi.",
        options: ["To'g'ri", "Noto'g'ri"],
        correctIndex: 1,
        timeLimit: 15,
        points: 100,
        explanation: "Voyaga yetgan inson skeletida taxminan 206 ta suyak bor.",
      },
      {
        type: "true_false",
        text: "Qondagi kislorodni tana hujayralariga eritrotsitlar (qizil qon tanachalari) tashiydi.",
        options: ["To'g'ri", "Noto'g'ri"],
        correctIndex: 0,
        timeLimit: 15,
        points: 100,
        explanation:
          "Eritrotsitlar tarkibidagi gemoglobin kislorodni bog'lab to'qimalarga yetkazadi.",
      },
      {
        type: "true_false",
        text: "Inson yuragi to'rtta bo'lmadan (2 bo'lmacha va 2 qorincha) iborat.",
        options: ["To'g'ri", "Noto'g'ri"],
        correctIndex: 0,
        timeLimit: 15,
        points: 100,
        explanation: "Sutemizuvchilar va inson yuragi 4 kamerali tuzilishga ega.",
      },
    ],
  },
  {
    _id: "660000000000000000000106",
    host: OFFICIAL_SYSTEM_HOST_ID,
    title: "Tezkor Mantiq va Dunyo Faktlari",
    description:
      "Sinfda yoki do'stlar davrasida kayfiyatni ko'taradigan tezkor mantiqiy To'g'ri/Noto'g'ri o'yini.",
    category: "Mantiq",
    gameMode: "true_false",
    isOfficial: true,
    isPublic: true,
    playCount: 141,
    createdAt: new Date("2025-02-11T16:00:00Z"),
    questions: [
      {
        type: "true_false",
        text: "Quyosh tizimidagi eng katta sayyora — Yupiterdir.",
        options: ["To'g'ri", "Noto'g'ri"],
        correctIndex: 0,
        timeLimit: 15,
        points: 100,
        explanation: "Yupiter hajmi va massasi bo'yicha eng ulkan sayyora.",
      },
      {
        type: "true_false",
        text: "1 kilogramm temir 1 kilogramm paxtadan og'irroq.",
        options: ["To'g'ri", "Noto'g'ri"],
        correctIndex: 1,
        timeLimit: 15,
        points: 100,
        explanation: "Ikkalasining ham massasi teng — 1 kilogramm.",
      },
      {
        type: "true_false",
        text: "Toshkent metrosi Markaziy Osiyoda ochilgan birinchi metropolitendir.",
        options: ["To'g'ri", "Noto'g'ri"],
        correctIndex: 0,
        timeLimit: 15,
        points: 100,
        explanation: "Toshkent metropoliteni 1977-yil 6-noyabrda ishga tushirilgan.",
      },
      {
        type: "true_false",
        text: "Suv dengiz sathida 80°C haroratda qaynaydi.",
        options: ["To'g'ri", "Noto'g'ri"],
        correctIndex: 1,
        timeLimit: 15,
        points: 100,
        explanation: "Normal atmosfera bosimida toza suv 100°C da qaynaydi.",
      },
      {
        type: "true_false",
        text: "Shaxmat taxtasida jami 64 ta katakcha mavjud.",
        options: ["To'g'ri", "Noto'g'ri"],
        correctIndex: 0,
        timeLimit: 15,
        points: 100,
        explanation: "8x8 o'lchamdagi taxtada 32 ta oq va 32 ta qora katak bor.",
      },
      {
        type: "true_false",
        text: "Kabisa yilida fevral oyi 28 kundan iborat bo'ladi.",
        options: ["To'g'ri", "Noto'g'ri"],
        correctIndex: 1,
        timeLimit: 15,
        points: 100,
        explanation: "Kabisa yilida fevral oyida 29 kun bo'ladi.",
      },
    ],
  },
];

const officialPlayCountsMemory = new Map(
  OFFICIAL_SEED_DATA.map((q) => [q._id, q.playCount]),
);

const officialById = new Map(OFFICIAL_SEED_DATA.map((q) => [q._id, q]));

export const OFFICIAL_QUIZZES = OFFICIAL_SEED_DATA;

export function isOfficialQuizId(id) {
  return Boolean(id && officialById.has(String(id)));
}

export function findOfficialQuizById(id) {
  const base = officialById.get(String(id));
  if (!base) return null;
  return {
    ...base,
    questionCount: base.questions.length,
    playCount: officialPlayCountsMemory.get(base._id) ?? base.playCount,
    questions: base.questions.map((q, idx) => ({
      ...q,
      _id: `${base._id}_q${idx + 1}`,
    })),
  };
}

export function incrementOfficialMemoryPlayCount(id) {
  const key = String(id);
  if (!officialById.has(key)) return;
  const current =
    officialPlayCountsMemory.get(key) ?? officialById.get(key).playCount ?? 0;
  officialPlayCountsMemory.set(key, current + 1);
}

export function listOfficialQuizSummaries() {
  return OFFICIAL_SEED_DATA.map(({ questions, ...rest }) => ({
    ...rest,
    questionCount: questions.length,
    playCount: officialPlayCountsMemory.get(rest._id) ?? rest.playCount,
    author: {
      name: "Hatify",
      username: "hatify",
    },
  }));
}

let officialSyncPromise = null;
let lastOfficialSyncAt = 0;

export async function ensureAllOfficialQuizzesInDb(QuizGame) {
  const now = Date.now();
  if (officialSyncPromise) return officialSyncPromise;
  if (now - lastOfficialSyncAt < 5 * 60 * 1000) return;

  officialSyncPromise = (async () => {
    try {
      const ids = OFFICIAL_SEED_DATA.map((q) => q._id);
      const existing = await QuizGame.find({ _id: { $in: ids } })
        .select("_id")
        .lean();
      const existingSet = new Set(existing.map((item) => String(item._id)));

      const missing = OFFICIAL_SEED_DATA.filter(
        (item) => !existingSet.has(item._id),
      );
      if (missing.length > 0) {
        await Promise.all(
          missing.map((item) =>
            QuizGame.findOneAndUpdate(
              { _id: item._id },
              {
                $setOnInsert: {
                  ...item,
                  questionCount: item.questions.length,
                },
              },
              { upsert: true, setDefaultsOnInsert: true },
            ),
          ),
        );
      }
      lastOfficialSyncAt = Date.now();
    } finally {
      officialSyncPromise = null;
    }
  })();

  return officialSyncPromise;
}

export async function ensureOfficialQuizInDb(QuizGame, quizId) {
  const item = officialById.get(String(quizId));
  if (!item) return null;
  return QuizGame.findOneAndUpdate(
    { _id: item._id },
    {
      $setOnInsert: {
        ...item,
        questionCount: item.questions.length,
      },
    },
    { upsert: true, returnDocument: "after", setDefaultsOnInsert: true },
  );
}
