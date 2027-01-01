import { Fragment } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  TbCheck,
  TbChevronDown,
  TbDiamond,
  TbMinus,
  TbRefresh,
} from "react-icons/tb";
import { getProStatus } from "../../api/proApi.js";
import EmptyState from "../../components/EmptyState/EmptyState.jsx";
import { formatSum } from "../../utils/format.js";
import "./pro.css";

const DAY_MS = 24 * 60 * 60 * 1000;

const formatDate = (value) =>
  new Date(value).toLocaleDateString("ru-RU", { timeZone: "Asia/Tashkent" });

const USAGE_NAMES = {
  quizzes: "Viktorinalar",
  tutor: "AI Tutor darslari",
  aiQuiz: "AI bilan savol tuzish",
  slides: "AI taqdimotlar",
};
const PERIOD_LABELS = { day: "Bugun yana", month: "Bu oy yana", total: "Yana" };
/** Limit tugaganda: qachon yangilanadi ("jami" limit o'zi yangilanmaydi). */
const FULL_LABELS = {
  day: "Tugadi, ertaga yangilanadi",
  month: "Tugadi, keyingi oy yangilanadi",
  total: "Limit tugadi",
};

const freeFeatures = (free) => [
  "Cheksiz jonli o‘yin va baraban",
  `${free.quizzes} tagacha viktorina saqlash`,
  `Oyiga ${free.tutor} ta AI Tutor darsi`,
  `Kuniga ${free.aiQuiz} marta AI bilan Viktorina tuzish`,
  `Jami ${free.slides} ta AI taqdimot`,
];

const proFeatures = (pro) => [
  `${pro.quizzes} tagacha viktorina saqlash`,
  `Oyiga ${pro.tutor} ta AI Tutor darsi`,
  `Kuniga ${pro.aiQuiz} marta AI bilan Viktorina tuzish`,
  `Oyiga ${pro.slides} ta AI taqdimot, ${pro.maxSlides} slaydgacha`,
  "O‘yin natijalari Excel faylda yuklab olish.",
];

/** Tariflar farqi, guruhlarga bo'lingan. true/false — bor yoki yo'q. */
const comparisonGroups = ({ free, pro }) => [
  [
    "Viktorina va o‘yinlar",
    [
      ["Jonli o‘yin va baraban", "Cheksiz", "Cheksiz"],
      ["Saqlanadigan viktorinalar", `${free.quizzes} ta`, `${pro.quizzes} ta`],
      ["O‘yinlar tarixi va hisoboti", true, true],
      ["Natijalarni Excel’da yuklash", false, true],
    ],
  ],
  [
    "Sun’iy intellekt",
    [
      ["AI Tutor darslari", `${free.tutor} ta / oy`, `${pro.tutor} ta / oy`],
      [
        "AI bilan savol tuzish",
        `${free.aiQuiz} ta / kun`,
        `${pro.aiQuiz} ta / kun`,
      ],
      ["AI taqdimotlar", `jami ${free.slides} ta`, `${pro.slides} ta / oy`],
      [
        "Bitta taqdimotdagi slaydlar",
        `${free.maxSlides} tagacha`,
        `${pro.maxSlides} tagacha`,
      ],
    ],
  ],
  ["Profil", [["Ism yonida Pro belgisi", false, true]]],
];

/** Javoblar serverdagi haqiqiy tartibga mos (server/bot/pro.js, planService.js). */
const faqItems = ({ price, periodDays, limits }) => [
  [
    "To‘lov qanday qilinadi?",
    `Tarif tugmasi Telegram botni ochadi. Botda so‘rov yuborasiz, ${formatSum(price)} so‘m o‘tkazasiz va chek rasmini shu chatga yuborasiz.`,
  ],
  [
    "Pro qachon yoqiladi?",
    `Admin to‘lovni tekshirgach, hisobingizga ${periodDays} kun qo‘shiladi va botdan xabar keladi.`,
  ],
  [
    "Pul har oy avtomatik yechiladimi?",
    "Yo‘q. To‘lov bir martalik, davom ettirish uchun o‘zingiz uzaytirasiz.",
  ],
  [
    "Muddat tugamasdan uzaytirsam, qolgan kunlar kuyadimi?",
    `Yo‘q. Yangi ${periodDays} kun qolgan kunlaringiz ustiga qo‘shiladi.`,
  ],
  [
    "Pro tugasa, viktorinalarim o‘chadimi?",
    `Yo‘q, hammasi saqlanib qoladi. Faqat ular ${limits.free.quizzes} tadan ko‘p bo‘lsa, yangisini qo‘shib bo‘lmaydi.`,
  ],
];

function Features({ title, items }) {
  return (
    <div className="pro-plan__features">
      <h3>{title}</h3>
      <ul>
        {items.map((text) => (
          <li key={text}>
            <TbCheck aria-hidden="true" />
            {text}
          </li>
        ))}
      </ul>
    </div>
  );
}

function FreePlan({ data }) {
  return (
    <section className="pro-plan" aria-labelledby="plan-free">
      <h2 className="pro-plan__name" id="plan-free">
        Bepul
      </h2>
      <p className="pro-plan__price">
        0 <span className="pro-plan__unit">so‘m, muddatsiz</span>
      </p>
      <p className="pro-plan__for">
        Hatify bilan tanishayotgan ustozlar uchun.
      </p>
      <p className="pro-plan__action pro-plan__action--current">
        {data.isPro ? "Pro tarkibiga kiradi" : "Hozirgi tarifingiz"}
      </p>
      <p className="pro-plan__note">To‘lov talab qilinmaydi</p>
      <Features
        title="Bepul tarifga kiradi:"
        items={freeFeatures(data.limits.free)}
      />
    </section>
  );
}

/** Pro egasida narx o'rnida qolgan muddat turadi. */
function ProPlan({ data, now }) {
  const { price, fullPrice, periodDays, isPro, proUntil, buyUrl, limits } =
    data;
  const discount =
    fullPrice > price ? Math.floor((1 - price / fullPrice) * 100) : 0;
  const lifetime = isPro && !proUntil;
  const daysLeft = proUntil
    ? Math.max(1, Math.ceil((new Date(proUntil) - now) / DAY_MS))
    : 0;
  const canBuy = Boolean(buyUrl) && !lifetime;
  const tag = isPro ? "Faol" : discount > 0 && `${discount}% chegirma`;
  return (
    <section className="pro-plan pro-plan--pro" aria-labelledby="plan-pro">
      <h2 className="pro-plan__name" id="plan-pro">
        Pro
        {tag && <span className="pro-plan__tag">{tag}</span>}
      </h2>
      {isPro ? (
        <p className="pro-plan__price">
          {lifetime ? "Umrbod" : daysLeft}
          {!lifetime && (
            <span className="pro-plan__unit">
              kun qoldi, {formatDate(proUntil)} gacha
            </span>
          )}
        </p>
      ) : (
        <p className="pro-plan__price">
          {formatSum(price)}
          <span className="pro-plan__unit">
            {discount > 0 && (
              <>
                <span className="sr-only">Asosiy narxi</span>
                <s>{formatSum(fullPrice)}</s>
              </>
            )}
            so‘m / {periodDays} kun
          </span>
        </p>
      )}
      <p className="pro-plan__for">Muntazam dars o‘tadigan ustozlar uchun.</p>
      {canBuy ? (
        <a
          className="pro-plan__action pro-plan__action--buy"
          href={buyUrl}
          target="_blank"
          rel="noreferrer"
        >
          {isPro ? "Uzaytirish" : "Pro’ga o‘tish"}
        </a>
      ) : (
        <p className="pro-plan__action pro-plan__action--current">
          {isPro ? "Hozirgi tarifingiz" : "Sotuv vaqtincha yopiq"}
        </p>
      )}
      <p className="pro-plan__note">
        {lifetime
          ? "Muddati cheklanmagan"
          : isPro
            ? `${formatSum(price)} so‘m, yana ${periodDays} kun qo‘shiladi`
            : "Bir martalik to‘lov, avtomatik yechilmaydi"}
      </p>
      <Features
        title="Bepul tarifdagi hammasi, yana:"
        items={proFeatures(limits.pro)}
      />
    </section>
  );
}

function Usage({ usage }) {
  return (
    <section className="pro-section" aria-labelledby="pro-usage-title">
      <h2 id="pro-usage-title">Sizning limitlaringiz</h2>
      <ul className="pro-usage">
        {Object.entries(USAGE_NAMES).map(([kind, name]) => {
          const { used, limit, period } = usage[kind];
          const full = used >= limit;
          return (
            <li key={kind} className={full ? "is-full" : undefined}>
              <span className="pro-usage__name">{name}</span>
              <span className="pro-usage__count">
                <strong>{used}</strong> / {limit}
              </span>
              <progress value={used} max={limit} aria-label={name} />
              <small>
                {full
                  ? FULL_LABELS[period]
                  : `${PERIOD_LABELS[period]} ${limit - used} ta qoldi`}
              </small>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function PlanValue({ value }) {
  if (typeof value === "string") return value;
  return (
    <>
      {value ? (
        <TbCheck className="pro-table__yes" aria-hidden="true" />
      ) : (
        <TbMinus aria-hidden="true" />
      )}
      <span className="sr-only">{value ? "Bor" : "Yo‘q"}</span>
    </>
  );
}

function Comparison({ limits }) {
  return (
    <section className="pro-section" aria-labelledby="pro-compare-title">
      <h2 id="pro-compare-title">Tariflarni taqqoslash</h2>
      <table className="pro-table" aria-labelledby="pro-compare-title">
        <thead>
          <tr>
            <td />
            <th scope="col">Bepul</th>
            <th scope="col">Pro</th>
          </tr>
        </thead>
        <tbody>
          {comparisonGroups(limits).map(([group, rows]) => (
            <Fragment key={group}>
              <tr className="pro-table__group">
                <th scope="colgroup" colSpan={3}>
                  {group}
                </th>
              </tr>
              {rows.map(([name, free, pro]) => (
                <tr key={name}>
                  <th scope="row">{name}</th>
                  <td>
                    <PlanValue value={free} />
                  </td>
                  <td>
                    <PlanValue value={pro} />
                  </td>
                </tr>
              ))}
            </Fragment>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function Faq({ data }) {
  return (
    <section className="pro-section" aria-labelledby="pro-faq-title">
      <h2 id="pro-faq-title">Ko‘p so‘raladigan savollar</h2>
      <div className="pro-faq">
        {faqItems(data).map(([question, answer]) => (
          <details key={question}>
            <summary>
              {question}
              <TbChevronDown aria-hidden="true" />
            </summary>
            <p>{answer}</p>
          </details>
        ))}
      </div>
    </section>
  );
}

/** /pro — tariflar, joriy limitlar, batafsil taqqoslash va savol-javoblar. */
export default function Pro() {
  const query = useQuery({
    queryKey: ["proStatus"],
    queryFn: getProStatus,
    // Telegram'da to'lab qaytganda holat darhol yangilansin
    staleTime: 0,
    refetchOnWindowFocus: true,
  });
  const { data } = query;

  return (
    <div className="ui-page pro-page">
      <header className="pro-header">
        <span className="pro-header__label">
          <TbDiamond aria-hidden="true" /> Tariflar
        </span>
        <h1>
          {data?.isPro ? "Sizda Hatify Pro faol" : "Har bir ustozga mos tarif"}
        </h1>
        <p>
          {data?.isPro
            ? "Obuna muddati va limitlaringiz shu yerda."
            : "Bepul boshlang, darslaringiz ko‘payganda istalgan payt Pro’ga o‘ting."}
        </p>
      </header>
      {data ? (
        <>
          <div className="pro-plans">
            <FreePlan data={data} />
            <ProPlan data={data} now={query.dataUpdatedAt} />
          </div>
          <Usage usage={data.usage} />
          <Comparison limits={data.limits} />
          <Faq data={data} />
        </>
      ) : query.isError ? (
        <EmptyState
          tone="danger"
          sticker="offline"
          title="Tariflarni yuklab bo‘lmadi"
          description={query.error?.message}
          action={
            <button
              type="button"
              className="ui-btn ui-btn--ghost"
              onClick={() => query.refetch()}
            >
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
