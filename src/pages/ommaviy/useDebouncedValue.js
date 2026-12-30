import { useEffect, useState } from "react";

/** Qiymat `delayMs` davomida o'zgarmay tursa yangilanadi (har harfda so'rov ketmasin). */
export function useDebouncedValue(value, delayMs = 240) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}
