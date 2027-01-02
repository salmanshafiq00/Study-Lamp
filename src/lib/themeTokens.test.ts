import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { THEME_COLORS } from "./themeColors";

const SRC_ROOT = path.resolve(process.cwd(), "src");

function walkSourceFiles(dir: string): string[] {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const results: string[] = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkSourceFiles(full));
    } else if (/\.(ts|tsx|css)$/.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

function relPath(fullPath: string): string {
  return path.relative(process.cwd(), fullPath).split(path.sep).join("/");
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const sat = s / 100;
  const light = l / 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = sat * Math.min(light, 1 - light);
  const f = (n: number) => light - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0), f(8), f(4)];
}

function hslToHex(h: number, s: number, l: number): string {
  return (
    "#" +
    hslToRgb(h, s, l)
      .map((channel) => Math.round(channel * 255).toString(16).padStart(2, "0"))
      .join("")
  );
}

function relativeLuminance([r, g, b]: [number, number, number]): number {
  const [cr, cg, cb] = [r, g, b].map((v) =>
    v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4),
  );
  return 0.2126 * cr + 0.7152 * cg + 0.0722 * cb;
}

function contrastRatio(a: [number, number, number], b: [number, number, number]): number {
  const l1 = relativeLuminance(a);
  const l2 = relativeLuminance(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function parseCssBlock(css: string, selector: ":root" | ".dark"): Record<string, [number, number, number]> {
  // Match the main theme token block declaring `--background:`
  const blocks = [...css.matchAll(new RegExp(`${selector.replace(".", "\\.")}\\s*\\{([\\s\\S]*?)\\n\\}`, "g"))];
  const match = blocks.find((entry) => entry[1].includes("--background:"));
  assert.ok(match, `Could not find ${selector} theme block in globals.css`);
  const vars: Record<string, [number, number, number]> = {};
  for (const line of match[1].split(/\r?\n/)) {
    const varMatch = line.match(/^\s*(--[a-z-]+):\s*([\d.]+)\s+([\d.]+)%\s+([\d.]+)%/);
    if (varMatch) {
      vars[varMatch[1]] = [Number(varMatch[2]), Number(varMatch[3]), Number(varMatch[4])];
    }
  }
  return vars;
}

describe("theme tokens and CSS guards", () => {
  it("allows no raw Tailwind palette classes outside explicit brand badge definitions", () => {
    const paletteRegex =
      /\b(?:(?:dark|hover|focus|focus-visible|group-hover|active|disabled|data-\[[^\]]+\]):)*(?:bg|text|border|ring|from|to|via|fill|stroke|decoration|outline|divide|shadow|accent|caret)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-(?:50|100|200|300|400|500|600|700|800|900|950)(?:\/\d+)?\b/;
    const allowlist = new Set(["src/lib/platformBadge.ts"]);
    const violations: string[] = [];

    for (const file of walkSourceFiles(SRC_ROOT)) {
      const rel = relPath(file);
      if (/\.(test|spec)\.(ts|tsx)$/.test(rel) || allowlist.has(rel)) continue;
      const lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
      lines.forEach((line, index) => {
        if (paletteRegex.test(line)) {
          violations.push(`${rel}:${index + 1}`);
        }
      });
    }

    assert.deepEqual(violations, [], `Found raw palette classes: ${violations.join(", ")}`);
  });

  it("enforces minimum 12px font sizes across TS, TSX, and CSS sources", () => {
    const smallTailwindText = /\btext-\[(?:[0-9]|1[01])(?:\.[0-9]+)?px\]|\btext-\[0?\.(?:[0-6]\d*|7[0-4]\d*)rem\]/;
    const violations: string[] = [];

    for (const file of walkSourceFiles(SRC_ROOT)) {
      const rel = relPath(file);
      if (/\.(test|spec)\.(ts|tsx)$/.test(rel)) continue;
      const lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
      lines.forEach((line, index) => {
        if (smallTailwindText.test(line)) {
          violations.push(`${rel}:${index + 1} (Tailwind text below 12px)`);
        }
        if (rel.endsWith(".css")) {
          const cssMatch = line.match(/font-size:\s*([\d.]+)(px|rem)/i);
          if (cssMatch) {
            const value = Number(cssMatch[1]);
            const unit = cssMatch[2].toLowerCase();
            if ((unit === "px" && value < 12) || (unit === "rem" && value < 0.75)) {
              violations.push(`${rel}:${index + 1} (${cssMatch[1]}${unit} < 12px)`);
            }
          }
        }
      });
    }

    assert.deepEqual(violations, [], `Found sub-12px text: ${violations.join(", ")}`);
  });

  it("keeps viewport themeColor and PWA manifest colours synced with globals.css background tokens", () => {
    const css = fs.readFileSync(path.join(SRC_ROOT, "app", "globals.css"), "utf8");
    const light = parseCssBlock(css, ":root");
    const dark = parseCssBlock(css, ".dark");

    assert.equal(THEME_COLORS.backgroundLight, hslToHex(...light["--background"]));
    assert.equal(THEME_COLORS.backgroundDark, hslToHex(...dark["--background"]));

    const layout = fs.readFileSync(path.join(SRC_ROOT, "app", "layout.tsx"), "utf8");
    const manifest = fs.readFileSync(path.join(SRC_ROOT, "app", "manifest.ts"), "utf8");
    assert.match(layout, /THEME_COLORS\.backgroundLight/);
    assert.match(layout, /THEME_COLORS\.backgroundDark/);
    assert.match(manifest, /THEME_COLORS\.backgroundLight/);
  });

  it("meets WCAG AA (4.5:1) contrast for light and dark theme token pairs", () => {
    const css = fs.readFileSync(path.join(SRC_ROOT, "app", "globals.css"), "utf8");
    for (const mode of [":root", ".dark"] as const) {
      const vars = parseCssBlock(css, mode);
      const rgb = (token: string) => hslToRgb(...vars[token]);
      const checks: Array<[string, [number, number, number], [number, number, number]]> = [
        [`${mode} foreground / background`, rgb("--foreground"), rgb("--background")],
        [`${mode} foreground / card`, rgb("--foreground"), rgb("--card")],
        [`${mode} muted-foreground / background`, rgb("--muted-foreground"), rgb("--background")],
        [`${mode} muted-foreground / card`, rgb("--muted-foreground"), rgb("--card")],
        [`${mode} muted-foreground / muted`, rgb("--muted-foreground"), rgb("--muted")],
        [`${mode} muted-foreground / secondary`, rgb("--muted-foreground"), rgb("--secondary")],
        [`${mode} primary / card`, rgb("--primary"), rgb("--card")],
        [`${mode} primary-foreground / primary`, rgb("--primary-foreground"), rgb("--primary")],
        [`${mode} accent-foreground / accent`, rgb("--accent-foreground"), rgb("--accent")],
        [`${mode} destructive / card`, rgb("--destructive"), rgb("--card")],
        [`${mode} destructive-foreground / destructive`, rgb("--destructive-foreground"), rgb("--destructive")],
        [`${mode} success / card`, rgb("--success"), rgb("--card")],
        [`${mode} success-foreground / success`, rgb("--success-foreground"), rgb("--success")],
        [`${mode} warning / card`, rgb("--warning"), rgb("--card")],
        [`${mode} warning-foreground / warning`, rgb("--warning-foreground"), rgb("--warning")],
        [`${mode} info / card`, rgb("--info"), rgb("--card")],
        [`${mode} info-foreground / info`, rgb("--info-foreground"), rgb("--info")],
        [`${mode} priority-high / card`, rgb("--priority-high"), rgb("--card")],
        [`${mode} priority-medium / card`, rgb("--priority-medium"), rgb("--card")],
        [`${mode} priority-low / card`, rgb("--priority-low"), rgb("--card")],
        [`${mode} hero-foreground / hero-surface-start`, rgb("--hero-foreground"), rgb("--hero-surface-start")],
        [`${mode} hero-foreground / hero-surface-end`, rgb("--hero-foreground"), rgb("--hero-surface-end")],
        [`${mode} hero-muted / hero-surface-start`, rgb("--hero-muted"), rgb("--hero-surface-start")],
        [`${mode} hero-muted / hero-surface-end`, rgb("--hero-muted"), rgb("--hero-surface-end")],
        [`${mode} hero-surface-end / hero-foreground (CTA)`, rgb("--hero-surface-end"), rgb("--hero-foreground")],
      ];
      for (const [label, fg, bg] of checks) {
        const ratio = contrastRatio(fg, bg);
        assert.ok(ratio >= 4.5, `${label} contrast ${ratio.toFixed(2)}:1 is below 4.5:1`);
      }
    }
  });

  it("defines light-theme glow and card shadow and disables them in dark mode and print", () => {
    const css = fs.readFileSync(path.join(SRC_ROOT, "app", "globals.css"), "utf8");
    assert.match(css, /:root\s*\{[\s\S]*--app-glow:\s*radial-gradient/);
    assert.match(css, /:root\s*\{[\s\S]*--card-shadow:/);
    assert.match(css, /\.dark\s*\{[\s\S]*--app-glow:\s*none;/);
    assert.match(css, /\.dark\s*\{[\s\S]*--card-shadow:\s*none;/);
    assert.match(css, /@media print\s*\{[\s\S]*background-image:\s*none\s*!important;/);
    assert.match(css, /body\s*\{[\s\S]*background-image:\s*var\(--app-glow\);/);
  });
});
