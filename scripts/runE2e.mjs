import { existsSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

const EMULATOR_ENV = {
  ...process.env,
  NEXT_PUBLIC_FIREBASE_API_KEY: "demo-api-key",
  NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: "localhost",
  NEXT_PUBLIC_FIREBASE_PROJECT_ID: "demo-study-lamp",
  NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: "",
  NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: "",
  NEXT_PUBLIC_FIREBASE_APP_ID: "1:0:web:demo",
  NEXT_PUBLIC_SEED_ADMIN_EMAILS: "",
  NEXT_PUBLIC_FIREBASE_FIRESTORE_EMULATOR_HOST: "127.0.0.1:8080",
  NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL: "http://127.0.0.1:9099",
  FIREBASE_PROJECT_ID: "demo-study-lamp",
  FIREBASE_CLIENT_EMAIL: "",
  FIREBASE_PRIVATE_KEY: "",
  FIRESTORE_EMULATOR_HOST: "127.0.0.1:8080",
  FIREBASE_AUTH_EMULATOR_HOST: "127.0.0.1:9099",
  NOTES_ENCRYPTION_KEY: "MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=",
  AI_CONNECTION_ENCRYPTION_KEY: "MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=",
  DRIVE_URL_SIGNING_SECRET: "e2e-test-drive-signing-secret-32-bytes",
  GOOGLE_OAUTH_STATE_SECRET: "e2e-test-google-state-secret-32-bytes",
};

function withJavaOnPath(env) {
  const pathKey = Object.keys(env).find((key) => key.toLowerCase() === "path") ?? "PATH";
  const currentPath = env[pathKey] || "";
  if (process.platform === "win32") {
    const jbrBin = "C:\\Program Files\\Android\\Android Studio\\jbr\\bin";
    if (existsSync(join(jbrBin, "java.exe")) && !currentPath.toLowerCase().includes(jbrBin.toLowerCase())) {
      return { ...env, [pathKey]: `${jbrBin};${currentPath}` };
    }
  }
  return env;
}

function runOrExit(command, args, env) {
  const result = spawnSync(command, args, {
    stdio: "inherit",
    env,
    shell: process.platform === "win32",
  });
  if (result.error) throw result.error;
  if ((result.status ?? 1) !== 0) process.exit(result.status ?? 1);
}

const env = withJavaOnPath(EMULATOR_ENV);

if (process.env.SKIP_E2E_BUILD !== "1") {
  runOrExit("node", ["scripts/syncPdfiumWasm.cjs"], env);
  runOrExit("npx", ["next", "build", "--webpack"], env);
}

const hasLocalFirebase =
  spawnSync("firebase", ["--version"], { stdio: "ignore", env, shell: process.platform === "win32" }).status === 0;

const firebaseCmd = hasLocalFirebase ? "firebase" : "npx";
const firebasePrefix = hasLocalFirebase ? [] : ["-y", "firebase-tools@latest"];
const extraArgs = process.argv.slice(2).map((arg) => JSON.stringify(arg)).join(" ");
const pwCmd = extraArgs ? `npx playwright test ${extraArgs}` : "npx playwright test";
const execArg = process.platform === "win32" ? `"${pwCmd.replace(/"/g, '\\"')}"` : pwCmd;

runOrExit(
  firebaseCmd,
  [...firebasePrefix, "emulators:exec", "--only", "firestore,auth", "--project", "demo-study-lamp", execArg],
  env,
);
