/** Rasmi yo'q foydalanuvchi uchun umumiy standart avatar (bir joyda e'lon qilinadi). */
export { default as DEFAULT_USER_AVATAR } from "../assets/images/avatars/user.jpg";

export const DEFAULT_AVATAR_IMAGES = Object.values(
  import.meta.glob("../assets/images/avatars/defaults/*.{png,jpg,jpeg,webp}", {
    eager: true,
    import: "default",
  }),
);
