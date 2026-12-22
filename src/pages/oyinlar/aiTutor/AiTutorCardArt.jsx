import { TbFileTypePdf, TbPresentation } from "react-icons/tb";
import TutorAvatar from "./avatar/TutorAvatar.jsx";
import "./AiTutorCardArt.css";

/** O'yinlar sahifasidagi "Hatify AI Tutor" kartasi uchun jonli muqova. */
export default function AiTutorCardArt() {
  return (
    <div className="tutor-card-art" aria-hidden="true">
      <span className="tutor-card-art__glow" />
      <span className="tutor-card-art__chip tutor-card-art__chip--pdf">
        <TbFileTypePdf /> PDF
      </span>
      <span className="tutor-card-art__chip tutor-card-art__chip--ppt">
        <TbPresentation /> PPTX
      </span>
      <span className="tutor-card-art__bubble">
        {[0, 1, 2, 3, 4].map((i) => (
          <i key={i} style={{ "--i": i }} />
        ))}
      </span>
      <div className="tutor-card-art__avatar">
        <TutorAvatar activity="idle" />
      </div>
    </div>
  );
}
