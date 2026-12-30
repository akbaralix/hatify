import { test } from "node:test";
import assert from "node:assert/strict";
import { SLIDE_ICONS, cleanIcon } from "./slideIcons.js";
import {
  ICON_NAMES,
  findIconByText,
  resolveItemIcons,
  resolveSlideIcon,
} from "../../src/pages/slayd/slideIcons.js";

test("server va sayt bir xil ikonkalarni biladi", () => {
  assert.deepEqual(SLIDE_ICONS, ICON_NAMES);
});

test("noma'lum ikonka nomi saqlanmaydi", () => {
  assert.equal(cleanIcon(" Rocket "), "rocket");
  assert.equal(cleanIcon("none"), "none");
  for (const bad of ["<svg>", "constructor", null, 5, {}])
    assert.equal(cleanIcon(bad), "");
});

test("ikonka matndan topiladi, apostrofning har xil belgisi farq qilmaydi", () => {
  assert.equal(findIconByText("Fotosintez jarayoni"), "leaf");
  assert.equal(findIconByText("Ta’lim tizimi"), "graduation-cap");
  assert.equal(findIconByText("Taʻlim tizimi"), "graduation-cap");
  assert.equal(findIconByText("Qwerty"), null);
});

test("topilgan ikonkalar bitta slaydda takrorlanmaydi", () => {
  const items = Array.from({ length: 5 }, () => ({
    label: "Chuchuk suv",
    desc: "Suv",
  }));
  const icons = resolveItemIcons(items, "droplets");
  assert.equal(new Set([...icons, "droplets"]).size, 6);
});

test("AI tanlagan ikonka ustun, olib tashlangani qaytmaydi, yo'qi to'ldiriladi", () => {
  assert.deepEqual(resolveItemIcons([{ icon: "sun", title: "Kitob" }]), [
    "sun",
  ]);
  assert.deepEqual(resolveItemIcons([{ icon: "none", title: "Kitob" }]), [
    null,
  ]);
  assert.ok(
    ICON_NAMES.includes(
      resolveItemIcons([{ icon: "yo'q", title: "Qwerty" }])[0],
    ),
  );
  assert.equal(
    resolveSlideIcon({ layout: "agenda", title: "Taqdimot rejasi" }),
    "list-checks",
  );
  assert.equal(
    resolveSlideIcon({ layout: "conclusion", title: "Suv" }),
    "flag",
  );
});
