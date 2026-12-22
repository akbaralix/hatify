import { TbArrowsShuffle, TbBook2, TbBulb, TbFileText, TbRefresh, TbWorld } from "react-icons/tb";
import TutorImage from "./TutorImage.jsx";
import { sourceLabel } from "../tutorUtils.js";
import "./VisualCard.css";

function Steps({ items }) {
  return (
    <ol className="vc-steps">
      {items.map((item, i) => (
        <li key={`${item.label}-${i}`} className="vc-steps__item" style={{ "--i": i }}>
          <span className="vc-steps__num" aria-hidden="true">
            {i + 1}
          </span>
          <div>
            <strong>{item.label.replace(/^\d+[.)]\s*/, "")}</strong>
            {item.detail && <p>{item.detail}</p>}
          </div>
        </li>
      ))}
    </ol>
  );
}

function Comparison({ columns, items }) {
  const cols = columns.filter(Boolean);
  const rows = items.map((item) => {
    const values = (item.values || []).filter((v) => v !== undefined);
    // Model ba'zan birinchi ustunga satr nomini takrorlaydi — ustunlar soniga qarab joylaymiz
    if (cols.length && values.length === cols.length) return values;
    if (cols.length && values.length === cols.length - 1) return [item.label, ...values];
    return [item.label, item.detail || values.join(", ")];
  });
  const header = cols.length ? cols : ["", ""];
  return (
    <div className="vc-table-wrap">
      <table className="vc-table">
        {cols.length > 0 && (
          <thead>
            <tr>
              {header.map((c, i) => (
                <th key={`${c}-${i}`} scope="col">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
        )}
        <tbody>
          {rows.map((cells, r) => (
            <tr key={r}>
              {header.map((_, c) =>
                c === 0 ? (
                  <th key={c} scope="row">
                    {cells[c] ?? ""}
                  </th>
                ) : (
                  <td key={c}>{cells[c] ?? ""}</td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function KeyTerms({ items }) {
  return (
    <dl className="vc-terms">
      {items.map((item, i) => (
        <div key={`${item.label}-${i}`} className="vc-terms__item" style={{ "--i": i }}>
          <dt>{item.label}</dt>
          {item.detail && <dd>{item.detail}</dd>}
        </div>
      ))}
    </dl>
  );
}

function Timeline({ items }) {
  return (
    <ol className="vc-timeline">
      {items.map((item, i) => (
        <li key={`${item.label}-${i}`} style={{ "--i": i }}>
          <span className="vc-timeline__dot" aria-hidden="true" />
          <strong>{item.label}</strong>
          {item.detail && <p>{item.detail}</p>}
        </li>
      ))}
    </ol>
  );
}

function Cycle({ items }) {
  const list = items.slice(0, 6);
  return (
    <div className="vc-cycle">
      <div className="vc-cycle__ring" aria-hidden="true">
        <span className="vc-cycle__center">
          <TbRefresh />
        </span>
        {list.map((item, i) => {
          const angle = (360 / list.length) * i - 90;
          return (
            <span key={`${item.label}-${i}`} className="vc-cycle__node" style={{ "--a": `${angle}deg`, "--i": i }}>
              <span>{i + 1}</span>
            </span>
          );
        })}
      </div>
      <ol className="vc-cycle__list">
        {list.map((item, i) => (
          <li key={`${item.label}-${i}`}>
            <span className="vc-cycle__badge" aria-hidden="true">
              {i + 1}
            </span>
            <div>
              <strong>{item.label}</strong>
              {item.detail && <p>{item.detail}</p>}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

function Formula({ formula, items }) {
  return (
    <div className="vc-formula">
      {formula && <div className="vc-formula__expr">{formula.replace(/->/g, "→")}</div>}
      {items.length > 0 && <KeyTerms items={items} />}
    </div>
  );
}

function VisualBody({ visual, keyPoints }) {
  const items = (visual?.items || []).filter((i) => i?.label);
  switch (visual?.kind) {
    case "steps":
      if (items.length) return <Steps items={items} />;
      break;
    case "comparison":
      if (items.length) return <Comparison columns={visual.columns || []} items={items} />;
      break;
    case "keyterms":
      if (items.length) return <KeyTerms items={items} />;
      break;
    case "timeline":
      if (items.length) return <Timeline items={items} />;
      break;
    case "cycle":
      if (items.length) return <Cycle items={items} />;
      break;
    case "formula":
      if (visual.formula || items.length) return <Formula formula={visual.formula} items={items} />;
      break;
    default:
      break;
  }
  if (!keyPoints?.length) return null;
  return (
    <ul className="vc-points">
      {keyPoints.map((p) => (
        <li key={p}>{p}</li>
      ))}
    </ul>
  );
}

/**
 * Joriy mavzu uchun ko'rgazmali karta: chizma/jadval, materialdan misollar (aniq belgilangan),
 * hayotiy misol (material tashqarisidan ekani ko'rsatiladi), o'xshatish va slayd rasmlari.
 */
export default function VisualCard({ section, index, total, lesson, sessionId, materials = [], showExamples = true }) {
  if (!section) return null;
  const images = (section.imageIds || [])
    .map((id) => (lesson?.images || []).find((img) => img.id === id))
    .filter(Boolean);
  const sources = (section.sources || []).map((s) => sourceLabel(s, materials)).filter(Boolean);
  const visualTitle = section.visual?.kind && section.visual.kind !== "none" ? section.visual.title : "";

  return (
    <article className="visual-card" key={section.id || index}>
      <header className="visual-card__head">
        <span className="visual-card__eyebrow">
          <TbBook2 aria-hidden="true" /> {index + 1}-mavzu{total ? ` / ${total}` : ""}
        </span>
        <h3 className="visual-card__title">{section.title}</h3>
        {section.objective && <p className="visual-card__objective">{section.objective}</p>}
      </header>

      <section className="visual-card__visual" aria-label={visualTitle || "Asosiy fikrlar"}>
        {visualTitle && <h4 className="visual-card__subtitle">{visualTitle}</h4>}
        <VisualBody visual={section.visual} keyPoints={section.keyPoints} />
      </section>

      {images.length > 0 && (
        <div className={`visual-card__images visual-card__images--${images.length}`}>
          {images.map((img) => (
            <TutorImage key={img.id} sessionId={sessionId} image={img} caption={`${img.unit}-slayd`} />
          ))}
        </div>
      )}

      {showExamples && (
        <div className="visual-card__examples">
          {section.documentExamples?.length > 0 && (
            <div className="vc-example vc-example--doc">
              <span className="vc-example__tag">
                <TbFileText aria-hidden="true" /> Materialdan
              </span>
              <ul>
                {section.documentExamples.map((ex) => (
                  <li key={ex}>{ex}</li>
                ))}
              </ul>
            </div>
          )}
          {section.realLifeExample && (
            <div className="vc-example vc-example--life">
              <span className="vc-example__tag">
                <TbWorld aria-hidden="true" /> Hayotiy misol
                <small>· material tashqarisidan</small>
              </span>
              <p>{section.realLifeExample}</p>
            </div>
          )}
          {section.analogy && (
            <div className="vc-example vc-example--analogy">
              <span className="vc-example__tag">
                <TbArrowsShuffle aria-hidden="true" /> O‘xshatish
              </span>
              <p>{section.analogy}</p>
            </div>
          )}
        </div>
      )}

      {sources.length > 0 && (
        <p className="visual-card__sources">
          <TbBulb aria-hidden="true" /> Manba: {sources.join(", ")}
        </p>
      )}
    </article>
  );
}
