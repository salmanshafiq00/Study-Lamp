import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

export const PROJECT_ID = "demo-study-lamp";
export const AUTH_EMULATOR_ORIGIN = "http://127.0.0.1:9099";
export const FIRESTORE_EMULATOR_ORIGIN = "http://127.0.0.1:8080";

export interface SeededTestUser {
  uid: string;
  email: string;
  password: string;
  displayName: string;
}

export async function clearEmulators(): Promise<void> {
  const [fsRes, authRes] = await Promise.all([
    fetch(`${FIRESTORE_EMULATOR_ORIGIN}/emulator/v1/projects/${PROJECT_ID}/databases/(default)/documents`, {
      method: "DELETE",
    }),
    fetch(`${AUTH_EMULATOR_ORIGIN}/emulator/v1/projects/${PROJECT_ID}/accounts`, {
      method: "DELETE",
    }),
  ]);
  if (!fsRes.ok) throw new Error(`Failed to clear Firestore emulator: ${fsRes.status}`);
  if (!authRes.ok) throw new Error(`Failed to clear Auth emulator: ${authRes.status}`);
}

export async function seedVerifiedTestUser(input: {
  email: string;
  password: string;
  displayName: string;
}): Promise<SeededTestUser> {
  const signUpRes = await fetch(
    `${AUTH_EMULATOR_ORIGIN}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-api-key`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: input.email,
        password: input.password,
        displayName: input.displayName,
        returnSecureToken: true,
      }),
    },
  );
  if (!signUpRes.ok) {
    throw new Error(`Auth emulator signUp failed (${signUpRes.status}): ${await signUpRes.text()}`);
  }
  const signedUp = (await signUpRes.json()) as { localId: string };
  const uid = signedUp.localId;

  const verifyRes = await fetch(
    `${AUTH_EMULATOR_ORIGIN}/identitytoolkit.googleapis.com/v1/projects/${PROJECT_ID}/accounts:update`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer owner",
      },
      body: JSON.stringify({ localId: uid, emailVerified: true }),
    },
  );
  if (!verifyRes.ok) {
    throw new Error(`Auth emulator verify failed (${verifyRes.status}): ${await verifyRes.text()}`);
  }

  // Pre-seed the user profile so the first-visit welcome tour does not ambush smoke navigation.
  const nowIso = new Date().toISOString();
  const profileRes = await fetch(
    `${FIRESTORE_EMULATOR_ORIGIN}/v1/projects/${PROJECT_ID}/databases/(default)/documents/users/${uid}`,
    {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer owner",
      },
      body: JSON.stringify({
        fields: {
          email: { stringValue: input.email },
          displayName: { stringValue: input.displayName },
          role: { stringValue: "student" },
          status: { stringValue: "active" },
          createdAt: { timestampValue: nowIso },
          lastActiveAt: { timestampValue: nowIso },
          interests: { arrayValue: { values: [] } },
          tours: {
            mapValue: {
              fields: {
                welcome: {
                  mapValue: {
                    fields: {
                      v: { integerValue: "3" },
                      status: { stringValue: "dismissed" },
                    },
                  },
                },
              },
            },
          },
        },
      }),
    },
  );
  if (!profileRes.ok) {
    throw new Error(`Firestore emulator profile seed failed (${profileRes.status}): ${await profileRes.text()}`);
  }

  return { uid, ...input };
}

export async function signInWithUi(page: Page, user: SeededTestUser): Promise<void> {
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(user.email);
  await page.getByLabel("Password", { exact: true }).fill(user.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL("**/dashboard");
}

export async function expectNoAxeViolations(page: Page, contextLabel: string): Promise<void> {
  // Let CSS entrance fades settle so axe evaluates true settled contrast ratios.
  await page.evaluate(async () => {
    await Promise.all(
      document.getAnimations().map((animation) => animation.finished.catch(() => undefined)),
    );
  });

  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa"])
    .analyze();

  const summary = results.violations.map((violation) => {
    const targets = violation.nodes.map((node) => node.target.join(" ")).join("; ");
    return `[${violation.impact ?? "unknown"}] ${violation.id}: ${violation.help} (${targets})`;
  });

  expect(summary, `Accessibility violations on ${contextLabel}:\n${summary.join("\n")}`).toEqual([]);
}
