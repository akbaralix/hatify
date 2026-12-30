import { useId, useState } from "react";
import { IoCheckmark, IoClose, IoExpandOutline } from "react-icons/io5";
import ModalOverlay from "../../components/ModalOverlay";
import { SlidePreview } from "./SlideView.jsx";
import { SAMPLE_SLIDES, TEMPLATES } from "./slideTemplates.js";
import "./TemplateGallery.css";

/** Karta ichidagi kichik namunalar: reja, tushuntirish va raqamlar. */
const THUMB_LAYOUTS = ["agenda", "split", "stats"];

function Sample({ slide, template }) {
  return (
    <SlidePreview
      slide={slide}
      index={SAMPLE_SLIDES.indexOf(slide)}
      total={SAMPLE_SLIDES.length}
      template={template}
      deckTitle={SAMPLE_SLIDES[0].title}
    />
  );
}

function TemplatePreviewDialog({ template, onClose, onSelect }) {
  const titleId = useId();
  return (
    <ModalOverlay isOpen onClose={onClose} aria-labelledby={titleId}>
      <div className="tpl-dialog">
        <div className="tpl-dialog__head">
          <h3 id={titleId}>{template.name}</h3>
          <button type="button" className="ui-icon-btn" onClick={onClose} aria-label="Yopish">
            <IoClose />
          </button>
        </div>
        <div className="tpl-dialog__slides">
          {SAMPLE_SLIDES.map((slide) => (
            <Sample key={slide.id} slide={slide} template={template} />
          ))}
        </div>
        <div className="tpl-dialog__actions">
          <button
            type="button"
            className="ui-btn ui-btn--primary"
            onClick={() => {
              onSelect(template);
              onClose();
            }}
          >
            Shu andozani tanlash
          </button>
        </div>
      </div>
    </ModalOverlay>
  );
}

/** Andozalar to'plami: kartani bosish tanlaydi, "Ko'rish" barcha slaydlarni ochadi. */
export function TemplateGallery({ value, onChange, disabled = false }) {
  const [previewed, setPreviewed] = useState(null);

  return (
    <>
      <div className="tpl-gallery">
        {TEMPLATES.map((template) => {
          const selected = template.id === value;
          return (
            <article key={template.id} className={`tpl-card ${selected ? "is-selected" : ""}`}>
              <button
                type="button"
                className="tpl-card__pick"
                aria-pressed={selected}
                aria-label={`Andoza: ${template.name}`}
                disabled={disabled}
                onClick={() => onChange(template)}
              >
                <Sample slide={SAMPLE_SLIDES[0]} template={template} />
                <span className="tpl-card__thumbs">
                  {THUMB_LAYOUTS.map((layout) => (
                    <Sample
                      key={layout}
                      slide={SAMPLE_SLIDES.find((s) => s.layout === layout)}
                      template={template}
                    />
                  ))}
                </span>
                {selected && (
                  <span className="tpl-card__check" aria-hidden="true">
                    <IoCheckmark />
                  </span>
                )}
              </button>
              <div className="tpl-card__foot">
                <div className="tpl-card__text">
                  <span className="tpl-card__name">{template.name}</span>
                  <span className="tpl-card__note">{template.note}</span>
                </div>
                <button
                  type="button"
                  className="ui-btn ui-btn--ghost"
                  onClick={() => setPreviewed(template)}
                  aria-label={`${template.name}: barcha slaydlarni ko'rish`}
                >
                  <IoExpandOutline /> Ko'rish
                </button>
              </div>
            </article>
          );
        })}
      </div>
      {previewed && (
        <TemplatePreviewDialog
          template={previewed}
          onClose={() => setPreviewed(null)}
          onSelect={onChange}
        />
      )}
    </>
  );
}

/** Tayyor taqdimotning andozasini almashtirish oynasi. */
export function TemplateSwitchDialog({ value, onChange, onClose }) {
  const titleId = useId();
  return (
    <ModalOverlay isOpen onClose={onClose} aria-labelledby={titleId}>
      <div className="tpl-dialog">
        <div className="tpl-dialog__head">
          <h3 id={titleId}>Andozani almashtirish</h3>
          <button type="button" className="ui-icon-btn" onClick={onClose} aria-label="Yopish">
            <IoClose />
          </button>
        </div>
        <TemplateGallery
          value={value}
          onChange={(template) => {
            onChange(template);
            onClose();
          }}
        />
      </div>
    </ModalOverlay>
  );
}
