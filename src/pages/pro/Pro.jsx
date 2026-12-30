import { useQuery } from "@tanstack/react-query";
import { TbBrandTelegram, TbCheck, TbRefresh } from "react-icons/tb";
import { getProStatus } from "../../api/proApi.js";
import EmptyState from "../../components/EmptyState/EmptyState.jsx";
import PageHeader from "../../components/PageHeader/PageHeader.jsx";
import ProBadge from "../../components/ProBadge/ProBadge.jsx";
import SectionHeader from "../../components/SectionHeader/SectionHeader.jsx";
import { formatSum } from "../../utils/format.js";
import "./pro.css";

const formatDate = (value) =>
  new Date(value).toLocaleDateString("ru-RU", { timeZone: "Asia/Tashkent" });

const planFeatures = (limits, slidesPeriod) => [
  `Viktorinalar: ${limits.quizzes} tagacha`,
  "Jonli o‘yin va baraban cheksiz",
  "O‘yinlar tarixi va hisoboti",
  `AI Tutor: oyiga ${limits.tutor} ta dars`,
  `AI bilan savol tuzish: kuniga ${limits.aiQuiz} marta`,
  `AI taqdimot: ${slidesPeriod} ${limits.slides} ta, ${limits.maxSlides} slaydgacha`,
];

const USAGE_LABELS = {
  quizzes: "Viktorinalar",
  tutor: "AI Tutor darslari",
  aiQuiz: "AI bilan savol tuzish",
  slides: "AI taqdimotlar",
};

const PERIOD_LABELS = { day: "bugun", month: "bu oy", total: "jami" };

function PlanCard({ name, price, fullPrice, period, features, highlighted, children }) {
  const discount = fullPrice > price ? Math.floor((1 - price / fullPrice) * 100) : 0;
  return (
    <section className={`pro-plan ${highlighted ? "pro-plan--highlighted" : ""}`.trim()} aria-label={name}>
      <h2 className="pro-plan__name">{name}</h2>
      <div>
        {discount > 0 && (
          <p className="pro-plan__discount">
            <span className="sr-only">Asosiy narxi</span>
            <s>{formatSum(fullPrice)} so‘m</s>
            <strong>{discount}% chegirma</strong>
          </p>
        )}
        <p className="pro-plan__price">
          {formatSum(price)} <span>{period}</span>
        </p>
      </div>
      <ul className="pro-plan__features">
        {features.map((text) => (
          <li key={text}>
            <TbCheck aria-hidden="true" /> {text}
          </li>
        ))}
      </ul>
      {children}
    </section>
  );
}

function Usage({ usage }) {
  return (
    <section className="pro-usage" aria-labelledby="pro-usage-title">
      <SectionHeader id="pro-usage-title" title="Limitingiz" />
      <ul className="pro-usage__list">
        {Object.entries(USAGE_LABELS).map(([kind, name]) => {
          const { used, limit, period } = usage[kind];
          const label = `${name}, ${PERIOD_LABELS[period]}`;
          return (
            <li key={kind}>
              <span>{label}</span>
              <strong>
                {used} / {limit}
              </strong>
              <progress value={used} max={limit} aria-label={label} />
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function ProContent({ data }) {
  const { price, fullPrice, periodDays, limits, isPro, proUntil, usage, buyUrl } = data;
  const lifetime = isPro && !proUntil;
  return (
    <>
      {isPro && (
        <p className="pro-active" role="status">
          <ProBadge className="pro-badge--flush" />
          {lifetime ? "Sizda umrbod Pro faol." : `Pro faol: ${formatDate(proUntil)} gacha.`}
        </p>
      )}

      <div className="pro-plans">
        <PlanCard name="Bepul" price={0} period="so‘m" features={planFeatures(limits.free, "jami")} />
        <PlanCard
          highlighted
          name="Pro"
          price={price}
          fullPrice={fullPrice}
          period="so‘m / oy"
          features={[...planFeatures(limits.pro, "oyiga"), "O‘yin natijalari Excel faylda", "Ismingiz yonida Pro belgisi"]}
        >
          {!lifetime && buyUrl && (
            <>
              <a className="ui-btn ui-btn--primary pro-plan__buy" href={buyUrl} target="_blank" rel="noreferrer">
                <TbBrandTelegram aria-hidden="true" />
                {isPro ? "Uzaytirish" : "Pro olish"}
              </a>
              <p className="pro-plan__note">
                To‘lov Telegram bot orqali. Admin to‘lovni tekshirgach, Pro {periodDays} kunga yoqiladi.
                {isPro && " Qolgan kunlaringiz saqlanadi."}
              </p>
            </>
          )}
        </PlanCard>
      </div>

      <Usage usage={usage} />
    </>
  );
}

/** /pro — tariflar, joriy limit va Pro obunani olish. */
export default function Pro() {
  const query = useQuery({
    queryKey: ["proStatus"],
    queryFn: getProStatus,
    // Telegram'da to'lab qaytganda holat darhol yangilansin
    staleTime: 0,
    refetchOnWindowFocus: true,
  });

  return (
    <div className="ui-page pro-page">
      <PageHeader title="Hatify Pro" subtitle="Viktorinalar, AI Tutor, AI savollar va taqdimotlar uchun kattaroq limit" />
      {query.data ? (
        <ProContent data={query.data} />
      ) : query.isError ? (
        <EmptyState
          tone="danger"
          sticker="thinking"
          title="Tariflarni yuklab bo‘lmadi"
          description={query.error?.message}
          action={
            <button type="button" className="ui-btn ui-btn--ghost" onClick={() => query.refetch()}>
              <TbRefresh aria-hidden="true" /> Qayta urinish
            </button>
          }
        />
      ) : (
        <div className="pro-plans" aria-busy="true">
          <div className="skeleton pro-plan__skeleton" />
          <div className="skeleton pro-plan__skeleton" />
        </div>
      )}
    </div>
  );
}
