// Taqdimotni PowerPoint (.pptx) fayliga aylantirish (pptxgenjs faqat eksport paytida yuklanadi)
import { resolveApiUrl } from "../../config/env.js";
import { formatOrdinal } from "../../utils/format.js";

const BULLET_TEXT_OPTIONS = { bullet: true, breakLine: true };

/** Rasmni PPTX ichiga joylash uchun data URI ga aylantiradi (yuklanmasa null). */
async function imageUrlToDataUri(url) {
  if (!url) return null;
  if (url.startsWith("data:")) return url;
  try {
    const res = await fetch(resolveApiUrl(url));
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

function toBulletItems(lines) {
  return lines.map((text) => ({ text, options: BULLET_TEXT_OPTIONS }));
}

/** Kartalar / statistika / bosqichlar slaydlaridagi sarlavha va taglavha. */
function addSectionHeading(slide, s, { titleColor, mutedColor }) {
  slide.addText(s.title, {
    x: 0.7,
    y: 0.7,
    w: 8.6,
    h: 0.65,
    fontSize: 22,
    bold: true,
    color: titleColor,
  });
  if (s.subtitle) {
    slide.addText(s.subtitle, {
      x: 0.7,
      y: 1.35,
      w: 8.6,
      h: 0.4,
      fontSize: 13,
      color: mutedColor,
    });
  }
}

/** Uch ustunli slaydlardagi bitta karta foni. */
function addColumnCard(slide, pptx, posX, colWidth, { cardBgColor, cardBorderColor }) {
  slide.addShape(pptx.ShapeType.roundRect, {
    x: posX,
    y: 1.95,
    w: colWidth,
    h: 3.05,
    fill: { color: cardBgColor },
    line: { color: cardBorderColor, width: 1 },
    rectRadius: 0.08,
  });
}

export async function exportSlidesToPptx({ slides, theme, title }) {
  const { default: pptxgen } = await import("pptxgenjs");
  const pptx = new pptxgen();
  pptx.layout = "LAYOUT_16x9";
  pptx.author = "Hatify";
  pptx.title = title || "Taqdimot";

  const bgColor = theme.bg.replace("#", "");
  const cardBgColor = theme.cardBg.replace("#", "");
  const cardBorderColor = theme.cardBorder.replace("#", "");
  const titleColor = theme.titleColor.replace("#", "");
  const accentColor = theme.accent.replace("#", "");
  const textColor = theme.textColor.replace("#", "");
  const mutedColor = theme.mutedColor.replace("#", "");

  const imageCache = new Map();
  await Promise.all(
    slides.map(async (s) => {
      if ((s.layout === "cover" || s.layout === "split") && s.imageUrl) {
        if (!imageCache.has(s.imageUrl)) {
          const dataUri = await imageUrlToDataUri(s.imageUrl);
          imageCache.set(s.imageUrl, dataUri);
        }
      }
    }),
  );

  slides.forEach((s, idx) => {
    const slide = pptx.addSlide();
    slide.background = { color: bgColor };

    // Yuqori ingichka aksent chiziq
    slide.addShape(pptx.ShapeType.rect, {
      x: 0,
      y: 0,
      w: 10,
      h: 0.06,
      fill: { color: accentColor },
      line: { type: "none" },
    });

    // Kicker / Bo'lim nomi
    const kickerText = `${formatOrdinal(idx)} · ${(s.badge || "Bo'lim").toUpperCase()}`;
    slide.addText(kickerText, {
      x: 0.7,
      y: 0.35,
      w: 8.6,
      h: 0.28,
      fontSize: 10,
      bold: true,
      color: accentColor,
    });

    if (s.layout === "cover") {
      const coverImg = imageCache.get(s.imageUrl);
      const textWidth = coverImg ? 5.1 : 8.6;
      slide.addText(s.title, {
        x: 0.7,
        y: 1.0,
        w: textWidth,
        h: 1.5,
        fontSize: 30,
        bold: true,
        color: titleColor,
        valign: "top",
      });
      if (s.subtitle) {
        slide.addText(s.subtitle, {
          x: 0.7,
          y: 2.55,
          w: textWidth,
          h: 0.8,
          fontSize: 15,
          color: mutedColor,
          valign: "top",
        });
      }
      if (s.bullets?.length > 0) {
        slide.addText(toBulletItems(s.bullets), {
          x: 0.7,
          y: 3.5,
          w: textWidth,
          h: 1.4,
          fontSize: 13,
          color: textColor,
          valign: "top",
        });
      }
      if (coverImg) {
        slide.addImage({
          data: coverImg,
          x: 6.1,
          y: 0.9,
          w: 3.2,
          h: 4.0,
          sizing: { type: "cover", w: 3.2, h: 4.0 },
        });
      }
    } else if (s.layout === "cards" && s.cards?.length > 0) {
      addSectionHeading(slide, s, { titleColor, mutedColor });
      const colWidth = 2.65;
      s.cards.slice(0, 3).forEach((card, cIdx) => {
        const posX = 0.7 + cIdx * (colWidth + 0.32);
        addColumnCard(slide, pptx, posX, colWidth, {
          cardBgColor,
          cardBorderColor,
        });
        slide.addText(formatOrdinal(cIdx), {
          x: posX + 0.18,
          y: 2.1,
          w: colWidth - 0.36,
          h: 0.3,
          fontSize: 11,
          bold: true,
          color: accentColor,
        });
        slide.addText(card.title, {
          x: posX + 0.18,
          y: 2.42,
          w: colWidth - 0.36,
          h: 0.55,
          fontSize: 14,
          bold: true,
          color: titleColor,
          valign: "top",
        });
        slide.addText(card.desc, {
          x: posX + 0.18,
          y: 3.0,
          w: colWidth - 0.36,
          h: 1.85,
          fontSize: 11.5,
          color: textColor,
          valign: "top",
        });
      });
    } else if (s.layout === "stats" && s.stats?.length > 0) {
      addSectionHeading(slide, s, { titleColor, mutedColor });
      const colWidth = 2.65;
      s.stats.slice(0, 3).forEach((st, sIdx) => {
        const posX = 0.7 + sIdx * (colWidth + 0.32);
        addColumnCard(slide, pptx, posX, colWidth, {
          cardBgColor,
          cardBorderColor,
        });
        slide.addText(st.value, {
          x: posX + 0.18,
          y: 2.15,
          w: colWidth - 0.36,
          h: 0.75,
          fontSize: 28,
          bold: true,
          color: accentColor,
        });
        slide.addText(st.label, {
          x: posX + 0.18,
          y: 2.95,
          w: colWidth - 0.36,
          h: 0.45,
          fontSize: 13,
          bold: true,
          color: titleColor,
          valign: "top",
        });
        slide.addText(st.desc, {
          x: posX + 0.18,
          y: 3.45,
          w: colWidth - 0.36,
          h: 1.4,
          fontSize: 11,
          color: mutedColor,
          valign: "top",
        });
      });
    } else if (s.layout === "process" && s.steps?.length > 0) {
      addSectionHeading(slide, s, { titleColor, mutedColor });
      const colWidth = 2.65;
      s.steps.slice(0, 3).forEach((st, pIdx) => {
        const posX = 0.7 + pIdx * (colWidth + 0.32);
        addColumnCard(slide, pptx, posX, colWidth, {
          cardBgColor,
          cardBorderColor,
        });
        slide.addText(
          `${st.step || formatOrdinal(pIdx)}-bosqich`,
          {
            x: posX + 0.18,
            y: 2.15,
            w: colWidth - 0.36,
            h: 0.35,
            fontSize: 11,
            bold: true,
            color: accentColor,
          },
        );
        slide.addText(st.title, {
          x: posX + 0.18,
          y: 2.52,
          w: colWidth - 0.36,
          h: 0.5,
          fontSize: 14,
          bold: true,
          color: titleColor,
          valign: "top",
        });
        slide.addText(st.desc, {
          x: posX + 0.18,
          y: 3.08,
          w: colWidth - 0.36,
          h: 1.75,
          fontSize: 11.5,
          color: textColor,
          valign: "top",
        });
      });
    } else if (s.layout === "comparison" && s.columns?.length > 0) {
      addSectionHeading(slide, s, { titleColor, mutedColor });
      const colWidth = 4.15;
      s.columns.slice(0, 2).forEach((col, cIdx) => {
        const posX = 0.7 + cIdx * (colWidth + 0.3);
        slide.addShape(pptx.ShapeType.roundRect, {
          x: posX,
          y: 1.9,
          w: colWidth,
          h: 3.1,
          fill: { color: cardBgColor },
          line: {
            color: cIdx === 1 ? accentColor : cardBorderColor,
            width: cIdx === 1 ? 1.25 : 1,
          },
          rectRadius: 0.08,
        });
        slide.addText(col.title, {
          x: posX + 0.22,
          y: 2.08,
          w: colWidth - 0.44,
          h: 0.45,
          fontSize: 15,
          bold: true,
          color: titleColor,
        });
        slide.addText(toBulletItems(col.points || []), {
          x: posX + 0.22,
          y: 2.6,
          w: colWidth - 0.44,
          h: 2.25,
          fontSize: 12,
          color: textColor,
          valign: "top",
        });
      });
    } else if (s.layout === "conclusion") {
      slide.addText(s.title, {
        x: 0.7,
        y: 0.75,
        w: 8.6,
        h: 0.65,
        fontSize: 24,
        bold: true,
        color: titleColor,
      });
      if (s.quote) {
        slide.addShape(pptx.ShapeType.roundRect, {
          x: 0.7,
          y: 1.55,
          w: 8.6,
          h: 1.35,
          fill: { color: cardBgColor },
          line: { color: cardBorderColor, width: 1 },
          rectRadius: 0.08,
        });
        slide.addText(`"${s.quote}"`, {
          x: 0.95,
          y: 1.68,
          w: 8.1,
          h: 1.1,
          fontSize: 15,
          italic: true,
          color: titleColor,
          valign: "middle",
        });
      }
      if (s.bullets?.length > 0) {
        slide.addText(toBulletItems(s.bullets), {
          x: 0.7,
          y: 3.15,
          w: 8.6,
          h: 1.8,
          fontSize: 13,
          color: textColor,
          valign: "top",
        });
      }
    } else {
      const splitImg = imageCache.get(s.imageUrl);
      const leftW = splitImg ? 4.9 : 8.6;
      slide.addText(s.title, {
        x: 0.7,
        y: 0.7,
        w: leftW,
        h: 0.85,
        fontSize: 22,
        bold: true,
        color: titleColor,
        valign: "top",
      });
      if (s.subtitle) {
        slide.addText(s.subtitle, {
          x: 0.7,
          y: 1.6,
          w: leftW,
          h: 0.45,
          fontSize: 13,
          color: mutedColor,
          valign: "top",
        });
      }
      if (s.bullets?.length > 0) {
        slide.addText(toBulletItems(s.bullets), {
          x: 0.7,
          y: 2.2,
          w: leftW,
          h: 2.7,
          fontSize: 13,
          color: textColor,
          valign: "top",
        });
      }
      if (splitImg) {
        slide.addImage({
          data: splitImg,
          x: 5.95,
          y: 0.85,
          w: 3.35,
          h: 4.0,
          sizing: { type: "cover", w: 3.35, h: 4.0 },
        });
      }
    }

    // Pastki satr
    slide.addText("Hatify Taqdimot", {
      x: 0.7,
      y: 5.2,
      w: 3.0,
      h: 0.28,
      fontSize: 9.5,
      color: mutedColor,
    });
    slide.addText(`${idx + 1} / ${slides.length}`, {
      x: 8.5,
      y: 5.2,
      w: 0.8,
      h: 0.28,
      fontSize: 9.5,
      color: mutedColor,
      align: "right",
    });
  });

  await pptx.writeFile({ fileName: `${title || "Taqdimot"}.pptx` });
}
