import "./ProBadge.css";

/**
 * Pro tarifdagi foydalanuvchilar uchun "tasdiqlangan" belgisi
 * (to'lqinsimon chetli ko'k rozetka + oq galochka). O'lchami atrofdagi
 * matnga qarab o'zgaradi (em), shuning uchun istalgan ism yoniga qo'yiladi.
 */

// Rozetka konturi: 12 ta yumshoq "barg"li doira (bir marta hisoblanadi)
const ROSETTE_PATH = (() => {
  const points = 96;
  const lobes = 12;
  const parts = [];
  for (let i = 0; i <= points; i += 1) {
    const angle = (i / points) * Math.PI * 2;
    const radius = 10.4 + 1.1 * Math.cos(lobes * angle);
    const x = (12 + radius * Math.sin(angle)).toFixed(2);
    const y = (12 - radius * Math.cos(angle)).toFixed(2);
    parts.push(`${i === 0 ? "M" : "L"}${x} ${y}`);
  }
  return `${parts.join(" ")} Z`;
})();

function ProBadge({ className = "", title = "Pro foydalanuvchi" }) {
  return (
    <span
      className={`pro-badge ${className}`.trim()}
      role="img"
      aria-label={title}
      title={title}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path d={ROSETTE_PATH} className="pro-badge-shape" />
        <path
          d="M7.6 12.3l3 3 5.8-6.2"
          className="pro-badge-check"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}

export default ProBadge;
