// Hatify Live — Kahoot uslubidagi javob ranglari va shakllari.
// Barcha quiz sahifalari (LiveHost, LivePlayer, QuizBuilder) shu yerdan foydalanadi.

const shapeProps = {
  width: "1em",
  height: "1em",
  viewBox: "0 0 32 32",
  fill: "currentColor",
  "aria-hidden": true,
  focusable: "false",
  style: { filter: "drop-shadow(0 2px 0 rgba(0, 0, 0, 0.15))" },
};

export const TriangleShape = () => (
  <svg {...shapeProps}>
    <path d="M16 3.5 30 28.5H2z" />
  </svg>
);

export const DiamondShape = () => (
  <svg {...shapeProps}>
    <path d="M16 1.5 30.5 16 16 30.5 1.5 16z" />
  </svg>
);

export const CircleShape = () => (
  <svg {...shapeProps}>
    <circle cx="16" cy="16" r="14" />
  </svg>
);

export const SquareShape = () => (
  <svg {...shapeProps}>
    <rect x="3" y="3" width="26" height="26" />
  </svg>
);

export const KAHOOT = {
  red: "#e21b3c",
  blue: "#1368ce",
  yellow: "#d89e00",
  green: "#26890c",
};

export const OPTION_COLORS = [
  { bg: KAHOOT.red, text: "#ffffff", shape: <TriangleShape />, name: "Qizil" },
  { bg: KAHOOT.blue, text: "#ffffff", shape: <DiamondShape />, name: "Ko'k" },
  { bg: KAHOOT.yellow, text: "#ffffff", shape: <CircleShape />, name: "Sariq" },
  { bg: KAHOOT.green, text: "#ffffff", shape: <SquareShape />, name: "Yashil" },
];

// Kahoot'da: To'g'ri — ko'k romb, Noto'g'ri — qizil uchburchak
export const TRUE_FALSE_COLORS = [
  { bg: KAHOOT.blue, text: "#ffffff", shape: <DiamondShape />, name: "To'g'ri" },
  { bg: KAHOOT.red, text: "#ffffff", shape: <TriangleShape />, name: "Noto'g'ri" },
];
