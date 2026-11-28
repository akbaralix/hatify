import { useState, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  GoTrophy,
  GoSearch,
  GoFlame,
  GoArrowUp,
  GoArrowDown,
} from "react-icons/go";
import {
  IoMedalOutline,
  IoBookOutline,
  IoExtensionPuzzleOutline,
  IoRibbonOutline,
} from "react-icons/io5";
import { FaCrown } from "react-icons/fa";
import userPic from "../../assets/user.jpg";
import { getRatings } from "../../api/ratingApi.js";
import { getStoredAuthUser } from "../../utils/authSession.js";
import "./reytinglar.css";

const TIMEFRAMES = [
  { id: "all", label: "Barcha vaqtlar" },
  { id: "monthly", label: "Shu oy" },
  { id: "weekly", label: "Shu hafta" },
];

const CATEGORIES = [
  "Barchasi",
  "Dasturlash",
  "Fizika",
  "Matematika",
  "Kitobxonlik",
];

function Reytinglar() {
  const navigate = useNavigate();

  const handleUserClick = (targetUser) => {
    if (!targetUser) return;

    // 1. Agar haqiqiy telegram username bo'lsa (va "user" bo'lmasa)
    const tg = targetUser.telegramUsername || targetUser.username;
    if (tg && tg !== "user" && tg.trim() !== "" && !tg.startsWith("user_")) {
      navigate(`/@${tg.replace(/^@/, "").trim()}`);
      return;
    }

    // 2. Aks holda uning aniq MongoDB ID si!
    const uid = targetUser._id || targetUser.id;
    if (uid) {
      navigate(`/@${String(uid)}`);
      return;
    }

    if (tg) {
      navigate(`/@${tg.replace(/^@/, "").trim()}`);
    }
  };

  const [timeframe, setTimeframe] = useState("all");
  const [selectedCategory, setSelectedCategory] = useState("Barchasi");
  const [searchQuery, setSearchQuery] = useState("");

  const currentUserId = useMemo(() => {
    const u = getStoredAuthUser(null);
    return u?._id || u?.id || null;
  }, []);

  const currentUsername = useMemo(() => {
    const u = getStoredAuthUser(null);
    return u?.username || u?.telegramUsername || null;
  }, []);

  // TanStack Query orqali serverdan real reyting ma'lumotlarini olish
  const { data: ratingResponse, isLoading } = useQuery({
    queryKey: ["ratings", timeframe, selectedCategory],
    queryFn: () => getRatings({ timeframe, category: selectedCategory }),
    staleTime: 1000 * 60 * 2,
  });

  const ratings = ratingResponse?.ratings;

  // Foydalanuvchilarni XP bo'yicha kamayish tartibida saralash
  const sortedUsers = useMemo(() => {
    const rawUsers = ratings || [];
    // Vaqt filtri bo'yicha XP ni moslash (dinamik multiplikator bilan)
    const multiplier =
      timeframe === "weekly" ? 0.25 : timeframe === "monthly" ? 0.65 : 1;

    let users = rawUsers.map((u) => {
      const isMe = Boolean(
        (currentUserId &&
          (u.id === currentUserId || u._id === currentUserId)) ||
          (currentUsername &&
            u.username &&
            u.username.toLowerCase() === currentUsername.toLowerCase()),
      );

      return {
        ...u,
        isCurrentUser: isMe,
        calculatedXp: Math.round((u.xp || 0) * multiplier),
      };
    });

    const getReadingVal = (userItem) =>
      typeof userItem.readingBook === "number"
        ? userItem.readingBook
        : userItem.readingBook?.currentPage || 0;

    // Kategoriya bo'yicha saralash / filtrlash
    if (selectedCategory === "Kitobxonlik") {
      users.sort(
        (a, b) =>
          getReadingVal(b) - getReadingVal(a) ||
          b.calculatedXp - a.calculatedXp,
      );
    } else {
      // XP bo'yicha eng kattasi yuqorida
      users.sort(
        (a, b) =>
          b.calculatedXp - a.calculatedXp ||
          (b.solvedQuizzes || 0) - (a.solvedQuizzes || 0),
      );
    }

    // Ranklarni belgilash
    users = users.map((u, index) => ({
      ...u,
      rank: index + 1,
    }));

    // Qidiruv bo'yicha filtrlash
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      users = users.filter(
        (u) =>
          (u.name || "").toLowerCase().includes(q) ||
          (u.username || "").toLowerCase().includes(q) ||
          (u.level && u.level.toLowerCase().includes(q)),
      );
    }

    return users;
  }, [
    ratings,
    timeframe,
    selectedCategory,
    searchQuery,
    currentUserId,
    currentUsername,
  ]);

  // Top 3 foydalanuvchilar (podium uchun)
  const top1 = sortedUsers.find((u) => u.rank === 1);
  const top2 = sortedUsers.find((u) => u.rank === 2);
  const top3 = sortedUsers.find((u) => u.rank === 3);

  // 4-o'rindan keyingi foydalanuvchilar
  const remainingUsers = sortedUsers.filter((u) => u.rank > 3);

  const handleAvatarError = (e) => {
    e.currentTarget.onerror = null;
    e.currentTarget.src = userPic;
  };

  const handleUserKeyDown = (e, targetUser) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      handleUserClick(targetUser);
    }
  };

  const displayedRows = searchQuery ? sortedUsers : remainingUsers;
  const shouldShowTable =
    isLoading || sortedUsers.length === 0 || Boolean(searchQuery.trim()) || remainingUsers.length > 0;

  return (
    <div className="reyting-page">
      {/* Header & Filter Bar */}
      <div className="reyting-controls">
        <div className="reyting-header-row">
          <div className="reyting-title-group">
            <h1 className="reyting-title">Reytinglar</h1>
            <p className="reyting-subtitle">
              Bilimdonlar va faol ishtirokchilar jadvali
            </p>
          </div>

          <div className="timeframe-tabs" role="tablist" aria-label="Vaqt oralig'i">
            {TIMEFRAMES.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={timeframe === t.id}
                className={`timeframe-btn ${timeframe === t.id ? "active" : ""}`}
                onClick={() => setTimeframe(t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div className="search-and-cat">
          <div className="reyting-search">
            <GoSearch className="search-icon" aria-hidden="true" />
            <input
              type="text"
              placeholder="Ism yoki username bo'yicha qidirish..."
              aria-label="Foydalanuvchini qidirish"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          <div className="category-scroll-bar" role="tablist" aria-label="Yo'nalishlar">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                role="tab"
                aria-selected={selectedCategory === cat}
                className={`cat-pill ${
                  selectedCategory === cat ? "active" : ""
                }`}
                onClick={() => setSelectedCategory(cat)}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* TOP 3 PODIUM SECTION */}
      {!searchQuery.trim() && top1 && !isLoading && (
        <div className="podium-section">
          <div className="podium-container">
            {/* 2nd Place (Chapda) */}
            {top2 && (
              <div
                className="podium-item podium-second"
                role="button"
                tabIndex={0}
                onClick={() => handleUserClick(top2)}
                onKeyDown={(e) => handleUserKeyDown(e, top2)}
                title={`${top2.name} profilini ko'rish`}
              >
                <div className="podium-user-card">
                  <div className="podium-avatar-wrapper rank-2">
                    <img
                      src={top2.profilePic || userPic}
                      alt={top2.name}
                      className="podium-avatar"
                      referrerPolicy="no-referrer"
                      onError={handleAvatarError}
                    />
                    <div className="podium-rank-badge silver">2</div>
                  </div>
                  <h3 className="podium-user-name">{top2.name}</h3>
                  <span className="podium-user-handle">@{top2.username}</span>
                  {top2.level && (
                    <span className="podium-user-level">{top2.level}</span>
                  )}
                  <div className="podium-xp-pill silver-pill">
                    <GoFlame aria-hidden="true" />
                    <span>{top2.calculatedXp.toLocaleString()} XP</span>
                  </div>
                </div>
                <div className="podium-pedestal pedestal-2">
                  <span className="pedestal-number">2</span>
                  <span className="pedestal-label">Kumush</span>
                </div>
              </div>
            )}

            {/* 1st Place (O'rtada - Eng baland) */}
            {top1 && (
              <div
                className="podium-item podium-first"
                role="button"
                tabIndex={0}
                onClick={() => handleUserClick(top1)}
                onKeyDown={(e) => handleUserKeyDown(e, top1)}
                title={`${top1.name} profilini ko'rish`}
              >
                <div className="crown-icon" aria-hidden="true">
                  <FaCrown />
                </div>
                <div className="podium-user-card first-card">
                  <div className="podium-avatar-wrapper rank-1">
                    <img
                      src={top1.profilePic || userPic}
                      alt={top1.name}
                      className="podium-avatar"
                      referrerPolicy="no-referrer"
                      onError={handleAvatarError}
                    />
                    <div className="podium-rank-badge gold">1</div>
                  </div>
                  <h3 className="podium-user-name">{top1.name}</h3>
                  <span className="podium-user-handle">@{top1.username}</span>
                  {top1.level && (
                    <span className="podium-user-level">{top1.level}</span>
                  )}
                  <div className="podium-xp-pill gold-pill">
                    <GoTrophy aria-hidden="true" />
                    <span>{top1.calculatedXp.toLocaleString()} XP</span>
                  </div>
                </div>
                <div className="podium-pedestal pedestal-1">
                  <span className="pedestal-number">1</span>
                  <span className="pedestal-label">G'olib</span>
                </div>
              </div>
            )}

            {/* 3rd Place (O'ngda) */}
            {top3 && (
              <div
                className="podium-item podium-third"
                role="button"
                tabIndex={0}
                onClick={() => handleUserClick(top3)}
                onKeyDown={(e) => handleUserKeyDown(e, top3)}
                title={`${top3.name} profilini ko'rish`}
              >
                <div className="podium-user-card">
                  <div className="podium-avatar-wrapper rank-3">
                    <img
                      src={top3.profilePic || userPic}
                      alt={top3.name}
                      className="podium-avatar"
                      referrerPolicy="no-referrer"
                      onError={handleAvatarError}
                    />
                    <div className="podium-rank-badge bronze">3</div>
                  </div>
                  <h3 className="podium-user-name">{top3.name}</h3>
                  <span className="podium-user-handle">@{top3.username}</span>
                  {top3.level && (
                    <span className="podium-user-level">{top3.level}</span>
                  )}
                  <div className="podium-xp-pill bronze-pill">
                    <IoMedalOutline aria-hidden="true" />
                    <span>{top3.calculatedXp.toLocaleString()} XP</span>
                  </div>
                </div>
                <div className="podium-pedestal pedestal-3">
                  <span className="pedestal-number">3</span>
                  <span className="pedestal-label">Bronza</span>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* LEADERBOARD LIST (4-o'rindan pastdagilar yoki qidiruv natijalari) */}
      {shouldShowTable && (
        <div className="leaderboard-table-card">
          <div className="leaderboard-header-row">
            <span className="col-rank">O'rin</span>
            <span className="col-user">Foydalanuvchi</span>
            <span className="col-stats hide-mobile">Faollik</span>
            <span className="col-trend hide-tablet">O'zgarish</span>
            <span className="col-xp">Ball (XP)</span>
          </div>

          <div className="leaderboard-list">
            {isLoading ? (
              <div className="empty-leaderboard">
                <p>Reyting yuklanmoqda...</p>
              </div>
            ) : sortedUsers.length === 0 ? (
              <div className="empty-leaderboard">
                <IoRibbonOutline className="empty-icon" />
                <p>Foydalanuvchilar topilmadi</p>
              </div>
            ) : (
              displayedRows.map((user) => {
                const isMe = user.isCurrentUser;
                const readPages =
                  typeof user.readingBook === "number"
                    ? user.readingBook
                    : user.readingBook?.currentPage || 0;

                return (
                  <div
                    key={user._id || user.id || user.rank}
                    className={`reyting-row ${isMe ? "current-user-row" : ""}`}
                    role="button"
                    tabIndex={0}
                    onClick={() => handleUserClick(user)}
                    onKeyDown={(e) => handleUserKeyDown(e, user)}
                    title={`${user.name} profilini ko'rish`}
                  >
                    <div className="col-rank">
                      <span className="rank-circle">#{user.rank}</span>
                    </div>

                    <div className="col-user">
                      <div className="user-avatar-box">
                        <img
                          src={user.profilePic || userPic}
                          alt={user.name}
                          className="user-list-avatar"
                          referrerPolicy="no-referrer"
                          onError={handleAvatarError}
                        />
                      </div>
                      <div className="user-text-info">
                        <div className="user-title-row">
                          <span className="user-realname">{user.name}</span>
                          {isMe && <span className="you-pill">Siz</span>}
                        </div>
                        <span className="user-subhandle">
                          @{user.username}
                          {user.level ? ` · ${user.level}` : ""}
                        </span>
                      </div>
                    </div>

                    <div className="col-stats hide-mobile">
                      <div className="activity-badges">
                        <span className="act-pill" title="Yechilgan testlar">
                          <IoExtensionPuzzleOutline aria-hidden="true" />{" "}
                          {user.solvedQuizzes || 0} test
                        </span>
                        <span className="act-pill" title="O'qilgan sahifalar">
                          <IoBookOutline aria-hidden="true" /> {readPages} bet
                        </span>
                      </div>
                    </div>

                    <div className="col-trend hide-tablet">
                      {user.trend?.startsWith("+") && (
                        <span className="trend-up">
                          <GoArrowUp aria-hidden="true" /> {user.trend}
                        </span>
                      )}
                      {user.trend?.startsWith("-") && (
                        <span className="trend-down">
                          <GoArrowDown aria-hidden="true" /> {user.trend}
                        </span>
                      )}
                      {(!user.trend || user.trend === "0") && (
                        <span className="trend-same">—</span>
                      )}
                    </div>

                    <div className="col-xp">
                      <div className="xp-display-chip">
                        <GoFlame className="xp-flame" aria-hidden="true" />
                        <span className="xp-bold">
                          {user.calculatedXp.toLocaleString()}
                        </span>
                        <span className="xp-unit">XP</span>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default Reytinglar;
