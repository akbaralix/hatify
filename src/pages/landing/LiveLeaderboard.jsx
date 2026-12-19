import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { TbArrowRight, TbTrophy } from "react-icons/tb";
import { DEFAULT_USER_AVATAR as userPic } from "../../utils/defaultAvatars.js";
import { getRatings } from "../../api/ratingApi.js";
import { SectionHead } from "./LandingShell.jsx";
import artReyting from "../../assets/images/illustrations/stickers/reyting-quvonch.webp";

const TOP_COUNT = 5;

function formatXp(xp) {
  return Number(xp || 0).toLocaleString("uz-UZ");
}

function handleAvatarError(e) {
  e.currentTarget.onerror = null;
  e.currentTarget.src = userPic;
}

/**
 * Landing sahifalaridagi jonli peshqadamlar bloki: /reytinglar'dagi haqiqiy
 * top-5. Ma'lumot kelmasa (server ishlamasa yoki reyting bo'sh) blok umuman
 * ko'rsatilmaydi — landing hech qachon "xato" holatida ko'rinmaydi.
 */
export default function LiveLeaderboard({
  eyebrow = "Peshqadamlar",
  title = "Hozir reytingda kim oldinda?",
  text = "Har bir jonli o'yindagi to'g'ri javob XP beradi. Bu — Hatify foydalanuvchilarining haqiqiy reytingi.",
  soft = false,
}) {
  const { data, isLoading } = useQuery({
    queryKey: ["ratings", "top", TOP_COUNT],
    queryFn: () => getRatings({ limit: TOP_COUNT }),
    staleTime: 1000 * 60 * 2,
  });

  const leaders = (data?.ratings || []).slice(0, TOP_COUNT);
  if (!isLoading && leaders.length === 0) return null;

  return (
    <section className={`landing-section ${soft ? "landing-section--soft" : ""}`.trim()}>
      <div className="landing-container lb-wrap">
        <div className="lb-text">
          <SectionHead eyebrow={eyebrow} title={title} text={text} />
          {data?.totalUsers > 0 && (
            <p className="lb-total">
              <TbTrophy aria-hidden="true" />
              Reytingda {formatXp(data.totalUsers)} ta ishtirokchi
            </p>
          )}
          <div className="lb-actions">
            <Link to="/reytinglar" className="landing-btn landing-btn--primary">
              To'liq reytingni ko'rish
              <TbArrowRight aria-hidden="true" />
            </Link>
            <Link to="/login" className="landing-btn landing-btn--ghost">
              Reytingga qo'shilish
            </Link>
          </div>
          <img
            className="lb-art"
            src={artReyting}
            alt=""
            aria-hidden="true"
            loading="lazy"
            decoding="async"
          />
        </div>

        <div className="landing-card lb-card" aria-busy={isLoading}>
          <div className="lb-card-head">
            <span className="landing-preview-live">
              <span className="landing-live-dot" /> Jonli reyting
            </span>
            <span className="lb-card-sub">Top {TOP_COUNT}</span>
          </div>

          <ol className="lb-list">
            {isLoading
              ? Array.from({ length: TOP_COUNT }, (_, i) => (
                  <li key={i} className="lb-row lb-row--skeleton" aria-hidden="true">
                    <span className="skeleton skeleton--circle lb-skel-rank" />
                    <span className="skeleton skeleton--circle lb-skel-avatar" />
                    <span className="skeleton skeleton--line lb-skel-name" />
                  </li>
                ))
              : leaders.map((u) => (
                  <li key={u.id} className={`lb-row lb-row--${Math.min(u.rank, 4)}`}>
                    <span className="lb-rank">{u.rank}</span>
                    <img
                      className="lb-avatar"
                      src={u.profilePic || userPic}
                      alt=""
                      loading="lazy"
                      onError={handleAvatarError}
                    />
                    <span className="lb-user">
                      <span className="lb-name">{u.name}</span>
                      {u.level && <span className="lb-level">{u.level}</span>}
                    </span>
                    <span className="lb-xp">
                      {formatXp(u.xp)} <small>XP</small>
                    </span>
                  </li>
                ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
