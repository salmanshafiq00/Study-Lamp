/**
 * Single source of truth for the app's background colour across browser
 * `themeColor` metadata (`app/layout.tsx`) and the PWA web manifest
 * (`app/manifest.ts`). Must match `--background` in `app/globals.css`:
 * - light `:root` `--background: 40 20% 97%` -> `#f9f8f6`
 * - dark `.dark` `--background: 160 24% 7%` -> `#0e1613`
 */
export const THEME_COLORS = {
  backgroundLight: "#f9f8f6",
  backgroundDark: "#0e1613",
} as const;
