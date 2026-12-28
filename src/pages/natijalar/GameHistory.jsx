import { useInfiniteQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router-dom";
import { TbChevronRight, TbPlayerPlay, TbUsers } from "react-icons/tb";
import { listGameReports } from "../../api/reportApi.js";
import EmptyState from "../../components/EmptyState/EmptyState.jsx";
import { formatDateTime } from "../../utils/format.js";
import "./natijalar.css";

/** Profildagi "Natijalar" bo'limi: o'qituvchi o'tkazgan o'yinlar ro'yxati. */
export default function GameHistory() {
  const navigate = useNavigate();
  const query = useInfiniteQuery({
    queryKey: ["gameReports", "list"],
    queryFn: ({ pageParam, signal }) => listGameReports({ before: pageParam, signal }),
    initialPageParam: null,
    getNextPageParam: (page) => page.nextBefore,
  });
  const games = query.data?.pages.flatMap((page) => page.games) || [];

  if (query.isPending) {
    return (
      <div className="report-list" aria-busy="true">
        {[0, 1, 2].map((i) => (
          <div key={i} className="skeleton report-list__skeleton" />
        ))}
      </div>
    );
  }
  if (query.isError && !games.length) {
    return (
      <EmptyState
        tone="danger"
        sticker="thinking"
        title="Natijalarni yuklab bo'lmadi"
        description={query.error?.message}
        action={
          <button type="button" className="ui-btn ui-btn--ghost" onClick={() => query.refetch()}>
            Qayta urinish
          </button>
        }
      />
    );
  }
  if (!games.length) {
    return (
      <EmptyState
        sticker="results"
        title="Hali natijalar yo'q"
        description="Jonli viktorina o'tkazing: kim nechta topgani va qaysi savol qiyin bo'lgani shu yerda saqlanadi."
        action={
          <button type="button" className="ui-btn ui-btn--primary" onClick={() => navigate("/ommaviy")}>
            <TbPlayerPlay aria-hidden="true" />
            Viktorina tanlash
          </button>
        }
      />
    );
  }

  return (
    <>
      <ul className="report-list" role="list">
        {games.map((game) => (
          <li key={game.id}>
            <Link to={`/natijalar/${game.id}`} className="report-row">
              <span className="report-row__title">{game.title}</span>
              <span className="report-row__meta">
                {formatDateTime(game.playedAt)}
                <span>
                  <TbUsers aria-hidden="true" /> {game.playerCount} o'yinchi
                </span>
              </span>
              <TbChevronRight className="report-row__arrow" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
      {query.hasNextPage && (
        <button
          type="button"
          className="ui-btn ui-btn--ghost report-more"
          onClick={() => query.fetchNextPage()}
          disabled={query.isFetchingNextPage}
        >
          {query.isFetchingNextPage ? "Yuklanmoqda..." : "Yana ko'rsatish"}
        </button>
      )}
    </>
  );
}
