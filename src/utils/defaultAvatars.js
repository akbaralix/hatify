export const DEFAULT_AVATAR_IMAGES = Object.values(
  import.meta.glob("../assets/images/avatars/defaults/*.{png,jpg,jpeg,webp}", {
    eager: true,
    import: "default",
  }),
);
