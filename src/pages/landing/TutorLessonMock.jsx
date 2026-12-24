import { TbBook2, TbCheck, TbKeyboard, TbMicrophone, TbPlayerStopFilled } from "react-icons/tb";
import TutorAvatar from "../oyinlar/aiTutor/avatar/TutorAvatar.jsx";
import "./TutorLessonMock.css";

const VOICE_BARS = [0, 1, 2, 3, 4];

/**
 * Hatify AI Tutor jonli darsining namunasi (bezak: aria-hidden). Markazda haqiqiy jonli logo —
 * ilovadagi `TutorAvatar`; qolgani sof HTML/CSS.
 * `tone="dark"` — bosh sahifadagi to'q "sahna", `tone="light"` — ichki sahifalardagi oq karta.
 */
export default function TutorLessonMock({ tone = "light" }) {
  return (
    <div className={`ltm ltm--${tone}`} aria-hidden="true">
      <div className="ltm-top">
        <span className="ltm-topic">
          <TbBook2 />
          <span>Fotosintez nima?</span>
        </span>
        <span className="ltm-steps">
          <i className="is-done" />
          <i className="is-on" />
          <i />
          <i />
        </span>
        <span className="ltm-live">
          <span className="landing-live-dot" />
          <span className="ltm-live-text">Jonli</span>
        </span>
      </div>

      <div className="ltm-stage">
        <span className="ltm-glow" />
        <div className="ltm-avatar">
          <TutorAvatar activity="idle" mood="happy" />
        </div>
        <span className="ltm-voice">
          {VOICE_BARS.map((i) => (
            <i key={i} style={{ "--i": i }} />
          ))}
        </span>
      </div>

      <div className="ltm-chat">
        <p className="ltm-msg">
          <b>AI ustoz</b>
          Barglar quyosh nuri yordamida suv va karbonat angidriddan oziq tayyorlaydi. Malika,
          sizningcha, barglar nega yashil?
        </p>
        <p className="ltm-msg ltm-msg--me">
          <b>Malika</b>
          Xlorofill tufayli!
          <span className="ltm-ok">
            <TbCheck />
          </span>
        </p>
      </div>

      <div className="ltm-dock">
        <span className="ltm-btn">
          <TbKeyboard />
        </span>
        <span className="ltm-mic">
          <TbMicrophone />
        </span>
        <span className="ltm-btn">
          <TbPlayerStopFilled />
        </span>
      </div>
    </div>
  );
}
