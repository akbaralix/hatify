import { Link } from "react-router-dom";
import {
  TbArrowRight,
  TbBolt,
  TbCheck,
  TbCoin,
  TbDeviceMobile,
  TbHeart,
  TbLanguage,
  TbLayoutGrid,
  TbShieldCheck,
  TbSparkles,
  TbUserOff,
  TbX,
} from "react-icons/tb";
import LandingShell, { PageHero, SectionHead } from "../LandingShell.jsx";
import { CardGrid, Faq, FactStrip, Tile } from "./blocks.jsx";
import "./landingPages.css";
import artOzbekSinf from "../../../assets/images/illustrations/stickers/ozbek-sinf.webp";
import artOldinKeyin from "../../../assets/images/illustrations/stickers/oldin-keyin.webp";
import artOylayotgan from "../../../assets/images/illustrations/stickers/oylayotgan.webp";

const FACTS = [
  { value: "0 so'm", label: "boshlash uchun" },
  { value: "1 daqiqa", label: "ro'yxatdan o'tishga" },
  { value: "PIN", label: "o'quvchiga yetarli" },
  { value: "100%", label: "o'zbek tilida" },
];

/** Eng kuchli tomonlar — katta kartochkalar. */
const PILLARS = [
  {
    Icon: TbLanguage,
    tile: "violet",
    title: "To'liq o'zbek tilida",
    text: "Interfeys, AI tuzgan savollar va yordamchi matnlar — hammasi ona tilimizda. Tarjima qilingan xorijiy sayt emas, o'zbek o'qituvchisi uchun yaratilgan platforma.",
  },
  {
    Icon: TbSparkles,
    tile: "orange",
    title: "AI har qadamda yordam beradi",
    text: "Mavzudan, PowerPoint taqdimotdan yoki PDF darslikdan savollar; mavzudan to'liq slayd taqdimoti; dars materiali bo'yicha sinfga ovozli dars o'tadigan AI ustoz. Tayyorgarlik soatlar emas, daqiqalar oladi.",
  },
  {
    Icon: TbUserOff,
    tile: "green",
    title: "O'quvchiga akkaunt kerak emas",
    text: "Kod kiritildi — o'yin boshlandi. Parol, email yoki ilova yuklash yo'q. Dars vaqti texnik muammolarga emas, bilimga sarflanadi.",
  },
];

const MORE = [
  {
    Icon: TbLayoutGrid,
    tile: "blue",
    title: "Hammasi bitta joyda",
    text: "Viktorina, baraban, To'g'ri/Noto'g'ri, slaydlar, AI ustoz va reyting — bir nechta saytlar orasida yugurish shart emas.",
  },
  {
    Icon: TbBolt,
    tile: "red",
    title: "Tez va barqaror",
    text: "Jonli o'yinlar bir vaqtning o'zida ko'plab sinflarda uzilishlarsiz ishlashi uchun sinovdan o'tkazilgan.",
  },
  {
    Icon: TbDeviceMobile,
    tile: "orange",
    title: "Har qanday qurilma",
    text: "Eski telefondan tortib interaktiv doskagacha — brauzer bo'lsa, Hatify ishlaydi.",
  },
  {
    Icon: TbShieldCheck,
    tile: "green",
    title: "Ishonchli kirish",
    text: "Google yoki Telegram orqali xavfsiz kirish. O'quvchilardan shaxsiy ma'lumot so'ralmaydi.",
  },
  {
    Icon: TbCoin,
    tile: "violet",
    title: "Bepul boshlang",
    text: "Asosiy imkoniyatlar bepul. Pro tarif faqat qo'shimcha imkoniyatlar kerak bo'lganda.",
  },
  {
    Icon: TbHeart,
    tile: "pink",
    title: "Doimiy rivojlanadi",
    text: "Yangi imkoniyatlar muntazam qo'shiladi — masalan, yaqinda dars materiali bo'yicha sinfga ovozli dars o'tadigan Hatify AI Tutor paydo bo'ldi.",
  },
];

const COMPARE = [
  ["Savollar tayyorlash", "Qo'lda, soatlab", "AI bilan, daqiqalarda"],
  ["Qatnashuvchilar", "Qo'l ko'targan 2–3 o'quvchi", "Butun sinf bir vaqtda"],
  ["Natijalarni tekshirish", "Darsdan keyin, qog'ozda", "O'yin davomida, avtomatik"],
  ["O'quvchi motivatsiyasi", "Baho uchun", "XP, reyting va bellashuv"],
  ["Mavjud taqdimotlar", "Faqat ko'rsatiladi", "Bir bosishda viktorinaga aylanadi"],
  ["Tayyor materiallar", "Har safar noldan", "Ommaviy kutubxonadan tanlash"],
  ["Yangi mavzuni tushuntirish", "Faqat o'qituvchining o'zi", "Sinfda yordamchi AI ustoz bilan birga"],
];

const FAQ = [
  {
    q: "Hatify boshqa xorijiy viktorina platformalaridan nimasi bilan farq qiladi?",
    a: "Hatify to'liq o'zbek tilida va o'zbek maktablari uchun yaratilgan: AI o'zbekcha savollar tuzadi, interfeys tushunarli, o'quvchilar esa akkauntsiz qo'shiladi. Bundan tashqari viktorina, baraban, slaydlar va sinf uchun ovozli AI ustoz bitta platformada jamlangan.",
  },
  {
    q: "Internet sekin bo'lsa ham ishlaydimi?",
    a: "Ha. Jonli o'yin kam trafik sarflaydi. Agar o'quvchining interneti uzilib qolsa, sahifani qayta ochganda o'yin to'xtagan joyidan davom etadi.",
  },
  {
    q: "Pro tarif nima beradi?",
    a: "Asosiy imkoniyatlar hamma uchun bepul. Pro tarif kattaroq slayd taqdimotlari (15–20 slayd) kabi qo'shimcha imkoniyatlarni ochadi va profilda maxsus belgi beradi.",
  },
  {
    q: "Kimlar foydalanishi mumkin?",
    a: "Maktab o'qituvchilari, repetitorlar, o'quv markazlari, universitet o'qituvchilari va hatto do'stlar davrasida bellashmoqchi bo'lganlar — hamma uchun.",
  },
];

export default function NegaHatify() {
  return (
    <LandingShell>
      <PageHero
        badge="Nega Hatify"
        BadgeIcon={TbHeart}
        title="O'zbek sinfi uchun yaratilgan"
        accent="interaktiv dars platformasi"
        lead="Xorijiy xizmatlarning tarjimasi emas — o'qituvchilarimizning haqiqiy ehtiyojlaridan kelib chiqib qurilgan. Mana bizning eng kuchli tomonlarimiz."
      >
        <FactStrip items={FACTS} />
        <img
          className="lp-hero-art"
          src={artOzbekSinf}
          alt="O'qituvchi Hatify'ni ekranda ko'rsatmoqda, o'quvchilar telefonda javob bermoqda"
          decoding="async"
        />
      </PageHero>

      <section className="landing-section lp-section-tight">
        <div className="landing-container">
          <div className="lp-pillars">
            {PILLARS.map(({ Icon, tile, title, text }, i) => (
              <article key={title} className="landing-card lp-pillar">
                <span className="lp-pillar-num" aria-hidden="true">
                  0{i + 1}
                </span>
                <Tile Icon={Icon} tile={tile} size="lg" />
                <h3>{title}</h3>
                <p>{text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="landing-section landing-section--soft">
        <div className="landing-container">
          <SectionHead
            eyebrow="Taqqoslash"
            title="Oddiy dars va Hatify bilan dars"
            text="Bir xil 45 daqiqa — butunlay boshqa natija."
          />
          <img
            className="lp-compare-art"
            src={artOldinKeyin}
            alt="Oldin: zerikkan sinf. Keyin: Hatify bilan quvnoq va faol sinf"
            loading="lazy"
            decoding="async"
          />
          <div className="lp-compare-wrap">
            <table className="lp-compare">
              <thead>
                <tr>
                  <th scope="col">
                    <span className="sr-only">Mezon</span>
                  </th>
                  <th scope="col">Odatdagi usul</th>
                  <th scope="col" className="is-hatify">
                    Hatify bilan
                  </th>
                </tr>
              </thead>
              <tbody>
                {COMPARE.map(([label, before, after]) => (
                  <tr key={label}>
                    <th scope="row">{label}</th>
                    <td data-label="Odatdagi usul">
                      <span className="lp-compare-cell">
                        <TbX className="lp-compare-icon is-no" aria-hidden="true" />
                        {before}
                      </span>
                    </td>
                    <td className="is-hatify" data-label="Hatify bilan">
                      <span className="lp-compare-cell">
                        <TbCheck className="lp-compare-icon is-yes" aria-hidden="true" />
                        {after}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="landing-section">
        <div className="landing-container">
          <SectionHead eyebrow="Yana afzalliklar" title="Kichik, lekin muhim farqlar" />
          <CardGrid items={MORE} />
          <div className="landing-more">
            <Link to="/imkoniyatlar" className="landing-btn landing-btn--ghost">
              Barcha imkoniyatlar
              <TbArrowRight aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>

      <section className="landing-section landing-section--soft">
        <div className="landing-container lp-faq-wrap">
          <div className="lp-faq-side">
            <img
              className="lp-faq-art"
              src={artOylayotgan}
              alt=""
              aria-hidden="true"
              loading="lazy"
              decoding="async"
            />
            <SectionHead eyebrow="Savol-javob" title="Hali ham ikkilanyapsizmi?" />
          </div>
          <Faq items={FAQ} />
        </div>
      </section>
    </LandingShell>
  );
}
