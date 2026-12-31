/** Rasmi yo'q foydalanuvchi uchun umumiy standart avatar (bir joyda e'lon qilinadi). */
import DEFAULT_USER_AVATAR from "../assets/images/avatars/user.jpg";

export { DEFAULT_USER_AVATAR };

export const DEFAULT_AVATAR_IMAGES = Object.values(
  import.meta.glob("../assets/images/avatars/defaults/*.{png,jpg,jpeg,webp}", {
    eager: true,
    import: "default",
  }),
);

/** Tanlash karuselidagi rasmlar: neytral siluet birinchi turadi. */
export const AVATAR_CHOICES = [DEFAULT_USER_AVATAR, ...DEFAULT_AVATAR_IMAGES];
