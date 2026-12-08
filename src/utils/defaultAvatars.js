/** Ro'yxatdan o'tish va profil tahrirlashda tanlanadigan tayyor avatar rasmlar. */
export const DEFAULT_AVATAR_IMAGES = Object.values(
  import.meta.glob("../assets/user/*.{png,jpg,jpeg,webp}", {
    eager: true,
    import: "default",
  }),
);
