// Slaydning ko'rinishi: tahrirlagich, namoyish, eskizlar, PDF va PPTX uchun yagona manba
import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { IoAdd, IoClose, IoRefreshOutline } from "react-icons/io5";
import { formatOrdinal } from "../../utils/format.js";
import { LAYOUT_LABELS } from "./slideData.js";
import { getTemplateVars } from "./slideTemplates.js";
import { fitSlideContent } from "./slideFit.js";
import SlideIcon from "./SlideIcon.jsx";
import { resolveItemIcons, resolveSlideIcon } from "./slideIcons.js";
import raysArt from "./art/rays.svg";
import blocksArt from "./art/blocks.svg";
import circlesArt from "./art/circles.svg";
import "./slideTemplates.css";

export const STAGE_WIDTH = 1280;
export const STAGE_HEIGHT = 720;

function AutoTextarea({ value, onChange, className, placeholder, ariaLabel }) {
  const ref = useRef(null);

  const resize = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, []);

  // Har renderda: matndan tashqari andoza almashganda ham shrift o'lchami o'zgaradi
  useLayoutEffect(resize);

  // Kenglik o'zgarganda va veb-shriftlar yuklanganda balandlik qayta o'lchanadi
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    let lastWidth = el.clientWidth;
    const ro = new ResizeObserver(() => {
      if (el.clientWidth === lastWidth) return;
      lastWidth = el.clientWidth;
      resize();
    });
    ro.observe(el);
    document.fonts?.addEventListener?.("loadingdone", resize);
    return () => {
      ro.disconnect();
      document.fonts?.removeEventListener?.("loadingdone", resize);
    };
  }, [resize]);

  return (
    <textarea
      ref={ref}
      rows={1}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      aria-label={ariaLabel}
      className={`slide-text ${className}`}
    />
  );
}

/** Matn maydoni: `onChange` bo'lmasa oddiy matn (bo'sh bo'lsa umuman chiqmaydi). */
function Field({ value, onChange, className, placeholder, label }) {
  if (onChange) {
    return (
      <AutoTextarea
        value={value || ""}
        onChange={onChange}
        className={className}
        placeholder={placeholder}
        ariaLabel={label}
      />
    );
  }
  if (!value) return null;
  return (
    <div className={`slide-text ${className}`}>
      <span className="slide-text-run">{value}</span>
    </div>
  );
}

function Art({ src, className }) {
  return <img src={src} alt="" className={`slide-art ${className}`} draggable="false" />;
}

function Bullets({ items = [], family, label, onChange, onRemove }) {
  return items.map((text, i) => (
    <div key={i} className="bullet-row">
      <span className="bullet-marker" aria-hidden="true">
        {family === "blocks" ? "" : "»"}
      </span>
      <Field
        value={text}
        onChange={onChange && ((v) => onChange(i, v))}
        className="slide-bullet"
        label={`${label} ${i + 1}`}
      />
      {onRemove && (
        <button
          type="button"
          className="remove-bullet-btn"
          onClick={() => onRemove(i)}
          title="O'chirish"
          aria-label={`${label} ${i + 1}: o'chirish`}
        >
          <IoClose />
        </button>
      )}
    </div>
  ));
}

function AddButton({ onClick, children }) {
  return (
    <button type="button" className="add-bullet-btn" onClick={onClick}>
      <IoAdd /> {children}
    </button>
  );
}

/**
 * Slayd tarkibi. `edit` — tahrirlash amallari; berilmasa slayd faqat ko'rsatiladi.
 * Joylashuvni andoza (tpl-*) CSS'i belgilaydi, tuzilish hamma andozada bir xil.
 */
function SlideBody({ slide, family, edit }) {
  const { layout } = slide;
  const on = (fn) => (edit ? fn : undefined);
  const bullets = {
    items: slide.bullets,
    family,
    onChange: edit?.updateBullet,
    onRemove: edit?.removeBullet,
  };
  const isCover = layout === "cover";
  const slideIcon = resolveSlideIcon(slide);
  const itemIcons = resolveItemIcons(
    { cards: slide.cards, stats: slide.stats, process: slide.steps, comparison: slide.columns }[
      layout
    ] || [],
    slideIcon,
  );
  const changeSlideIcon = on((v) => edit.updateField("icon", v));

  return (
    <div className="slide-main-body">
      <div className="slide-heading-group">
        {family === "blocks" && <Art src={raysArt} className="art-rays" />}
        <Field
          value={slide.title}
          onChange={on((v) => edit.updateField("title", v))}
          className="slide-title"
          placeholder={isCover ? "Taqdimot sarlavhasi..." : "Slayd sarlavhasi..."}
          label="Slayd sarlavhasi"
        />
        <Field
          value={slide.subtitle}
          onChange={on((v) => edit.updateField("subtitle", v))}
          className="slide-subtitle"
          placeholder={isCover ? "Taqdimot asosiy g'oyasi..." : "Taglavha yoki qisqacha izoh..."}
          label="Slayd taglavhasi"
        />
        {!isCover && !(layout === "cards" && family === "blocks") && (
          <SlideIcon className="heading-icon" name={slideIcon} onChange={changeSlideIcon} />
        )}
      </div>

      {isCover && (
        <>
          <div className="cover-art">
            {family === "blocks" && (
              <>
                <Art src={raysArt} className="art-rays" />
                <Art src={blocksArt} className="art-blocks" />
              </>
            )}
            {family === "strategy" && <Art src={circlesArt} className="art-circles" />}
            <SlideIcon className="art-badge" name={slideIcon} onChange={changeSlideIcon} />
          </div>
          <div className="cover-points">
            <Bullets {...bullets} label="Kirish bandi" />
            {edit && <AddButton onClick={edit.addBullet}>Kirish bandi qo'shish</AddButton>}
          </div>
          {family !== "blocks" && (
            <span className="cover-arrow" aria-hidden="true">
              →
            </span>
          )}
        </>
      )}

      {layout === "agenda" && (
        <div className="agenda-box">
          <ol className={`agenda-list ${(slide.bullets?.length || 0) > 6 ? "is-two-col" : ""}`}>
            {slide.bullets?.map((text, i) => (
              <li key={i} className="agenda-item bullet-row">
                <span className="agenda-num slide-num" aria-hidden="true">
                  {formatOrdinal(i)}
                </span>
                <Field
                  value={text}
                  onChange={on((v) => edit.updateBullet(i, v))}
                  className="slide-bullet"
                  label={`Reja bandi ${i + 1}`}
                />
                {edit && (
                  <button
                    type="button"
                    className="remove-bullet-btn"
                    onClick={() => edit.removeBullet(i)}
                    title="O'chirish"
                    aria-label={`Reja bandi ${i + 1}: o'chirish`}
                  >
                    <IoClose />
                  </button>
                )}
              </li>
            ))}
          </ol>
          {edit && (
            <div className="agenda-actions">
              <AddButton onClick={edit.addBullet}>Reja bandi qo'shish</AddButton>
              <button
                type="button"
                className="add-bullet-btn"
                onClick={edit.syncAgenda}
                title="Rejani keyingi slaydlar sarlavhalaridan qayta tuzish"
              >
                <IoRefreshOutline /> Sarlavhalardan yangilash
              </button>
            </div>
          )}
        </div>
      )}

      {layout === "split" && (
        <div className="split-points">
          <Bullets {...bullets} label="Band" />
          {edit && <AddButton onClick={edit.addBullet}>Tafsilot qo'shish</AddButton>}
        </div>
      )}

      {layout === "cards" && (
        <div className="cards-grid">
          {slide.cards?.map((card, i) => (
            <div key={i} className="slide-card">
              <SlideIcon
                name={itemIcons[i]}
                onChange={on((v) => edit.updateItem("cards", i, "icon", v))}
              />
              <Field
                value={card.title}
                onChange={on((v) => edit.updateItem("cards", i, "title", v))}
                className="slide-item-title"
                placeholder="Karta nomi..."
                label={`Karta ${i + 1} sarlavhasi`}
              />
              <Field
                value={card.desc}
                onChange={on((v) => edit.updateItem("cards", i, "desc", v))}
                className="slide-item-desc"
                placeholder="Tahliliy ta'rif..."
                label={`Karta ${i + 1} tavsifi`}
              />
            </div>
          ))}
          {family === "blocks" && slide.cards?.length === 3 && (
            <div className="slide-card card-art">
              <Art src={raysArt} className="art-rays" />
              <Art src={blocksArt} className="art-blocks" />
              <SlideIcon className="art-badge" name={slideIcon} onChange={changeSlideIcon} />
            </div>
          )}
        </div>
      )}

      {layout === "stats" && (
        <div className="stats-grid">
          {slide.stats?.map((stat, i) => (
            <div key={i} className="slide-stat">
              <Field
                value={stat.value}
                onChange={on((v) => edit.updateItem("stats", i, "value", v))}
                className="slide-stat-value"
                placeholder="85%"
                label={`Ko'rsatkich ${i + 1} qiymati`}
              />
              <div className="slide-stat-text">
                <Field
                  value={stat.label}
                  onChange={on((v) => edit.updateItem("stats", i, "label", v))}
                  className="slide-item-title"
                  placeholder="Ko'rsatkich nomi..."
                  label={`Ko'rsatkich ${i + 1} nomi`}
                />
                <Field
                  value={stat.desc}
                  onChange={on((v) => edit.updateItem("stats", i, "desc", v))}
                  className="slide-item-desc"
                  placeholder="Tahliliy izoh..."
                  label={`Ko'rsatkich ${i + 1} izohi`}
                />
              </div>
              <SlideIcon
                name={itemIcons[i]}
                onChange={on((v) => edit.updateItem("stats", i, "icon", v))}
              />
            </div>
          ))}
        </div>
      )}

      {layout === "process" && (
        <div className="process-grid">
          {slide.steps?.map((step, i) => (
            <div key={i} className="slide-step">
              <span className="slide-num" aria-hidden="true">
                {step.step || formatOrdinal(i)}
              </span>
              <SlideIcon
                name={itemIcons[i]}
                onChange={on((v) => edit.updateItem("steps", i, "icon", v))}
              />
              {i < slide.steps.length - 1 && <span className="step-line" aria-hidden="true" />}
              <Field
                value={step.title}
                onChange={on((v) => edit.updateItem("steps", i, "title", v))}
                className="slide-item-title"
                placeholder="Bosqich nomi..."
                label={`Bosqich ${i + 1} nomi`}
              />
              <Field
                value={step.desc}
                onChange={on((v) => edit.updateItem("steps", i, "desc", v))}
                className="slide-item-desc"
                placeholder="Bosqich tavsifi..."
                label={`Bosqich ${i + 1} tavsifi`}
              />
            </div>
          ))}
        </div>
      )}

      {layout === "comparison" && (
        <div className="comparison-grid">
          {slide.columns?.map((col, c) => (
            <div key={c} className="slide-column">
              <SlideIcon
                name={itemIcons[c]}
                onChange={on((v) => edit.updateItem("columns", c, "icon", v))}
              />
              <Field
                value={col.title}
                onChange={on((v) => edit.updateColumnTitle(c, v))}
                className="slide-item-title"
                placeholder="Ustun sarlavhasi..."
                label={`Ustun ${c + 1} sarlavhasi`}
              />
              <Bullets
                items={col.points}
                family={family}
                label="Taqqoslash bandi"
                onChange={on((i, v) => edit.updateColumnPoint(c, i, v))}
                onRemove={on((i) => edit.removeColumnPoint(c, i))}
              />
              {edit && <AddButton onClick={() => edit.addColumnPoint(c)}>Band qo'shish</AddButton>}
            </div>
          ))}
        </div>
      )}

      {layout === "conclusion" && (
        <div className="conclusion-box">
          {(edit || slide.quote) && (
            <div className="quote-box">
              <Field
                value={slide.quote}
                onChange={on((v) => edit.updateField("quote", v))}
                className="slide-quote"
                placeholder="Asosiy yakuniy iqtibos yoki xulosa..."
                label="Yakuniy iqtibos"
              />
            </div>
          )}
          <div className="conclusion-points">
            <Bullets {...bullets} label="Xulosa bandi" />
            {edit && <AddButton onClick={edit.addBullet}>Xulosa bandi qo'shish</AddButton>}
          </div>
        </div>
      )}
    </div>
  );
}

/** Bitta slaydning to'liq sahifasi. `toolbar` — tahrirlagich tugmalari (yuqori o'ngda). */
export function SlideFrame({ slide, index, total, template, deckTitle, edit, toolbar }) {
  return (
    <div className={`slide-frame tpl-${template.family} layout-${slide.layout}`}>
      <div className="slide-top-bar">
        <span className="slide-index-tag">{formatOrdinal(index)}</span>
        {edit ? (
          <input
            type="text"
            className="slide-badge"
            value={slide.badge || ""}
            onChange={(e) => edit.updateField("badge", e.target.value)}
            placeholder="Bo'lim..."
            aria-label="Bo'lim nomi"
          />
        ) : (
          <span className="slide-badge">{slide.badge || LAYOUT_LABELS[slide.layout]}</span>
        )}
        {toolbar}
      </div>
      <SlideBody slide={slide} family={template.family} edit={edit} />
      <div className="slide-footer-row">
        <span className="slide-footer-title">{deckTitle || "Hatify"}</span>
        <span>
          {index + 1} / {total}
        </span>
      </div>
    </div>
  );
}

/** 1280×720 dagi tayyor slayd: PDF, PPTX va eskizlar shundan olinadi. */
export const SlideSheet = memo(function SlideSheet({ slide, index, total, template, deckTitle }) {
  const cardRef = useRef(null);
  const fitRef = useRef(null);

  useLayoutEffect(() => {
    const refit = () => {
      if (cardRef.current && fitRef.current) fitSlideContent(cardRef.current, fitRef.current);
    };
    refit();
    document.fonts?.addEventListener?.("loadingdone", refit);
    return () => document.fonts?.removeEventListener?.("loadingdone", refit);
  }, [slide, template, deckTitle]);

  return (
    <div ref={cardRef} className="gamma-slide-card slide-sheet" style={getTemplateVars(template)}>
      <div ref={fitRef} className="slide-fit">
        <SlideFrame
          slide={slide}
          index={index}
          total={total}
          template={template}
          deckTitle={deckTitle}
        />
      </div>
    </div>
  );
});

/** Slaydning kichraytirilgan ko'rinishi: kenglikni o'zi turgan joydan oladi. */
export function SlidePreview({ className = "", ...sheet }) {
  const ref = useRef(null);
  const [scale, setScale] = useState(0);

  useLayoutEffect(() => {
    const el = ref.current;
    const measure = () => setScale(el.clientWidth / STAGE_WIDTH);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <div ref={ref} className={`slide-preview ${className}`} aria-hidden="true">
      <div className="slide-preview-scale" style={{ transform: `scale(${scale})` }}>
        <SlideSheet {...sheet} />
      </div>
    </div>
  );
}
