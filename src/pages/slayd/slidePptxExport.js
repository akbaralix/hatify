/**
 * Taqdimotni PowerPoint (.pptx) ga aylantirish.
 * Tayyor sahifalarning (SlideSheet, 1280×720) DOM'i o'qiladi: fon va chegaralar shaklga, matn
 * tahrirlanadigan matnga, bezaklar rasmga aylanadi. Shu bois fayl istalgan andozada ekrandagi
 * slayd bilan bir xil chiqadi. pptxgenjs faqat eksport paytida yuklanadi.
 */
const PX_PER_INCH = 128; // 1280px = 10 dyuym
const PT_PER_PX = 72 / PX_PER_INCH;
const FONT = "Arial"; // sayt shrifti kompyuterlarda yo'q; Arial undan torroq, matn sig'adi

const inch = (px) => px / PX_PER_INCH;

function parseColor(value) {
  const nums = (value.match(/-?[\d.]+(?:e-?\d+)?/g) || []).map(Number);
  if (nums.length < 3) return null;
  const rgb = value.startsWith("color(") ? nums.slice(0, 3).map((n) => n * 255) : nums.slice(0, 3);
  const alpha = nums[3] ?? 1;
  if (alpha === 0) return null;
  const hex = rgb.map((n) => Math.round(n).toString(16).padStart(2, "0")).join("");
  return { color: hex.toUpperCase(), transparency: Math.round((1 - alpha) * 100) };
}

/** Rasmni ekrandagi o'lchami, object-fit va burchak radiusi bilan PNG qilib beradi. */
async function rasterize(img, rect, style, ratio = 2) {
  await img.decode();
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(rect.width * ratio));
  canvas.height = Math.max(1, Math.round(rect.height * ratio));
  const ctx = canvas.getContext("2d");
  ctx.scale(ratio, ratio);
  ctx.beginPath();
  ctx.roundRect(0, 0, rect.width, rect.height, parseFloat(style.borderTopLeftRadius) || 0);
  ctx.clip();
  const fit = style.objectFit === "cover" ? Math.max : Math.min;
  const k = fit(rect.width / img.naturalWidth, rect.height / img.naturalHeight);
  const w = img.naturalWidth * k;
  const h = img.naturalHeight * k;
  ctx.drawImage(img, (rect.width - w) / 2, (rect.height - h) / 2, w, h);
  return canvas.toDataURL("image/png");
}

/** Ikonka (inline SVG) o'z rangida, katta ekranda ham tiniq qoladigan o'lchamda. */
function rasterizeIcon(svg, rect, style) {
  const copy = svg.cloneNode(true);
  copy.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  copy.setAttribute("color", style.color);
  copy.setAttribute("width", rect.width);
  copy.setAttribute("height", rect.height);
  const img = new Image();
  img.src = `data:image/svg+xml,${encodeURIComponent(new XMLSerializer().serializeToString(copy))}`;
  return rasterize(img, rect, style, 4);
}

function addBox(slide, box, style, scale) {
  const fill = parseColor(style.backgroundColor);
  const borders = ["Top", "Right", "Bottom", "Left"].map((side) => ({
    side,
    width: parseFloat(style[`border${side}Width`]) * scale,
    color: parseColor(style[`border${side}Color`]),
  }));
  const uniform = borders.every((b) => b.width > 0 && b.width === borders[0].width);
  if (!fill && !borders.some((b) => b.width > 0)) return;

  if (fill || uniform) {
    // CSS chegarasi quti ichida, PowerPoint'niki uning o'rtasida chiziladi
    const inset = uniform ? borders[0].width / 2 : 0;
    const w = box.w - inset * 2;
    const h = box.h - inset * 2;
    const rawRadius = style.borderTopLeftRadius;
    const half = Math.min(w, h) / 2;
    const radius = rawRadius.endsWith("%")
      ? (half * 2 * parseFloat(rawRadius)) / 100
      : Math.max(0, parseFloat(rawRadius) * scale - inset);
    const isCircle = radius >= half - 0.5 && Math.abs(w - h) < 2;
    const shape = isCircle ? "ellipse" : radius > 1 ? "roundRect" : "rect";
    slide.addShape(shape, {
      x: inch(box.x + inset),
      y: inch(box.y + inset),
      w: inch(w),
      h: inch(h),
      ...(fill ? { fill } : {}),
      ...(uniform
        ? { line: { ...borders[0].color, width: borders[0].width * PT_PER_PX } }
        : {}),
      ...(shape === "roundRect" ? { rectRadius: inch(Math.min(radius, half)) } : {}),
    });
  }
  if (uniform) return;
  for (const { side, width, color } of borders) {
    if (!width || !color) continue;
    const horizontal = side === "Top" || side === "Bottom";
    slide.addShape("rect", {
      x: inch(side === "Right" ? box.x + box.w - width : box.x),
      y: inch(side === "Bottom" ? box.y + box.h - width : box.y),
      w: inch(horizontal ? box.w : width),
      h: inch(horizontal ? width : box.h),
      fill: color,
    });
  }
}

function addText(slide, el, style, origin, scale) {
  const text = el.textContent.trim();
  if (!text) return;
  // Qator ichidagi bo'lak (span) o'z blokining kengligini oladi
  const inline = style.display === "inline";
  const host = inline ? el.parentElement : el;
  const hostStyle = inline ? getComputedStyle(host) : style;
  const hostRect = host.getBoundingClientRect();
  const range = document.createRange();
  range.selectNodeContents(el);
  const textRect = range.getBoundingClientRect();
  const padLeft = parseFloat(hostStyle.paddingLeft) * scale;
  const padRight = parseFloat(hostStyle.paddingRight) * scale;
  // "normal" qator balandligi raqam emas
  const lineHeight =
    (parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.25) * scale;
  const color = parseColor(style.color);
  const highlight = inline ? parseColor(style.backgroundColor) : null;
  const centered = hostStyle.display.includes("flex") && hostStyle.justifyContent === "center";
  const align = centered ? "center" : hostStyle.textAlign;
  const lines = Math.max(1, Math.round(textRect.height / lineHeight));
  const height = lines * lineHeight;

  slide.addText(text, {
    x: inch(hostRect.left - origin.left + padLeft),
    y: inch(textRect.top - origin.top + (textRect.height - height) / 2),
    w: inch(hostRect.width - padLeft - padRight),
    h: inch(height),
    margin: 0,
    wrap: lines > 1,
    align: align === "center" || align === "right" ? align : "left",
    valign: "middle",
    fontFace: FONT,
    fontSize: Math.round(parseFloat(style.fontSize) * scale * PT_PER_PX * 10) / 10,
    lineSpacing: Math.round(lineHeight * PT_PER_PX * 10) / 10,
    bold: Number(style.fontWeight) >= 600,
    ...color,
    ...(highlight ? { highlight: highlight.color } : {}),
  });
}

async function addElement(slide, el, origin) {
  const style = getComputedStyle(el);
  if (style.display === "none" || style.visibility === "hidden") return;
  const rect = el.getBoundingClientRect();

  const isIcon = el.tagName === "svg";
  if (isIcon || el.tagName === "IMG") {
    if (!rect.width || !rect.height) return;
    slide.addImage({
      data: await (isIcon ? rasterizeIcon : rasterize)(el, rect, style),
      x: inch(rect.left - origin.left),
      y: inch(rect.top - origin.top),
      w: inch(rect.width),
      h: inch(rect.height),
    });
    return;
  }

  // Sig'dirish uchun kichraytirilgan slaydda (transform: scale) o'lchamlar ham kichrayadi
  const scale = el.offsetWidth ? rect.width / el.offsetWidth : 1;
  if (style.display !== "inline" && rect.width && rect.height) {
    addBox(
      slide,
      { x: rect.left - origin.left, y: rect.top - origin.top, w: rect.width, h: rect.height },
      style,
      scale,
    );
  }
  if (el.children.length === 0) {
    addText(slide, el, style, origin, scale);
    return;
  }
  // Ketma-ket: keyingi element oldingisining ustiga chiziladi
  for (const child of el.children) await addElement(slide, child, origin);
}

export async function exportSlidesToPptx({ sheets, title }) {
  const { default: pptxgen } = await import("pptxgenjs");
  const pptx = new pptxgen();
  pptx.layout = "LAYOUT_16x9";
  pptx.author = "Hatify";
  pptx.title = title || "Taqdimot";

  for (const sheet of sheets) {
    const slide = pptx.addSlide();
    const paper = parseColor(getComputedStyle(sheet).backgroundColor);
    slide.background = { color: paper?.color || "FFFFFF" };
    const origin = sheet.getBoundingClientRect();
    for (const child of sheet.children) await addElement(slide, child, origin);
  }

  await pptx.writeFile({ fileName: `${title || "Taqdimot"}.pptx` });
}
