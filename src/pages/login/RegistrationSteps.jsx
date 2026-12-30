import { useEffect, useState } from "react";
import { IoIosArrowBack } from "react-icons/io";
import { MdAddAPhoto } from "react-icons/md";
import { TbBackpack, TbBuildingCommunity, TbChalkboard, TbSchool } from "react-icons/tb";
import { registerGoogleUser, registerTelegramUser } from "../../api/authApi.js";
import { readDraft, saveDraft } from "../../auth/pendingLogin.js";
import ModalOverlay from "../../components/ModalOverlay/ModalOverlay.jsx";
import { toast } from "../../components/Toast/toast.js";
import { DEFAULT_AVATAR_IMAGES, DEFAULT_USER_AVATAR } from "../../utils/defaultAvatars.js";
import { STUDY_ROLES, findStudyRole } from "../../utils/studyOptions.js";
import AvatarPicker from "./AvatarPicker.jsx";

// Boshlang'ich rasm — neytral siluet; karuselda birinchi turadi
const AVATAR_CHOICES = [DEFAULT_USER_AVATAR, ...DEFAULT_AVATAR_IMAGES];
const NAME_MIN_LENGTH = 2;
const NAME_MAX_LENGTH = 30;
const TOTAL_STEPS = 3;

const ROLE_VIEW = {
  ustoz: { tile: "orange", Icon: TbChalkboard, description: "Dars o'taman, viktorina o'tkazaman" },
  maktab: { tile: "blue", Icon: TbBackpack, description: "Maktabda o'qiyman" },
  institut: { tile: "violet", Icon: TbSchool, description: "Institut yoki universitetda o'qiyman" },
};

const TEACHING_PLACE_VIEW = {
  Maktab: { tile: "blue", Icon: TbBackpack, description: "Maktab o'quvchilariga dars beraman" },
  Institut: { tile: "violet", Icon: TbSchool, description: "Institut yoki universitet talabalariga dars beraman" },
  "Maktab va institut": { tile: "orange", Icon: TbBuildingCommunity, description: "Ikkalasida ham dars beraman" },
};

/** Telegram'dagi "chiroyli" matematik shriftli harflarni oddiy lotin harflariga qaytaradi. */
const normalizeName = (text) => (text || "").normalize("NFKC").trim().slice(0, NAME_MAX_LENGTH);

function getNameError(firstName, lastName) {
  if (!firstName) return "Iltimos, ismingizni kiriting.";
  if (firstName.length < NAME_MIN_LENGTH || (lastName && lastName.length < NAME_MIN_LENGTH)) {
    return `Ism va familiya kamida ${NAME_MIN_LENGTH} ta harf bo'lsin.`;
  }
  return "";
}

function StepHeader({ step, title, subtitle }) {
  return (
    <>
      <div className="step-badge">{`${step} / ${TOTAL_STEPS}-bosqich`}</div>
      <h2>{title}</h2>
      {subtitle && <p className="step-subtitle">{subtitle}</p>}
    </>
  );
}

function OptionCard({ view, label, isActive, onSelect }) {
  const { Icon, tile, description } = view;
  return (
    <button
      type="button"
      aria-pressed={isActive}
      className={`study-option ${isActive ? "active-study" : ""}`}
      onClick={onSelect}
    >
      <span className={`ui-tile ui-tile--${tile}`} aria-hidden="true">
        <Icon />
      </span>
      <span className="study-info">
        <strong>{label}</strong>
        <span>{description}</span>
      </span>
    </button>
  );
}

function RoleStep({ value, onChange }) {
  return (
    <>
      <StepHeader step={1} title="Siz kimsiz?" subtitle="Buni keyin profilda o'zgartirsangiz bo'ladi." />
      {STUDY_ROLES.map((role) => (
        <OptionCard
          key={role.value}
          view={ROLE_VIEW[role.value]}
          label={role.label}
          isActive={role.value === value}
          onSelect={() => onChange(role.value)}
        />
      ))}
    </>
  );
}

function TeachingPlaceStep({ role, value, onChange }) {
  return (
    <>
      <StepHeader step={3} title={role.courseQuestion} subtitle="Sizga mos viktorinalarni ko'rsatamiz." />
      {role.courses.map((place) => (
        <OptionCard
          key={place}
          view={TEACHING_PLACE_VIEW[place]}
          label={place}
          isActive={place === value}
          onSelect={() => onChange(place)}
        />
      ))}
    </>
  );
}

function NameStep({ form, onChange }) {
  const [isPickerOpen, setPickerOpen] = useState(false);
  const fields = [
    { name: "firstName", label: "Ismingiz", autoComplete: "given-name", required: true },
    { name: "lastName", label: "Familiyangiz (ixtiyoriy)", autoComplete: "family-name" },
  ];
  return (
    <>
      <StepHeader
        step={2}
        title={form.studyPlace === "ustoz" ? "O'quvchilar sizni qanday tanisin?" : "Ismingiz nima?"}
        subtitle="Bu ism o'yinlar va reytingda ko'rinadi."
      />
      <div className="profil-set-img">
        <img src={form.profilePic} alt="Profil rasmi" />
        <button type="button" aria-label="Profil rasmini tanlash" onClick={() => setPickerOpen(true)}>
          <MdAddAPhoto />
        </button>
      </div>
      {fields.map(({ name, label, ...input }) => (
        <div key={name} className="login-form">
          <input
            {...input}
            id={`register-${name}`}
            type="text"
            placeholder=" "
            maxLength={NAME_MAX_LENGTH}
            value={form[name]}
            onChange={(e) => onChange({ [name]: e.target.value })}
          />
          <label htmlFor={`register-${name}`}>{label}</label>
        </div>
      ))}
      <ModalOverlay isOpen={isPickerOpen} onClose={() => setPickerOpen(false)}>
        {isPickerOpen && (
          <AvatarPicker
            images={AVATAR_CHOICES}
            value={form.profilePic}
            onSelect={(profilePic) => {
              onChange({ profilePic });
              setPickerOpen(false);
            }}
            onClose={() => setPickerOpen(false)}
          />
        )}
      </ModalOverlay>
    </>
  );
}

function CourseStep({ role, value, onChange }) {
  return (
    <>
      <StepHeader step={3} title={role.courseQuestion} />
      <div className="study-curses-grid">
        {role.courses.map((course) => (
          <button
            key={course}
            type="button"
            aria-pressed={course === value}
            className={course === value ? "active-course" : ""}
            onClick={() => onChange(course)}
          >
            {course}
          </button>
        ))}
      </div>
    </>
  );
}

/**
 * Yangi foydalanuvchi bosqichlari: rol → ism va rasm → sinf yoki kurs (ustozda dars beradigan joy).
 * Yozilganlar har o'zgarishda saqlanadi — sahifa yangilansa shu joydan davom etadi.
 * @param {object} registration  tasdiqlangan hisob (auth/pendingLogin.js)
 * @param {(res: {token: string, user: object}) => void} onDone
 * @param {() => void} onExpired  hisobni qayta tasdiqlash kerak
 * @param {() => void} onCancel  kirish usulini tanlashga qaytish
 */
export default function RegistrationSteps({ registration, onDone, onExpired, onCancel }) {
  const { owner, provider, token, secret } = registration;
  const [form, setForm] = useState(() => ({
    step: 1,
    studyPlace: "",
    course: "",
    firstName: normalizeName(registration.firstName),
    lastName: normalizeName(registration.lastName),
    profilePic: DEFAULT_USER_AVATAR,
    ...readDraft(owner),
  }));
  const [saving, setSaving] = useState(false);
  const { step, studyPlace, course, profilePic } = form;
  const role = findStudyRole(studyPlace);
  const LastStep = studyPlace === "ustoz" ? TeachingPlaceStep : CourseStep;
  const isLast = step === TOTAL_STEPS;
  const canContinue = step === 1 ? Boolean(role) : step === 2 ? Boolean(form.firstName.trim()) : Boolean(course);

  useEffect(() => saveDraft(owner, form), [owner, form]);

  const update = (patch) => setForm((prev) => ({ ...prev, ...patch }));

  const submit = async () => {
    setSaving(true);
    try {
      const register = provider === "google" ? registerGoogleUser : registerTelegramUser;
      const res = await register({
        token,
        secret,
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        profilePic,
        studyPlace,
        course,
      });
      onDone(res);
    } catch (err) {
      if (err?.code === "REGISTRATION_EXPIRED") return onExpired();
      toast.error(err?.message || "Ro'yxatdan o'tishda xatolik yuz berdi.");
      setSaving(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (saving || !canContinue) return;
    if (step === 2) {
      const error = getNameError(form.firstName.trim(), form.lastName.trim());
      if (error) return void toast.warning(error);
    }
    if (isLast) submit();
    else update({ step: step + 1 });
  };

  return (
    <form className="register-steps" onSubmit={handleSubmit} noValidate>
      {step === 1 && (
        <RoleStep
          value={studyPlace}
          onChange={(value) => update(value === studyPlace ? {} : { studyPlace: value, course: "" })}
        />
      )}
      {step === 2 && <NameStep form={form} onChange={update} />}
      {step === 3 && <LastStep role={role} value={course} onChange={(value) => update({ course: value })} />}

      <button type="submit" className="next-stemp-btn" disabled={!canContinue || saving}>
        {saving ? "Saqlanmoqda..." : isLast ? "Yakunlash" : "Davom etish"}
      </button>
      <button
        type="button"
        className="back-login-btn"
        disabled={saving}
        onClick={() => (step === 1 ? onCancel() : update({ step: step - 1 }))}
      >
        <IoIosArrowBack aria-hidden="true" />
        {step === 1 ? "Boshqa hisob bilan kirish" : "Orqaga"}
      </button>
    </form>
  );
}
