import { Link } from "react-router-dom";
import {
  TbArrowRight,
  TbBooks,
  TbChartBar,
  TbClockHour4,
  TbFileText,
  TbHandClick,
  TbSchool,
  TbUsersGroup,
} from "react-icons/tb";
import LandingShell, { SectionHead } from "../LandingShell.jsx";
import { CardGrid, CheckList, Faq, Steps } from "./blocks.jsx";
import { LiveQuizMock } from "./mocks.jsx";
import "./landingPages.css";
import artOylayotgan from "../../../assets/images/illustrations/stickers/oylayotgan.webp";
import artKiring from "../../../assets/images/illustrations/steps/kiring.webp";
import artYarating from "../../../assets/images/illustrations/steps/yarating.webp";
import artBoshlang from "../../../assets/images/illustrations/steps/boshlang.webp";
import artNatija from "../../../assets/images/illustrations/steps/natija.webp";

const BENEFITS = [
  {
    Icon: TbClockHour4,
    tile: "orange",
    title: "Tayyorgarlikka kamroq vaqt",
    text: "AI mavzu, slayd yoki PDF'dan savollarni bir necha soniyada tuzadi. Siz faqat tekshirib, kerakli joyini to'g'rilaysiz.",
  },
  {
    Icon: TbUsersGroup,
    tile: "green",
    title: "Butun sinf faol",
    text: "Har bir o'quvchi o'z telefonidan javob beradi — faqat oldingi partadagilar emas, hamma qatnashadi.",
  },
  {
    Icon: TbChartBar,
    tile: "blue",
    title: "Bilimni darhol ko'rasiz",
    text: "Qaysi savolda sinf qiynalganini o'yin davomida ko'rasiz va mavzuni shu zahoti qayta tushuntira olasiz.",
  },
  {
    Icon: TbBooks,
    tile: "violet",
    title: "Tayyor kutubxona",
    text: "Vaqt yetmaganda ommaviy kutubxonadagi tayyor viktorinalardan foydalaning yoki o'zingiznikini ulashing.",
  },
  {
    Icon: TbFileText,
    tile: "red",
    title: "Mavjud materiallaringiz ishlaydi",
    text: "Yillar davomida tayyorlagan PowerPoint va PDF materiallaringizdan bir bosishda viktorina tuziladi, AI ustoz esa ular asosida sinfingizga ovozli dars o'tadi.",
  },
  {
    Icon: TbHandClick,
    tile: "pink",
    title: "O'rganish oson",
    text: "Murakkab sozlamalar yo'q. Birinchi viktorinangizni 5 daqiqadan kam vaqtda yaratib, o'yinni boshlaysiz.",
  },
];

const LESSON_FLOW = [
  {
    time: "Dars boshida",
    tile: "green",
    title: "Takrorlash",
    text: "O'tgan mavzu bo'yicha 5 ta To'g'ri/Noto'g'ri savol — sinf darhol darsga kirishadi.",
  },
  {
    time: "Yangi mavzuda",
    tile: "pink",
    title: "AI ustoz bilan tushuntirish",
    text: "Hatify AI Tutor'ni yoqing: u materialingiz bo'yicha mavzuni sinfga ovozda tushuntiradi va savollarga javob beradi.",
  },
  {
    time: "Dars o'rtasida",
    tile: "blue",
    title: "Faollashtirish",
    text: "Baraban bilan tasodifiy o'quvchini tanlang yoki yangi mavzu taqdimotini slaydlarda ko'rsating.",
  },
  {
    time: "Dars oxirida",
    tile: "orange",
    title: "Mustahkamlash",
    text: "Jonli viktorina bilan yangi mavzuni tekshiring — natijalar kim nimani tushunganini ko'rsatadi.",
  },
  {
    time: "Imtihon oldidan",
    tile: "violet",
    title: "Tayyorgarlik",
    text: "Bob yoki chorak bo'yicha katta viktorina o'tkazing. Reyting o'quvchilarni qayta-qayta o'ynashga undaydi.",
  },
];

const STEPS = [
  {
    art: artKiring,
    title: "Kiring",
    text: "Google yoki Telegram orqali bir daqiqada ro'yxatdan o'ting.",
  },
  {
    art: artYarating,
    title: "Viktorina yarating",
    text: "Savollarni o'zingiz yozing, AI'dan so'rang yoki slayd/PDF yuklang.",
  },
  {
    art: artBoshlang,
    title: "O'yinni boshlang",
    text: "Ekranni proyektorga chiqaring — o'quvchilar PIN-kodni kiritadi.",
  },
  {
    art: artNatija,
    title: "Natijani ko'ring",
    text: "G'oliblar e'lon qilinadi, siz esa sinf bilimining manzarasini olasiz.",
  },
];

const FAQ = [
  {
    q: "Hatify'dan foydalanish pullikmi?",
    a: "Yo'q, ro'yxatdan o'tish va asosiy imkoniyatlar — viktorina yaratish, jonli o'yin, baraban, AI yordamida savol tuzish — bepul. Pro tarif katta hajmdagi slayd taqdimotlari kabi qo'shimcha imkoniyatlar beradi.",
  },
  {
    q: "O'quvchilar ro'yxatdan o'tishi kerakmi?",
    a: "Yo'q. O'quvchi faqat ekrandagi PIN-kodni kiritadi, ismini yozadi va o'yinga qo'shiladi. Hech qanday akkaunt yoki ilova talab qilinmaydi.",
  },
  {
    q: "Sinfda kompyuter va proyektor bo'lishi shartmi?",
    a: "Eng qulayi — savollarni katta ekranga chiqarish. Lekin proyektor bo'lmasa ham o'ynash mumkin: savollar o'quvchilarning telefonida ham ko'rinadi.",
  },
  {
    q: "AI tuzgan savollar to'g'riligiga ishonsa bo'ladimi?",
    a: "AI odatda sifatli savollar tuzadi, ammo har doim ko'zdan kechirishni tavsiya qilamiz. Har bir savol, variant va to'g'ri javobni o'yindan oldin tahrirlash mumkin.",
  },
  {
    q: "AI ustoz darsda qanday yordam beradi?",
    a: "Dars slaydi yoki PDF faylini Hatify AI Tutor'ga yuklaysiz va darsda yoqib qo'yasiz. AI ustoz mavzuni butun sinfga ovozda tushuntiradi, talabalarning savollariga javob beradi, oxirida 3–4 talaba bilan savol-javob qilib, har biriga alohida baho qo'yadi. Baholar va hisobot faqat sizga ko'rinadi. Sinfda karnay va mikrofon bo'lsa yetarli, o'quvchilarga akkaunt kerak emas.",
  },
  {
    q: "Qaysi fanlar uchun mos?",
    a: "Istalgan fan uchun: matematika, ona tili, ingliz tili, tarix, biologiya, fizika va boshqalar. Savollarni siz yoki AI istalgan mavzuda tuza oladi.",
  },
  {
    q: "Viktorinamni boshqa o'qituvchilar bilan ulasha olamanmi?",
    a: "Ha. Viktorinani ommaviy qilib qo'ysangiz, u ommaviy kutubxonada chiqadi va boshqa o'qituvchilar undan o'z darsida foydalana oladi.",
  },
];

export default function Oqituvchilar() {
  return (
    <LandingShell
      cta={{
        title: "Birinchi jonli darsingizni bugun o'tkazing",
        text: "Ro'yxatdan o'ting, viktorina yarating va sinfingizni hayratda qoldiring.",
        withJoin: false,
      }}
    >
      <section className="landing-hero">
        <div className="landing-container landing-hero-inner">
          <div className="landing-hero-text">
            <span className="landing-badge">
              <TbSchool aria-hidden="true" />
              O'qituvchilar uchun
            </span>
            <h1>Darsga tayyorlanish{"\u00a0"}— daqiqalarda, natija{"\u00a0"}— darhol</h1>
            <p className="landing-lead">
              Hatify o'qituvchining eng qimmat resursi — vaqtni tejaydi.
              Savollarni AI tuzadi, o'yinni sinf o'ynaydi, siz esa kim nimani
              o'zlashtirganini real vaqtda ko'rasiz.
            </p>
            <div className="landing-hero-actions">
              <Link
                to="/login"
                className="landing-btn landing-btn--primary landing-btn--lg"
              >
                Bepul boshlash
                <TbArrowRight aria-hidden="true" />
              </Link>
              <Link
                to="/imkoniyatlar"
                className="landing-btn landing-btn--ghost landing-btn--lg"
              >
                Imkoniyatlarni ko'rish
              </Link>
            </div>
            <CheckList
              items={[
                "Bepul va o'zbek tilida",
                "O'quvchilar uchun ro'yxatdan o'tish shart emas",
              ]}
            />
          </div>
          <div className="lp-hero-visual" aria-hidden="true">
            <LiveQuizMock />
          </div>
        </div>
      </section>

      <section className="landing-section landing-section--soft">
        <div className="landing-container">
          <SectionHead
            eyebrow="Afzalliklar"
            title="Nega o'qituvchilar Hatify'ni tanlaydi"
            text="Kundalik dars jarayonidagi eng og'riqli muammolarga oddiy yechimlar."
          />
          <CardGrid items={BENEFITS} />
        </div>
      </section>

      <section className="landing-section">
        <div className="landing-container">
          <SectionHead
            eyebrow="Darsda qo'llash"
            title="Darsning har bir bosqichida"
            text="Hatify'ni darsning istalgan qismiga moslashtirish mumkin."
          />
          <ol className="lp-timeline lp-timeline--5">
            {LESSON_FLOW.map(({ time, tile, title, text }) => (
              <li key={time} className="lp-timeline-item">
                <span className={`lp-timeline-dot lp-timeline-dot--${tile}`} />
                <span className="lp-timeline-time">{time}</span>
                <div className="landing-card lp-timeline-card">
                  <h3>{title}</h3>
                  <p>{text}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="landing-section landing-section--soft">
        <div className="landing-container">
          <SectionHead
            eyebrow="Qanday boshlash"
            title="To'rt qadamda birinchi jonli dars"
          />
          <Steps items={STEPS} />
        </div>
      </section>

      <section className="landing-section">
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
            <SectionHead
              eyebrow="Savol-javob"
              title="Ko'p so'raladigan savollar"
              text="Javob topa olmadingizmi? Bepul ro'yxatdan o'tib, o'zingiz sinab ko'ring — bu bir daqiqa vaqt oladi."
            />
          </div>
          <Faq items={FAQ} />
        </div>
      </section>
    </LandingShell>
  );
}
