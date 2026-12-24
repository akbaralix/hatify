import * as THREE from "three";
import { avatarImageSrc } from "../../../quiz/hatifyAvatar.js";

const BBOX_SIZE = 96;
const PADDING = 0.05;
const OUTLINE = 0.022;
const EDGE_COLOR = "#c9c4f2";

/** SVG o'z ichidagi yer soyasini olib tashlaydi — sahnada haqiqiy soya tushadi. */
function standeeSvgSrc(avatar, size) {
  const src = avatarImageSrc(avatar);
  const comma = src.indexOf(",");
  if (!src.startsWith("data:image/svg+xml") || comma < 0) return src;
  const svg = decodeURIComponent(src.slice(comma + 1))
    .replace(/<ellipse cx="0" cy="0" rx="132"[^>]*\/>/, "")
    .replace('width="512" height="512"', `width="${size}" height="${size}"`);
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function makeCanvas(size) {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  return canvas;
}

/** Rasmning shaffof bo'lmagan qismi (0..1): qahramon oyog'i aynan yerga tegib tursin. */
function opaqueBounds(img) {
  const canvas = makeCanvas(BBOX_SIZE);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, BBOX_SIZE, BBOX_SIZE);
  const { data } = ctx.getImageData(0, 0, BBOX_SIZE, BBOX_SIZE);
  let x0 = BBOX_SIZE, y0 = BBOX_SIZE, x1 = 0, y1 = 0;
  for (let y = 0; y < BBOX_SIZE; y++) {
    for (let x = 0; x < BBOX_SIZE; x++) {
      if (data[(y * BBOX_SIZE + x) * 4 + 3] < 40) continue;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1);
      y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1);
    }
  }
  if (x1 <= x0) return { x: 0, y: 0, w: 1, h: 1 };
  return { x: x0 / BBOX_SIZE, y: y0 / BBOX_SIZE, w: (x1 - x0) / BBOX_SIZE, h: (y1 - y0) / BBOX_SIZE };
}

function toTexture(canvas, anisotropy) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = anisotropy;
  return texture;
}

/**
 * Avatardan "figura" teksturalari: oq hoshiyali old tomoni va qalinlik uchun yon rangdagi soyasi.
 * Rasm vektor bo'lgani uchun kerakli o'lchamda chiziladi — yaqindan ham tiniq.
 */
export async function createAvatarTextures(avatar, size, anisotropy) {
  const img = await loadImage(standeeSvgSrc(avatar, size));
  const box = opaqueBounds(img);
  const inner = size * (1 - PADDING * 2);
  const scale = inner / Math.max(box.w, box.h);
  const x = (size - box.w * scale) / 2 - box.x * scale;
  const y = size - size * PADDING - box.h * scale - box.y * scale;
  const draw = (ctx, dx = 0, dy = 0) => ctx.drawImage(img, x + dx, y + dy, scale, scale);

  const outline = makeCanvas(size);
  const octx = outline.getContext("2d");
  const r = size * OUTLINE;
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    draw(octx, Math.cos(a) * r, Math.sin(a) * r);
  }
  octx.globalCompositeOperation = "source-in";
  octx.fillStyle = "#ffffff";
  octx.fillRect(0, 0, size, size);

  const front = makeCanvas(size);
  const fctx = front.getContext("2d");
  fctx.drawImage(outline, 0, 0);
  draw(fctx);

  octx.fillStyle = EDGE_COLOR;
  octx.fillRect(0, 0, size, size);

  return { front: toTexture(front, anisotropy), edge: toTexture(outline, anisotropy) };
}
