import { Link } from "react-router-dom";
import {
  TbArrowRight,
  TbBackpack,
  TbBolt,
  TbDeviceMobile,
  TbFlame,
  TbMicrophone,
  TbMoodSmile,
  TbTrophy,
  TbUserCircle,
} from "react-icons/tb";
import LandingShell, { SectionHead } from "../LandingShell.jsx";
import JoinForm from "../JoinForm.jsx";
import LiveLeaderboard from "../LiveLeaderboard.jsx";
import { CardGrid, Faq, Showcase, Steps } from "./blocks.jsx";
import { LeaderboardMock, TutorMock } from "./mocks.jsx";
import "./landingPages.css";
import artPin from "../../../assets/images/illustrations/stickers/qadam-pin.webp";
import artIsm from "../../../assets/images/illustrations/stickers/qadam-ism.webp";
import artJavob from "../../../assets/images/illustrations/stickers/qadam-javob.webp";
import artOylayotgan from "../../../assets/images/illustrations/stickers/oylayotgan.webp";

const STEPS = [
  {
    art: artPin,
    title: "Kodni kiriting",
    text: "O'qituvchingiz ekranda ko'rsatgan PIN-kodni shu sahifada yoki hatify-uz.web.app/live da kiriting.",
  },
  {
    art: artIsm,
    title: "Avatar tanlang",
    text: "Ismingizni yozing va o'zingizga yoqqan avatarni yarating — u reytingda ko'rinadi.",
  },
  {
    art: artJavob,
    title: "Javob bering",
    text: "Savol chiqishi bilan to'g'ri variantni bosing. Qanchalik tez bo'lsangiz, shuncha ko'p ball!",
  },
];

const FUN = [
  {
    Icon: TbBolt,
    tile: "orange",
    title: "Tezlik ham muhim",
    text: "To'g'ri javob uchun ball beriladi, tez javob uchun esa qo'shimcha ball. Har soniya hisobda!",
  },
  {
    Icon: TbFlame,
    tile: "red",
    title: "🔥 Seriya",
    text: "Ketma-ket to'g'ri javob bering va olovli seriyangizni hammaga ko'rsating.",
  },
  {
    Icon: TbTrophy,
    tile: "violet",
    title: "XP va reyting",
    text: "Har bir o'yindan XP to'plang, profilingizni rivojlantiring va umumiy reytingda ko'tariling.",
  },
  {
    Icon: TbUserCircle,
    tile: "green",
    title: "O'z avataringiz",
    text: "Avatar studiyasida o'zingizga o'xshash yoki eng kulgili qahramonni yarating.",
  },
  {
    Icon: TbMoodSmile,
    tile: "pink",
    title: "Emoji reaksiyalar",
    text: "O'yin davomida 🔥 👏 🎉 reaksiyalarini yuboring — butun sinf ko'radi.",
  },
  {
    Icon: TbDeviceMobile,
    tile: "blue",
    title: "Hech narsa o'rnatmaysiz",
    text: "Istalgan telefon brauzeri yetarli. Internet uzilsa — qayta kiring, o'yin davom etadi.",
  },
];

const TUTOR = [
  {
    id: "ai-tutor",
    Icon: TbMicrophone,
    tile: "violet",
    eyebrow: "Hatify AI Tutor",
    badge: "Yangi",
    title: "Mavzu tushunarsiz qoldimi? AI\u00a0ustozdan so'rang",
    text: "Dars slaydi yoki darslik PDF'ini yuklang — AI ustoz mavzuni sizga oddiy tilda, jonli ovozli suhbatda tushuntiradi va hayotiy misollar keltiradi. Tushunmagan joyingizni istalgancha qayta so'rang.",
    points: [
      "Ustozning gapini istalgan payt bo'lib, savol berasiz",
      "Javobni ovoz bilan yoki yozib berasiz",
      "Og'zaki imtihon va 100 ballik hisobot: nimani takrorlash kerakligini bilib olasiz",
    ],
    link: { to: "/oyinlar/ai-tutor", label: "AI ustoz bilan dars boshlash" },
    Mock: TutorMock,
  },
];

const FAQ = [
  {
    q: "O'yinga qo'shilish uchun ro'yxatdan o'tishim kerakmi?",
    a: "Yo'q. PIN-kod va ismingiz yetarli. Ammo akkaunt ochsangiz, to'plagan XP'laringiz saqlanadi va umumiy reytingda qatnashasiz.",
  },
  {
    q: "PIN-kod ishlamayapti, nima qilay?",
    a: "Raqamlarni qayta tekshiring va o'qituvchingiz o'yinni boshlaganiga ishonch hosil qiling. O'yin tugagan bo'lsa, kod ham ishlamay qoladi.",
  },
  {
    q: "Telefonim eski, ishlaydimi?",
    a: "Ha, Hatify yengil va istalgan zamonaviy brauzerda ishlaydi. Maxsus ilova yuklab olish shart emas.",
  },
  {
    q: "O'zim ham viktorina yarata olamanmi?",
    a: "Albatta! Ro'yxatdan o'ting va do'stlaringiz uchun viktorina tuzing — AI savollarni tuzishga yordam beradi.",
  },
  {
    q: "Mavzuni uyda qanday takrorlasam bo'ladi?",
    a: "Hatify AI Tutor bilan: dars slaydi yoki PDF faylni yuklang — AI ustoz mavzuni ovozli suhbatda tushuntiradi, savollar beradi va og'zaki imtihon oladi. Buning uchun Hatify akkaunti kerak, ro'yxatdan o'tish esa bir daqiqa vaqt oladi.",
  },
];

export default function Oquvchilar() {
  return (
    <LandingShell
      cta={{
        title: "Bilimingizni sinashga tayyormisiz?",
        text: "O'qituvchingiz bergan kodni kiriting yoki o'z viktorinangizni yarating.",
      }}
    >
      <section className="landing-hero">
        <div className="landing-container landing-hero-inner">
          <div className="landing-hero-text">
            <span className="landing-badge">
              <TbBackpack aria-hidden="true" />
              O'quvchilar uchun
            </span>
            <h1>
              O'qish ham o'yin bo'lsa qanday
              yaxshi!
            </h1>
            <p className="landing-lead">
              Sinfdoshlaring bilan bellash, XP to'pla va peshqadamlar jadvalining
              cho'qqisiga chiq. Telefoning va o'yin kodi — boshqa hech narsa kerak emas.
            </p>
            <div className="landing-hero-join lp-hero-join">
              <p>O'qituvchingiz bergan kodni kiriting:</p>
              <JoinForm />
            </div>
          </div>
          <div className="lp-hero-visual" aria-hidden="true">
            <LeaderboardMock />
          </div>
        </div>
      </section>

      <section className="landing-section landing-section--soft">
        <div className="landing-container">
          <SectionHead
            eyebrow="Qanday qo'shilaman"
            title="Uch qadam — va siz o'yindasiz"
          />
          <Steps items={STEPS} />
        </div>
      </section>

      <section className="landing-section">
        <div className="landing-container">
          <SectionHead
            eyebrow="Nimasi qiziq"
            title="Oddiy test emas — haqiqiy bellashuv"
            text="Har bir savol — yangi imkoniyat. Reytingdagi o'rningiz har savoldan keyin o'zgaradi."
          />
          <CardGrid items={FUN} />
          <div className="landing-more">
            <Link to="/ommaviy" className="landing-btn landing-btn--ghost">
              Ommaviy o'yinlarni ko'rish
              <TbArrowRight aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>

      <LiveLeaderboard
        soft
        eyebrow="Reyting"
        title="Bu ro'yxatda sizning ismingiz ham bo'lishi mumkin"
        text="Ro'yxatdan o'ting — har bir o'yindan to'plagan XP'laringiz saqlanadi va umumiy reytingda o'rningiz ko'tariladi."
      />

      <section className="landing-section">
        <div className="landing-container">
          <SectionHead
            eyebrow="Uyda o'qish"
            title="Darsni uyda ham davom ettiring"
            text="Imtihon yaqinmi yoki mavzu tushunarsiz qoldimi? Shaxsiy AI ustoz yordam beradi."
          />
          <Showcase items={TUTOR} />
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
            <SectionHead eyebrow="Savol-javob" title="Ko'p beriladigan savollar" />
          </div>
          <Faq items={FAQ} />
        </div>
      </section>
    </LandingShell>
  );
}
