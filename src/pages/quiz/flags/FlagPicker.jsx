import { useDeferredValue, useId, useState } from "react";
import { TbCheck, TbX } from "react-icons/tb";
import {
  indexEntry,
  searchEntries,
} from "../../../../server/utils/fuzzySearch.js";
import ModalOverlay from "../../../components/ModalOverlay";
import SearchField from "../../../components/SearchField/SearchField.jsx";
import flags from "./flagList.json";
import { swapFlag } from "./swapFlag.js";
import "./FlagPicker.css";

const entries = flags.map((flag) => indexEntry(flag, [flag.name, flag.region]));
const REGIONS = [...new Set(flags.map((flag) => flag.region))];

/**
 * Savol uchun bayroq tanlash oynasi. `usedImages` — viktorinadagi boshqa savollar bayroqlari.
 * `onPick` tayyor savolni oladi: { question, synced } (swapFlag.js).
 */
export default function FlagPicker({ question, usedImages, onPick, onClose }) {
  const titleId = useId();
  const [search, setSearch] = useState("");
  const query = useDeferredValue(search.trim());
  const groups = query
    ? [{ title: "", items: searchEntries(entries, query) }]
    : REGIONS.map((region) => ({
        title: region,
        items: flags.filter((flag) => flag.region === region),
      }));

  const pick = (flag) => {
    if (flag.image !== question.image) onPick(swapFlag(question, flag, flags));
    onClose();
  };

  return (
    <ModalOverlay isOpen onClose={onClose} aria-labelledby={titleId}>
      <div className="flag-picker">
        <div className="flag-picker__head">
          <h3 id={titleId}>Bayroqni tanlang</h3>
          <button
            type="button"
            className="ui-icon-btn"
            onClick={onClose}
            aria-label="Yopish"
          >
            <TbX aria-hidden="true" />
          </button>
        </div>
        <SearchField
          className="flag-picker__search"
          value={search}
          onChange={setSearch}
          placeholder="Davlat nomini yozing..."
          label="Davlatni qidirish"
        />
        <div className="flag-picker__list">
          {groups.map(({ title, items }) => (
            <section key={title} aria-label={title || "Topilgan davlatlar"}>
              {title && <h4>{title}</h4>}
              <div className="flag-picker__grid">
                {items.map((flag) => {
                  const isCurrent = flag.image === question.image;
                  return (
                    <button
                      type="button"
                      key={flag.image}
                      className={`flag-option ${isCurrent ? "is-current" : ""}`.trim()}
                      aria-pressed={isCurrent}
                      onClick={() => pick(flag)}
                    >
                      <img
                        src={flag.image}
                        alt=""
                        loading="lazy"
                        decoding="async"
                      />
                      <span className="flag-option__name">{flag.name}</span>
                      {isCurrent ? (
                        <TbCheck
                          className="flag-option__check"
                          aria-hidden="true"
                        />
                      ) : (
                        usedImages.has(flag.image) && (
                          <span className="flag-option__used">
                            Variantlar da mavjud
                          </span>
                        )
                      )}
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
          {query && groups[0].items.length === 0 && (
            <p className="flag-picker__empty">
              Bunday davlat topilmadi. Boshqacha yozib ko'ring.
            </p>
          )}
        </div>
      </div>
    </ModalOverlay>
  );
}
