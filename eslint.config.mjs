import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";

export default defineConfig([
  ...nextVitals,
  {
    rules: {
      "no-restricted-globals": [
        "error",
        { name: "confirm", message: "Use useConfirm() from confirm-provider instead of window.confirm." },
        { name: "alert", message: "Use toast.error() instead of window.alert." },
        { name: "prompt", message: "Use usePromptText() from confirm-provider instead of window.prompt." },
      ],
      "no-restricted-properties": [
        "error",
        { object: "window", property: "confirm", message: "Use useConfirm() from confirm-provider instead of window.confirm." },
        { object: "window", property: "alert", message: "Use toast.error() instead of window.alert." },
        { object: "window", property: "prompt", message: "Use usePromptText() from confirm-provider instead of window.prompt." },
      ],
    },
  },
  {
    files: ["src/**/*.ts", "src/**/*.tsx"],
    ignores: [
      "src/**/*.test.ts",
      "src/**/*.test.tsx",
      "src/lib/platformBadge.ts",
    ],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector: "Literal[value=/(?:^|[\\s\"'`:])(?:bg|text|border|ring|from|to|via|fill|stroke|decoration|outline|divide|shadow|accent|caret)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-(?:50|100|200|300|400|500|600|700|800|900|950)\\b/]",
          message: "Use semantic theme tokens (primary, secondary, destructive, success, warning, info) instead of raw Tailwind palette classes.",
        },
        {
          selector: "TemplateElement[value.raw=/(?:^|[\\s\"'`:])(?:bg|text|border|ring|from|to|via|fill|stroke|decoration|outline|divide|shadow|accent|caret)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-(?:50|100|200|300|400|500|600|700|800|900|950)\\b/]",
          message: "Use semantic theme tokens (primary, secondary, destructive, success, warning, info) instead of raw Tailwind palette classes.",
        },
        {
          selector: "Literal[value=/(?:^|\\s)text-\\[(?:[0-9]|1[01])(?:\\.[0-9]+)?px\\]|(?:^|\\s)text-\\[0?\\.(?:[0-6]\\d*|7[0-4]\\d*)rem\\]/]",
          message: "Do not use text smaller than 12px (use text-xs or larger).",
        },
        {
          selector: "TemplateElement[value.raw=/(?:^|\\s)text-\\[(?:[0-9]|1[01])(?:\\.[0-9]+)?px\\]|(?:^|\\s)text-\\[0?\\.(?:[0-6]\\d*|7[0-4]\\d*)rem\\]/]",
          message: "Do not use text smaller than 12px (use text-xs or larger).",
        },
      ],
    },
  },
  globalIgnores([".next/**", "out/**", "build/**", "next-env.d.ts"]),
]);
