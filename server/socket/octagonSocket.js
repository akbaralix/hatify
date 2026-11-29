import mongoose from "mongoose";
import User from "../db/User/User.js";
import { isDbConnected } from "../db/db.js";
import { findMemoryUserById } from "../db/memoryStore.js";
import { getBattleQuestions } from "./octagonQuestions.js";

function sanitizeProfilePic(url) {
  if (typeof url !== "string") return "";
  const trimmed = url.trim().slice(0, 500);
  if (!trimmed) return "";
  if (trimmed.startsWith("https://") || trimmed.startsWith("http://") || trimmed.startsWith("/")) {
    return trimmed;
  }
  return "";
}

async function resolveAuthenticatedPlayerProfile(userId, fallbackUser = {}) {
  const safeFallback = {
    id: userId || "",
    name: `${String(fallbackUser?.firstName || fallbackUser?.name || "O'yinchi").slice(0, 40)} ${String(fallbackUser?.lastName || "").slice(0, 40)}`.trim() || "O'yinchi",
    profilePic: sanitizeProfilePic(fallbackUser?.profilePic),
    xp: Math.max(0, Number(fallbackUser?.xp) || 0),
  };

  if (!userId) return safeFallback;

  try {
    let dbUser = null;
    if (!isDbConnected()) {
      dbUser = findMemoryUserById(userId);
    } else if (mongoose.Types.ObjectId.isValid(userId)) {
      dbUser = await User.findById(userId).select("firstName lastName profilePic xp").lean();
    }
    if (!dbUser) return safeFallback;

    const fullName = `${dbUser.firstName || ""} ${dbUser.lastName || ""}`.trim();
    return {
      id: String(userId),
      name: fullName || safeFallback.name,
      profilePic: sanitizeProfilePic(dbUser.profilePic) || safeFallback.profilePic,
      xp: Math.max(0, Number(dbUser.xp) || 0),
    };
  } catch {
    return safeFallback;
  }
}

async function updateUserBattleStats(userId, xpDelta, solvedInc = 0) {
  if (!userId) return null;
  const safeDelta = Number.isFinite(Number(xpDelta)) ? Number(xpDelta) : 0;
  const safeSolved = Math.max(0, Math.floor(Number(solvedInc) || 0));

  if (!isDbConnected()) {
    const memUser = findMemoryUserById(userId);
    if (!memUser) return null;
    memUser.xp = Math.max(0, (Number(memUser.xp) || 0) + safeDelta);
    if (safeSolved > 0) {
      memUser.solvedQuizzes = (Number(memUser.solvedQuizzes) || 0) + safeSolved;
    }
    return memUser.xp;
  }

  if (!mongoose.Types.ObjectId.isValid(userId)) {
    return null;
  }

  try {
    const user = await User.findById(userId);
    if (!user) return null;
    user.xp = Math.max(0, (Number(user.xp) || 0) + safeDelta);
    if (safeSolved > 0) {
      user.solvedQuizzes = (Number(user.solvedQuizzes) || 0) + safeSolved;
    }
    await user.save();
    return user.xp;
  } catch (err) {
    console.error("[Octagon] Failed to update user battle stats:", err?.message || err);
    return null;
  }
}

const queues = {
  "matematika:oson": [],
  "matematika:qiyin": [],
  "matematika:murakkab": [],
  tarix: [],
  "ingliz-tili": [],
};

const activeBattles = new Map();

function getXpChanges(difficulty = "oson") {
  switch (difficulty) {
    case "murakkab":
      return { win: 60, lose: -40, draw: 20 };
    case "qiyin":
      return { win: 40, lose: -25, draw: 15 };
    case "oson":
    default:
      return { win: 30, lose: -15, draw: 10 };
  }
}

const BOT_NAMES = [
  { name: "Jasur_Pro" },
  { name: "Madina_Smart" },
  { name: "Bobur_Math" },
  { name: "Nilufar_Star" },
  { name: "Temur_Master" },
];

function clearBattleTimers(battle) {
  if (!battle) return;
  clearTimeout(battle.roundTimer);
  clearTimeout(battle.startTimer);
  clearTimeout(battle.transitionTimer);
  clearTimeout(battle.botAnswerTimer);
  battle.roundTimer = null;
  battle.startTimer = null;
  battle.transitionTimer = null;
  battle.botAnswerTimer = null;
}

export function initOctagonSocket(io) {
  io.on("connection", (socket) => {
    // 1. Matchmaking Queuega qo'shilish
    socket.on("octagon:join_queue", async (payload) => {
      try {
        const safePayload =
          payload && typeof payload === "object" ? payload : {};
        const {
          category = "matematika",
          difficulty = "oson",
          user = {},
        } = safePayload;

        const catKey = normalizeCategory(category);
        const diffKey =
          catKey === "matematika" &&
          ["oson", "qiyin", "murakkab"].includes(difficulty)
            ? difficulty
            : "oson";
        const qKey = catKey === "matematika" ? `matematika:${diffKey}` : catKey;

        if (!queues[qKey]) queues[qKey] = [];

        // Agar bu socket allaqachon faol jangda bo'lsa, qayta navbatga qo'shmaslik
        for (const active of activeBattles.values()) {
          if (
            active.status === "active" &&
            (active.player1.socketId === socket.id ||
              active.player2.socketId === socket.id)
          ) {
            return;
          }
        }

        // Foydalanuvchini mavjud navbatlardan tozalash
        removeFromQueue(socket.id);

        const authUserId = socket.userId ? String(socket.userId) : null;
        if (authUserId) {
          removeUserFromQueue(authUserId);
        }

        const userId = authUserId || socket.id;
        const resolvedProfile = await resolveAuthenticatedPlayerProfile(
          authUserId,
          user && typeof user === "object" ? user : {},
        );

        // Agar async profil yuklash vaqtida socket uzilib qolgan bo'lsa
        if (!socket.connected) return;

        const queueEntry = {
          socketId: socket.id,
          socket,
          userId,
          authUserId,
          user: {
            id: userId,
            name: resolvedProfile.name,
            profilePic: resolvedProfile.profilePic,
            xp: resolvedProfile.xp,
          },
          category: catKey,
          difficulty: diffKey,
          joinedAt: Date.now(),
        };

        // Navbatda boshqa o'yinchi bormi?
        let opponentEntry = null;
        const skippedSameUser = [];

        while (queues[qKey].length > 0) {
          const candidate = queues[qKey].shift();

          const isDisconnected = !candidate.socket?.connected;
          const isSameSocket = candidate.socketId === socket.id;
          const isSameAuthUser = Boolean(
            authUserId &&
              candidate.authUserId &&
              candidate.authUserId === authUserId,
          );

          if (isDisconnected || isSameSocket) {
            clearTimeout(candidate.botTimeout);
            continue;
          }

          if (isSameAuthUser) {
            skippedSameUser.push(candidate);
            continue;
          }

          clearTimeout(candidate.botTimeout);
          opponentEntry = candidate;
          break;
        }

        if (skippedSameUser.length > 0) {
          queues[qKey].unshift(...skippedSameUser);
        }

        if (opponentEntry) {
          startBattle(io, catKey, queueEntry, opponentEntry, false, diffKey);
        } else {
          queues[qKey].push(queueEntry);
          socket.emit("octagon:queue_waiting", {
            category: catKey,
            difficulty: diffKey,
            queueTime: 0,
          });

          queueEntry.botTimeout = setTimeout(() => {
            const idx = queues[qKey].indexOf(queueEntry);
            if (idx !== -1 && queueEntry.socket?.connected) {
              queues[qKey].splice(idx, 1);
              const botData = createBotOpponent();
              startBattle(io, catKey, queueEntry, botData, true, diffKey);
            } else if (idx !== -1) {
              queues[qKey].splice(idx, 1);
            }
          }, 25000);
        }
      } catch (err) {
        console.error("[Octagon] join_queue error:", err?.message || err);
      }
    });

    // 2. Navbatdan chiqish
    socket.on("octagon:leave_queue", () => {
      removeFromQueue(socket.id);
      socket.emit("octagon:queue_left");
    });

    // 3. Savolga javob yuborish
    socket.on("octagon:submit_answer", (payload) => {
      try {
        if (!payload || typeof payload !== "object") return;
        const { roomId, questionIndex, answerIndex, timeRemaining = 0 } = payload;

        if (typeof roomId !== "string" || !Number.isInteger(questionIndex)) {
          return;
        }

        const battle = activeBattles.get(roomId);
        if (!battle || battle.status !== "active") return;
        if (battle.currentQuestionIndex !== questionIndex) return;

        let playerKey = null;
        if (battle.player1.socketId === socket.id) {
          playerKey = "player1";
        } else if (
          !battle.player2.isBot &&
          battle.player2.socketId === socket.id
        ) {
          playerKey = "player2";
        }
        if (!playerKey) return;

        // Bir savolga ikki marta javob yuborishni bloklash
        if (battle[playerKey].currentAnswer !== null) return;

        const currentQ = battle.questions[questionIndex];
        if (!currentQ) return;

        const parsedAnswer = Number(answerIndex);
        const optionsCount = Array.isArray(currentQ.options)
          ? currentQ.options.length
          : 4;
        const safeAnswerIndex =
          Number.isInteger(parsedAnswer) &&
          (parsedAnswer === -1 ||
            (parsedAnswer >= 0 && parsedAnswer < optionsCount))
            ? parsedAnswer
            : -1;

        const timeLimit = currentQ.timeLimit || 12;
        const elapsedSec = battle.questionStartedAt
          ? (Date.now() - battle.questionStartedAt) / 1000
          : timeLimit;
        const serverRemaining = Math.max(
          0,
          Math.min(timeLimit, Math.round(timeLimit - elapsedSec)),
        );

        const rawTime = Number(timeRemaining);
        const clientRemaining = Number.isFinite(rawTime)
          ? Math.min(timeLimit, Math.max(0, Math.round(rawTime)))
          : serverRemaining;

        // Server vaqtidan 1 soniyadan ortiq oshib ketmasligi kerak (anti-cheat)
        const safeTimeRemaining = Math.min(clientRemaining, serverRemaining + 1, timeLimit);

        const isCorrect =
          safeAnswerIndex >= 0 && currentQ.correctIndex === safeAnswerIndex;

        const points = isCorrect ? 100 + safeTimeRemaining * 10 : 0;

        battle[playerKey].answers[questionIndex] = {
          questionIndex,
          answerIndex: safeAnswerIndex,
          isCorrect,
          points,
          timeRemaining: safeTimeRemaining,
        };
        battle[playerKey].score += points;
        battle[playerKey].currentAnswer = safeAnswerIndex;

        const opponentKey = playerKey === "player1" ? "player2" : "player1";
        if (!battle[opponentKey].isBot) {
          io.to(battle[opponentKey].socketId).emit(
            "octagon:opponent_answered",
            {
              questionIndex,
              hasAnswered: true,
            },
          );
        }

        checkRoundEnd(io, battle);
      } catch (err) {
        console.error("[Octagon] submit_answer error:", err?.message || err);
      }
    });

    // 4. Uzilish holati (Disconnect)
    socket.on("disconnect", () => {
      removeFromQueue(socket.id);

      for (const battle of activeBattles.values()) {
        if (battle.status === "active") {
          if (
            battle.player1.socketId === socket.id ||
            battle.player2.socketId === socket.id
          ) {
            handlePlayerForfeit(io, battle, socket.id);
            break;
          }
        }
      }
    });
  });
}

function normalizeCategory(cat) {
  if (typeof cat !== "string" || !cat) return "matematika";
  const lower = cat.toLowerCase();
  if (lower.includes("ingliz") || lower.includes("english"))
    return "ingliz-tili";
  if (lower.includes("tarix") || lower.includes("history")) return "tarix";
  return "matematika";
}

function removeFromQueue(socketId) {
  for (const cat of Object.keys(queues)) {
    for (let i = queues[cat].length - 1; i >= 0; i--) {
      if (queues[cat][i].socketId === socketId) {
        clearTimeout(queues[cat][i].botTimeout);
        queues[cat].splice(i, 1);
      }
    }
  }
}

function removeUserFromQueue(authUserId) {
  if (!authUserId) return;
  for (const cat of Object.keys(queues)) {
    for (let i = queues[cat].length - 1; i >= 0; i--) {
      if (queues[cat][i].authUserId === authUserId) {
        clearTimeout(queues[cat][i].botTimeout);
        queues[cat].splice(i, 1);
      }
    }
  }
}

function createBotOpponent() {
  const template = BOT_NAMES[Math.floor(Math.random() * BOT_NAMES.length)];
  const botId = `bot_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  return {
    socketId: botId,
    isBot: true,
    user: {
      id: botId,
      name: template.name,
      profilePic: "",
      xp: Math.floor(Math.random() * 400) + 150,
    },
  };
}

// Jangni boshlash
function startBattle(
  io,
  category,
  player1,
  player2,
  isBotBattle = false,
  difficulty = "oson",
) {
  const roomId = `battle_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const questions = getBattleQuestions(category, 10, difficulty);

  const battle = {
    roomId,
    category,
    difficulty,
    questions,
    currentQuestionIndex: 0,
    questionStartedAt: 0,
    status: "active",
    roundEnded: false,
    player1: {
      socketId: player1.socketId,
      userId: player1.authUserId || null,
      user: player1.user,
      score: 0,
      answers: [],
      currentAnswer: null,
      isBot: false,
    },
    player2: {
      socketId: player2.socketId,
      userId: isBotBattle ? null : player2.authUserId || null,
      user: player2.user,
      score: 0,
      answers: [],
      currentAnswer: null,
      isBot: Boolean(isBotBattle),
    },
    roundTimer: null,
    startTimer: null,
    transitionTimer: null,
    botAnswerTimer: null,
  };

  activeBattles.set(roomId, battle);

  if (player1.socket) player1.socket.join(roomId);
  if (player2.socket) player2.socket.join(roomId);

  const matchData = {
    roomId,
    category,
    difficulty,
    totalQuestions: questions.length,
    player1: { ...battle.player1.user, score: 0 },
    player2: { ...battle.player2.user, score: 0 },
  };

  io.to(battle.player1.socketId).emit("octagon:match_found", {
    ...matchData,
    youAre: "player1",
    opponent: battle.player2.user,
  });

  if (!battle.player2.isBot) {
    io.to(battle.player2.socketId).emit("octagon:match_found", {
      ...matchData,
      youAre: "player2",
      opponent: battle.player1.user,
    });
  }

  battle.startTimer = setTimeout(() => {
    if (battle.status !== "active") return;
    sendQuestion(io, battle);
  }, 2200);
}

// Savolni yuborish
function sendQuestion(io, battle) {
  if (battle.status !== "active") return;
  const idx = battle.currentQuestionIndex;
  const q = battle.questions[idx];
  if (!q) {
    finishBattle(io, battle);
    return;
  }

  battle.player1.currentAnswer = null;
  battle.player2.currentAnswer = null;
  battle.roundEnded = false;
  battle.questionStartedAt = Date.now();
  clearTimeout(battle.botAnswerTimer);
  battle.botAnswerTimer = null;

  const questionPayload = {
    roomId: battle.roomId,
    questionIndex: idx,
    totalQuestions: battle.questions.length,
    text: q.text,
    options: q.options,
    timeLimit: q.timeLimit || 12,
    player1Score: battle.player1.score,
    player2Score: battle.player2.score,
  };

  io.to(battle.player1.socketId).emit("octagon:question", questionPayload);
  if (!battle.player2.isBot) {
    io.to(battle.player2.socketId).emit("octagon:question", questionPayload);
  } else {
    simulateBotAnswer(io, battle, idx);
  }

  clearTimeout(battle.roundTimer);
  battle.roundTimer = setTimeout(
    () => {
      checkRoundEnd(io, battle, true);
    },
    (q.timeLimit || 12) * 1000 + 400,
  );
}

// Bot javob berishi
function simulateBotAnswer(io, battle, questionIndex) {
  if (!battle.player2.isBot) return;
  const currentQ = battle.questions[questionIndex];
  if (!currentQ) return;

  const delay = Math.floor(Math.random() * 4000) + 3000;
  clearTimeout(battle.botAnswerTimer);
  battle.botAnswerTimer = setTimeout(() => {
    if (
      battle.status !== "active" ||
      battle.currentQuestionIndex !== questionIndex ||
      battle.roundEnded
    ) {
      return;
    }

    const isBotCorrect = Math.random() < 0.72;
    let chosenIndex = currentQ.correctIndex;
    if (!isBotCorrect) {
      const optionsCount = Array.isArray(currentQ.options)
        ? currentQ.options.length
        : 4;
      const wrongIndices = Array.from({ length: optionsCount }, (_, i) => i).filter(
        (i) => i !== currentQ.correctIndex,
      );
      chosenIndex =
        wrongIndices[Math.floor(Math.random() * wrongIndices.length)] ?? 0;
    }

    const limit = currentQ.timeLimit || 12;
    const timeRemaining = Math.max(0, limit - Math.round(delay / 1000));
    const points = isBotCorrect ? 100 + timeRemaining * 10 : 0;

    battle.player2.answers[questionIndex] = {
      questionIndex,
      answerIndex: chosenIndex,
      isCorrect: isBotCorrect,
      points,
      timeRemaining,
    };
    battle.player2.score += points;
    battle.player2.currentAnswer = chosenIndex;

    io.to(battle.player1.socketId).emit("octagon:opponent_answered", {
      questionIndex,
      hasAnswered: true,
    });

    checkRoundEnd(io, battle);
  }, delay);
}

// Raund yakunini tekshirish
function checkRoundEnd(io, battle, isTimeout = false) {
  if (battle.status !== "active" || battle.roundEnded) return;

  const p1Answered = battle.player1.currentAnswer !== null;
  const p2Answered = battle.player2.currentAnswer !== null;

  if ((p1Answered && p2Answered) || isTimeout) {
    battle.roundEnded = true;
    clearTimeout(battle.roundTimer);
    clearTimeout(battle.botAnswerTimer);
    battle.roundTimer = null;
    battle.botAnswerTimer = null;

    const qIdx = battle.currentQuestionIndex;
    const currentQ = battle.questions[qIdx];
    if (!currentQ) {
      finishBattle(io, battle);
      return;
    }

    const roundData = {
      questionIndex: qIdx,
      correctIndex: currentQ.correctIndex,
      player1: {
        score: battle.player1.score,
        lastAnswer: battle.player1.answers[qIdx] || null,
      },
      player2: {
        score: battle.player2.score,
        lastAnswer: battle.player2.answers[qIdx] || null,
      },
    };

    io.to(battle.player1.socketId).emit("octagon:round_result", roundData);
    if (!battle.player2.isBot) {
      io.to(battle.player2.socketId).emit("octagon:round_result", roundData);
    }

    clearTimeout(battle.transitionTimer);
    battle.transitionTimer = setTimeout(() => {
      if (battle.status !== "active") return;
      if (battle.currentQuestionIndex < battle.questions.length - 1) {
        battle.currentQuestionIndex += 1;
        sendQuestion(io, battle);
      } else {
        finishBattle(io, battle);
      }
    }, 2000);
  }
}

// Jang yakunlanishi va XP hisobi
async function finishBattle(io, battle) {
  if (battle.status !== "active") return;
  battle.status = "finished";
  clearBattleTimers(battle);

  const p1Score = battle.player1.score;
  const p2Score = battle.player2.score;

  const xpConfig = getXpChanges(battle.difficulty);

  let p1Result = "draw";
  let p2Result = "draw";
  let p1XpChange = xpConfig.draw;
  let p2XpChange = xpConfig.draw;

  if (p1Score > p2Score) {
    p1Result = "victory";
    p2Result = "defeat";
    p1XpChange = xpConfig.win;
    p2XpChange = xpConfig.lose;
  } else if (p2Score > p1Score) {
    p1Result = "defeat";
    p2Result = "victory";
    p1XpChange = xpConfig.lose;
    p2XpChange = xpConfig.win;
  }

  const solvedCount = battle.questions.length;
  const p1NewXp = await updateUserBattleStats(
    battle.player1.userId,
    p1XpChange,
    solvedCount,
  );
  const p2NewXp = !battle.player2.isBot
    ? await updateUserBattleStats(battle.player2.userId, p2XpChange, solvedCount)
    : null;

  const p1FinalPayload = {
    result: p1Result,
    xpChange: p1XpChange,
    ...(typeof p1NewXp === "number" ? { newXp: p1NewXp } : {}),
    solvedInc: solvedCount,
    yourScore: p1Score,
    opponentScore: p2Score,
    opponent: battle.player2.user,
    answers: battle.player1.answers,
    difficulty: battle.difficulty,
  };

  io.to(battle.player1.socketId).emit(
    "octagon:battle_finished",
    p1FinalPayload,
  );

  if (!battle.player2.isBot) {
    const p2FinalPayload = {
      result: p2Result,
      xpChange: p2XpChange,
      ...(typeof p2NewXp === "number" ? { newXp: p2NewXp } : {}),
      solvedInc: solvedCount,
      yourScore: p2Score,
      opponentScore: p1Score,
      opponent: battle.player1.user,
      answers: battle.player2.answers,
      difficulty: battle.difficulty,
    };
    io.to(battle.player2.socketId).emit(
      "octagon:battle_finished",
      p2FinalPayload,
    );
  }

  activeBattles.delete(battle.roomId);
}

// Biri chiqib ketsa (Forfeit)
async function handlePlayerForfeit(io, battle, forfeitSocketId) {
  if (battle.status !== "active") return;
  battle.status = "finished";
  clearBattleTimers(battle);

  const xpConfig = getXpChanges(battle.difficulty);
  const isPlayer1 = battle.player1.socketId === forfeitSocketId;
  const winner = isPlayer1 ? battle.player2 : battle.player1;
  const loser = isPlayer1 ? battle.player1 : battle.player2;

  const winnerNewXp = !winner.isBot
    ? await updateUserBattleStats(winner.userId, xpConfig.win, 0)
    : null;
  if (!loser.isBot) {
    await updateUserBattleStats(loser.userId, xpConfig.lose, 0);
  }

  if (!winner.isBot) {
    io.to(winner.socketId).emit("octagon:battle_finished", {
      result: "victory",
      xpChange: xpConfig.win,
      ...(typeof winnerNewXp === "number" ? { newXp: winnerNewXp } : {}),
      yourScore: winner.score,
      opponentScore: loser.score,
      opponent: loser.user,
      forfeit: true,
      difficulty: battle.difficulty,
      message: "Raqib o'yindan chiqib ketdi. Siz g'olib bo'ldingiz! 🏆",
    });
  }

  activeBattles.delete(battle.roomId);
}

export function getOctagonStats() {
  let activeCount = 0;
  for (const battle of activeBattles.values()) {
    if (battle?.status === "active") {
      activeCount++;
    }
  }

  let waitingInQueue = 0;
  for (const list of Object.values(queues)) {
    if (Array.isArray(list)) {
      for (const entry of list) {
        if (entry?.socket?.connected) {
          waitingInQueue++;
        }
      }
    }
  }

  return {
    activeBattles: activeCount,
    waitingInQueue,
  };
}

