import { useState, useMemo, useDeferredValue } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { GoTrophy, GoSearch, GoFlame } from "react-icons/go";
import {
  IoMedalOutline,
  IoGameControllerOutline,
  IoRibbonOutline,
  IoCloudOfflineOutline,
} from "react-icons/io5";
import { FaCrown } from "react-icons/fa";
import { DEFAULT_USER_AVATAR as userPic } from "../../utils/defaultAvatars.js";
import { getRatings } from "../../api/ratingApi.js";
import { useAuthToken, useAuthUser } from "../../hooks/useAuth.js";
import EmptyState from "../../components/EmptyState/EmptyState.jsx";
import "./reytinglar.css";
import ProBadge from "../../components/ProBadge/ProBadge.jsx";

const PODIUM_META = {
  1: { tone: "gold", label: "G'olib", Icon: GoTrophy },
  2: { tone: "silver", label: "Kumush", Icon: GoFlame },
  3: { tone: "bronze", label: "Bronza", Icon: IoMedalOutline },
};
// Vizual tartib: 2-o'rin chapda, 1-o'rin markazda, 3-o'rin o'ngda
const PODIUM_ORDER = [2, 1, 3];
const SKELETON_ROWS = 6;

const formatXp = (xp) => Number(xp || 0).toLocaleString("uz-UZ");

function handleAvatarError(e) {
  e.currentTarget.onerror = null;
  e.currentTarget.src = userPic;
}

/** Profil manzili: haqiqiy username bo'lsa @username, aks holda ID orqali. */
function getProfilePath(user) {
  const handle = (user?.username || "").replace(/^@/, "").trim();
  if (handle) {
    return `/@${handle}`;
  }
  const uid = user?.id || user?._id;
  return uid ? `/@${uid}` : null;
}

/** Klaviatura va sichqoncha bilan bosiladigan element uchun umumiy props. */
function makeClickableProps(onOpen) {
  return (user) => ({
    role: "button",
    tabIndex: 0,
    onClick: () => onOpen(user),
    onKeyDown: (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        onOpen(user);
      }
    },
    "aria-label": `${user.name} profilini ko'rish`,
  });
}

function PodiumItem({ user, rank, clickableProps }) {
  const { tone, label, Icon } = PODIUM_META[rank];
  const placeClass = { 1: "first", 2: "second", 3: "third" }[rank];

  return (
    <div className={`podium-item podium-${placeClass}`} {...clickableProps(user)}>
      {rank === 1 && (
        <div className="crown-icon" aria-hidden="true">
          <FaCrown />
        </div>
      )}
      <div className={`podium-user-card ${rank === 1 ? "first-card" : ""}`}>
        <div className={`podium-avatar-wrapper rank-${rank}`}>
          <img
            src={user.profilePic || userPic}
            alt=""
            className="podium-avatar"
            referrerPolicy="no-referrer"
            onError={handleAvatarError}
          />
          <div className={`podium-rank-badge ${tone}`}>{rank}</div>
        </div>
        <h3 className="podium-user-name">
          {user.isPro ? (
            <span className="pro-name">
              <span className="pro-name-text">{user.name}</span>
              <ProBadge />
            </span>
          ) : (
            user.name
          )}
        </h3>
        {user.username && (
          <span className="podium-user-handle">@{user.username}</span>
        )}
        {user.level && <span className="podium-user-level">{user.level}</span>}
        <div className={`podium-xp-pill ${tone}-pill`}>
          <Icon aria-hidden="true" />
          <span>{formatXp(user.xp)} XP</span>
        </div>
      </div>
      <div className={`podium-pedestal pedestal-${rank}`} aria-hidden="true">
        <span className="pedestal-number">{rank}</span>
        <span className="pedestal-label">{label}</span>
      </div>
    </div>
  );
}

function LeaderboardRow({ user, isMe, clickableProps, className = "" }) {
  return (
    <div
      className={`reyting-row ${isMe ? "current-user-row" : ""} ${className}`.trim()}
      {...clickableProps(user)}
    >
      <div className="col-rank">
        <span className="rank-circle">#{user.rank}</span>
      </div>

      <div className="col-user">
        <div className="user-avatar-box">
          <img
            src={user.profilePic || userPic}
            alt=""
            className="user-list-avatar"
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={handleAvatarError}
          />
        </div>
        <div className="user-text-info">
          <div className="user-title-row">
            <span className="user-realname">{user.name}</span>
            {user.isPro && <ProBadge className="pro-badge--flush" />}
            {isMe && <span className="you-pill">Siz</span>}
          </div>
          <span className="user-subhandle">
            {user.username ? `@${user.username}` : ""}
            {user.username && user.level ? " · " : ""}
            {user.level || ""}
          </span>
        </div>
      </div>

      <div className="col-stats hide-mobile">
        <span className="act-pill" title="Yechilgan viktorinalar">
          <IoGameControllerOutline aria-hidden="true" />
          {user.solvedQuizzes || 0} ta viktorina
        </span>
      </div>

      <div className="col-xp">
        <div className="xp-display-chip">
          <GoFlame className="xp-flame" aria-hidden="true" />
          <span className="xp-bold">{formatXp(user.xp)}</span>
          <span className="xp-unit">XP</span>
        </div>
      </div>
    </div>
  );
}

function LeaderboardSkeleton() {
  return Array.from({ length: SKELETON_ROWS }, (_, i) => (
    <div className="reyting-row reyting-row--skeleton" key={i} aria-hidden="true">
      <div className="col-rank">
        <span className="skeleton skeleton--circle reyting-skel-rank" />
      </div>
      <div className="col-user">
        <span className="skeleton skeleton--circle reyting-skel-avatar" />
        <div className="user-text-info reyting-skel-text">
          <span className="skeleton skeleton--line" />
          <span className="skeleton skeleton--line skeleton--short" />
        </div>
      </div>
      <div className="col-stats hide-mobile">
        <span className="skeleton skeleton--line" />
      </div>
      <div className="col-xp">
        <span className="skeleton reyting-skel-xp" />
      </div>
    </div>
  ));
}

function Reytinglar() {
  const navigate = useNavigate();
  const authUser = useAuthUser();
  // Sahifa mehmonlarga ham ochiq: ular uchun "reytingga qo'shiling" taklifi chiqadi
  const isGuest = !useAuthToken();
  const [searchQuery, setSearchQuery] = useState("");
  const deferredQuery = useDeferredValue(searchQuery);

  const { data, isLoading, refetch, isFetching } = useQuery({
    queryKey: ["ratings"],
    queryFn: () => getRatings(),
    staleTime: 1000 * 60 * 2,
  });

  const ratings = useMemo(() => data?.ratings || [], [data]);
  const loadFailed = !isLoading && data?.success === false;
  const myId = String(authUser?._id || authUser?.id || data?.me?.id || "");

  const openProfile = (user) => {
    const path = getProfilePath(user);
    if (path) navigate(path);
  };
  const clickableProps = makeClickableProps(openProfile);

  const query = deferredQuery.trim().toLowerCase();
  const filteredUsers = useMemo(() => {
    if (!query) return ratings;
    return ratings.filter(
      (u) =>
        (u.name || "").toLowerCase().includes(query) ||
        (u.username || "").toLowerCase().includes(query) ||
        (u.level || "").toLowerCase().includes(query),
    );
  }, [ratings, query]);

  const podiumUsers = query ? [] : ratings.slice(0, 3);
  const tableRows = query ? filteredUsers : ratings.slice(3);
  // Foydalanuvchi top ro'yxatdan tashqarida bo'lsa, uning o'rnini alohida ko'rsatamiz
  const myOutsideEntry =
    !query && data?.me && !ratings.some((u) => u.id === data.me.id)
      ? data.me
      : null;

  const renderTableBody = () => {
    if (isLoading) return <LeaderboardSkeleton />;
    if (loadFailed) {
      return (
        <EmptyState
          tone="danger"
          icon={<IoCloudOfflineOutline />}
          title="Reytingni yuklab bo'lmadi"
          description="Server bilan aloqa uzildi. Internet aloqasini tekshirib, qayta urinib ko'ring."
          action={
            <button
              type="button"
              className="ui-btn ui-btn--primary"
              onClick={() => refetch()}
              disabled={isFetching}
            >
              {isFetching ? "Yuklanmoqda..." : "Qayta urinish"}
            </button>
          }
        />
      );
    }
    if (filteredUsers.length === 0) {
      return (
        <EmptyState
          icon={<IoRibbonOutline />}
          title={query ? "Hech kim topilmadi" : "Reyting hali bo'sh"}
          description={
            query
              ? `"${deferredQuery.trim()}" bo'yicha foydalanuvchi topilmadi. Boshqa ism yoki username kiriting.`
              : "Jonli viktorinalarda qatnashib, birinchi bo'lib XP to'plang!"
          }
        />
      );
    }
    return tableRows.map((user) => (
      <LeaderboardRow
        key={user.id}
        user={user}
        isMe={user.id === myId}
        clickableProps={clickableProps}
      />
    ));
  };

  const showTable = isLoading || loadFailed || query || tableRows.length > 0 || filteredUsers.length === 0;

  return (
    <div className="reyting-page">
      <div className="reyting-controls">
        <div className="reyting-header-row">
          <div className="reyting-title-group">
            <h1 className="reyting-title">Reytinglar</h1>
            {data?.totalUsers > 0 && (
              <p className="reyting-subtitle">
                Jami {data.totalUsers.toLocaleString("uz-UZ")} ta ishtirokchi
              </p>
            )}
          </div>
        </div>

        <div className="reyting-search" role="search">
          <GoSearch className="search-icon" aria-hidden="true" />
          <input
            type="search"
            placeholder="Ism yoki username bo'yicha qidirish..."
            aria-label="Foydalanuvchini qidirish"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>
      </div>

      {isGuest && (
        <aside className="reyting-guest-cta">
          <span className="reyting-guest-icon" aria-hidden="true">
            <GoTrophy />
          </span>
          <div className="reyting-guest-text">
            <strong>Siz ham shu ro'yxatda bo'lishingiz mumkin!</strong>
            <span>
              Ro'yxatdan o'ting, jonli viktorinalarda qatnashing va XP to'plab
              reytingda ko'tariling.
            </span>
          </div>
          <Link to="/login" className="reyting-guest-btn">
            Bepul qo'shilish
          </Link>
        </aside>
      )}

      {!isLoading && podiumUsers.length > 0 && (
        <section className="podium-section" aria-label="Eng yaxshi uchtalik">
          <div className="podium-container">
            {PODIUM_ORDER.map((rank) => {
              const user = podiumUsers[rank - 1];
              return user ? (
                <PodiumItem
                  key={user.id}
                  user={user}
                  rank={rank}
                  clickableProps={clickableProps}
                />
              ) : null;
            })}
          </div>
        </section>
      )}

      {showTable && (
        <section className="leaderboard-table-card" aria-label="Reyting jadvali">
          {!loadFailed && filteredUsers.length > 0 && (
            <div className="leaderboard-header-row" aria-hidden="true">
              <span className="col-rank">O'rin</span>
              <span className="col-user">Foydalanuvchi</span>
              <span className="col-stats hide-mobile">Faollik</span>
              <span className="col-xp">XP</span>
            </div>
          )}
          <div className="leaderboard-list" aria-busy={isLoading}>
            {renderTableBody()}
          </div>
        </section>
      )}

      {myOutsideEntry && (
        <div className="reyting-me-sticky">
          <LeaderboardRow
            user={myOutsideEntry}
            isMe
            clickableProps={clickableProps}
          />
        </div>
      )}
    </div>
  );
}

export default Reytinglar;
