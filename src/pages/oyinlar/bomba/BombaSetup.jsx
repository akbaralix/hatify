import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { TbArrowLeft, TbBomb, TbCheck, TbPlus, TbSearch, TbTrophy, TbUsers } from "react-icons/tb";
import { getMyQuizGames, getPublicQuizGames } from "../../../api/quizApi.js";
import { createBombRoom } from "../../../api/bombApi.js";
import { toast } from "../../../components/Toast/toast.js";
import cover from "../../../assets/images/game/bomba.webp";
import "./BombaSetup.css";

const SPEEDS = [
  { value: "fast", label: "Tez", hint: "12–24 soniya: oson savollar uchun" },
  { value: "normal", label: "O'rtacha", hint: "18–38 soniya: ko'p mavzularga mos" },
  { value: "slow", label: "Sekin", hint: "30–60 soniya: hisoblash kerak bo'lgan savollar uchun" },
];
const TABS = [
  { value: "mine", label: "Mening viktorinalarim" },
  { value: "public", label: "Ommaviy" },
];

export default function BombaSetup() {
  const navigate = useNavigate();
  const [tab, setTab] = useState("mine");
  const [search, setSearch] = useState("");
  const [picked, setPicked] = useState(null);
  const [speed, setSpeed] = useState("normal");
  const [creating, setCreating] = useState(false);

  const mine = useQuery({ queryKey: ["myQuizGames", "bomba"], queryFn: getMyQuizGames });
  const publicList = useQuery({
    queryKey: ["bombaPublicQuizzes"],
    queryFn: () => getPublicQuizGames(),
    enabled: tab === "public",
  });
  const query = tab === "mine" ? mine : publicList;
  const quizzes = useMemo(() => {
    const data = query.data;
    const list = Array.isArray(data) ? data : data?.quizzes || data?.games || [];
    const q = search.trim().toLowerCase();
    return q ? list.filter((item) => item.title.toLowerCase().includes(q)) : list;
  }, [query.data, search]);

  const create = async () => {
    setCreating(true);
    try {
      const { roomId } = await createBombRoom({ quizId: picked._id, speed });
      navigate(`/bomba/host/${roomId}`);
    } catch (err) {
      toast.error(err?.message || "Xona ochib bo'lmadi");
      setCreating(false);
    }
  };

  return (
    <div className="bomba-setup">
      <button type="button" className="bomba-setup__back no-glass" onClick={() => navigate("/oyinlar")}>
        <TbArrowLeft aria-hidden="true" /> O'yinlar
      </button>

      <header className="bomba-hero">
        <div>
          <h1>Bomba</h1>
          <p>Bomba kimda bo'lsa, savol o'shanga. To'g'ri javob bergan bombani boshqaga uchiradi, ulgurmagan o'yindan chiqadi.</p>
          <ul>
            <li>
              <TbUsers aria-hidden="true" /> 2–60 o'yinchi
            </li>
            <li>
              <TbBomb aria-hidden="true" /> Portlash vaqti yashirin
            </li>
            <li>
              <TbTrophy aria-hidden="true" /> Oxirgi qolgan yutadi
            </li>
          </ul>
        </div>
        <img src={cover} alt="" />
      </header>

      <section className="bomba-panel">
        <div className="bomba-panel__head">
          <h2>Savollar</h2>
          <Link to="/quiz/builder" className="bomba-setup__new">
            <TbPlus aria-hidden="true" /> Yangi viktorina
          </Link>
        </div>
        <div className="bomba-filters">
          <div className="bomba-segment" role="tablist" aria-label="Viktorinalar">
            {TABS.map((t) => (
              <button key={t.value} type="button" role="tab" aria-selected={tab === t.value} className={`no-glass ${tab === t.value ? "is-active" : ""}`} onClick={() => setTab(t.value)}>
                {t.label}
              </button>
            ))}
          </div>
          <label className="bomba-search">
            <TbSearch aria-hidden="true" />
            <input type="search" value={search} placeholder="Nomi bo'yicha qidirish" aria-label="Viktorina qidirish" onChange={(e) => setSearch(e.target.value)} />
          </label>
        </div>

        {query.isPending ? (
          <p className="bomba-note">Yuklanmoqda…</p>
        ) : query.isError ? (
          <p className="bomba-note">
            Ro'yxatni yuklab bo'lmadi.{" "}
            <button type="button" onClick={() => query.refetch()}>
              Qayta urinish
            </button>
          </p>
        ) : quizzes.length === 0 ? (
          <p className="bomba-note">
            {search ? "Bunday viktorina topilmadi." : "Hali viktorinangiz yo'q. Yangisini tuzing yoki \"Ommaviy\" bo'limidan tanlang."}
          </p>
        ) : (
          <ul className="bomba-quizzes" role="radiogroup" aria-label="Viktorina tanlash">
            {quizzes.map((q) => (
              <li key={q._id}>
                <button type="button" role="radio" aria-checked={picked?._id === q._id} className={`no-glass ${picked?._id === q._id ? "is-active" : ""}`} onClick={() => setPicked(q)}>
                  <span className="bomba-quizzes__mark" aria-hidden="true">
                    <TbCheck />
                  </span>
                  <span>
                    <strong>{q.title}</strong>
                    <small>{q.questionCount || q.questions?.length || 0} ta savol</small>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="bomba-panel bomba-panel--start">
        <div>
          <h2>Bomba tezligi</h2>
          <div className="bomba-segment" role="radiogroup" aria-label="Bomba tezligi">
            {SPEEDS.map((s) => (
              <button key={s.value} type="button" role="radio" aria-checked={speed === s.value} className={`no-glass ${speed === s.value ? "is-active" : ""}`} onClick={() => setSpeed(s.value)}>
                {s.label}
              </button>
            ))}
          </div>
          <p>{SPEEDS.find((s) => s.value === speed).hint}</p>
        </div>
        <button type="button" className="ui-btn ui-btn--primary bomba-setup__create" onClick={create} disabled={!picked || creating}>
          <TbBomb aria-hidden="true" />
          {creating ? "Ochilmoqda…" : picked ? "Xona ochish" : "Avval viktorina tanlang"}
        </button>
      </section>
    </div>
  );
}
