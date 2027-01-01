import { readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

function findTestFiles(directory) {
  const files = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...findTestFiles(path));
    else if (entry.isFile() && entry.name.endsWith(".test.ts")) files.push(path);
  }
  return files.sort();
}

function batchByArgLength(files, maxChars = 16000) {
  const batches = [];
  let current = [];
  let chars = 0;
  for (const file of files) {
    // Keep each invocation well below Windows' 32 KiB CreateProcess command-line limit.
    const argCost = file.length + 3;
    if (current.length > 0 && chars + argCost > maxChars) {
      batches.push(current);
      current = [];
      chars = 0;
    }
    current.push(file);
    chars += argCost;
  }
  if (current.length > 0) batches.push(current);
  return batches;
}

const testFiles = findTestFiles("src");
if (testFiles.length === 0) {
  // Without this guard `tsx --test` with no files would run its default discovery and could report a false pass.
  console.error("No *.test.ts files found under src/.");
  process.exit(1);
}

const require = createRequire(import.meta.url);
const tsxCli = require.resolve("tsx/cli");

for (const batch of batchByArgLength(testFiles)) {
  const result = spawnSync(process.execPath, [tsxCli, "--test", ...batch], {
    stdio: "inherit",
  });
  if (result.error) throw result.error;
  if ((result.status ?? 1) !== 0) process.exit(result.status ?? 1);
}

const iconCheck = spawnSync(process.execPath, ["scripts/checkIcons.mjs"], {
  stdio: "inherit",
});
if (iconCheck.error) throw iconCheck.error;
process.exit(iconCheck.status ?? 1);
