import { expect, test } from "@playwright/test";
import {
  clearEmulators,
  expectNoAxeViolations,
  seedVerifiedTestUser,
  signInWithUi,
  type SeededTestUser,
} from "./helpers/emulator";

test.describe("Study Lamp smoke suite (Firebase emulators)", () => {
  let testUser: SeededTestUser;

  test.beforeEach(async ({ page }) => {
    await clearEmulators();
    testUser = await seedVerifiedTestUser({
      email: "e2e-student@example.com",
      password: "Password123!",
      displayName: "E2E Student",
    });

    // Keep tests deterministic without hitting external YouTube oEmbed servers.
    await page.route("https://www.youtube.com/oembed**", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          title: "Emulator Smoke Test Video",
          author_name: "Study Lamp Test Channel",
          thumbnail_url: "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg",
        }),
      });
    });
  });

  test("login flow and axe check", async ({ page }) => {
    await page.goto("/login");
    await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
    await expectNoAxeViolations(page, "login page");

    await page.getByLabel("Email", { exact: true }).fill(testUser.email);
    await page.getByLabel("Password", { exact: true }).fill(testUser.password);
    await page.getByRole("button", { name: "Sign in" }).click();

    await page.waitForURL("**/dashboard");
    await expect(page.getByRole("heading", { name: /Home|Welcome/i })).toBeVisible();
    await expectNoAxeViolations(page, "dashboard after login");
  });

  test("navigation across core routes and axe checks", async ({ page }) => {
    await signInWithUi(page, testUser);

    const routes = [
      { navName: "Playlists", url: /\/playlists$/, heading: /Playlists/i },
      { navName: "Study Materials", url: /\/study-materials$/, heading: /Study Materials/i },
      { navName: "Note", url: /\/notes/, heading: null },
      { navName: "Goals", url: /\/goals$/, heading: /Goals/i },
      { navName: "Roadmap", url: /\/roadmap$/, heading: /Roadmap/i },
    ];

    const mainNav = page.getByRole("navigation", { name: "Main" });
    for (const item of routes) {
      await mainNav.getByRole("link", { name: item.navName, exact: true }).click();
      await expect(page).toHaveURL(item.url);
      if (item.heading) {
        await expect(page.getByRole("heading", { name: item.heading }).first()).toBeVisible();
      } else {
        await expect(page.getByRole("button", { name: "New page" }).first()).toBeVisible();
      }
      await expectNoAxeViolations(page, `route ${item.navName}`);
    }

    await page.getByRole("button", { name: "Settings" }).click();
    await page.getByRole("link", { name: "General", exact: true }).click();
    await expect(page).toHaveURL(/\/settings$/);
    await expect(page.getByRole("heading", { name: /Settings/i }).first()).toBeVisible();
    await expectNoAxeViolations(page, "settings page");
  });

  test("add a video to a personal playlist and axe check", async ({ page }) => {
    await signInWithUi(page, testUser);
    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Playlists", exact: true }).click();
    await expect(page).toHaveURL(/\/playlists$/);

    await page.getByRole("button", { name: "New Playlist" }).click();
    await page.getByPlaceholder("e.g. My Interview Prep").fill("Smoke Test Playlist");
    await page.getByRole("button", { name: "Create", exact: true }).click();

    const playlistLink = page.getByRole("link", { name: /Smoke Test Playlist/i }).first();
    await expect(playlistLink).toBeVisible();
    await playlistLink.click();

    await expect(page).toHaveURL(/\/playlists\/.+/);
    await expect(page.getByRole("heading", { name: "Smoke Test Playlist" })).toBeVisible();

    await page.getByRole("button", { name: "Add video" }).first().click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();

    await dialog.getByPlaceholder("https://www.youtube.com/watch?v=...").fill("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
    await expect(dialog.getByText("Metadata detected successfully.")).toBeVisible();
    await expect(dialog.getByPlaceholder("Video title")).toHaveValue("Emulator Smoke Test Video");
    await dialog.getByRole("button", { name: "Add video" }).click();

    await expect(dialog).toBeHidden();
    await expect(page.getByText("Emulator Smoke Test Video").first()).toBeVisible();
    await expectNoAxeViolations(page, "playlist detail after adding video");
  });

  test("create and open an encrypted note and axe check", async ({ page }) => {
    await signInWithUi(page, testUser);
    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Note", exact: true }).click();
    await expect(page).toHaveURL(/\/notes/);

    await page.getByRole("button", { name: "New page" }).first().click();
    await expect(page).toHaveURL(/\/notes\/.+/);

    const titleInput = page.getByLabel("Page title");
    await expect(titleInput).toBeVisible();
    await titleInput.fill("Emulator Encrypted Note");
    await titleInput.blur();

    const editor = page.locator(".note-content[contenteditable='true']");
    await expect(editor).toBeVisible();
    await editor.click();
    await page.keyboard.type("Smoke test note body persisted via emulator.");

    await page.getByRole("button", { name: "Save now (Ctrl+S)" }).click();
    await expect(page.getByText("Saved", { exact: true }).first()).toBeVisible();
    await expectNoAxeViolations(page, "note editor");

    // Reload to confirm the encrypted note key and body round-trip from the emulator.
    await page.reload();
    await expect(page.getByLabel("Page title")).toHaveValue("Emulator Encrypted Note");
    await expect(page.locator(".note-content")).toContainText("Smoke test note body persisted via emulator.");
  });

  test("offline page renders and passes axe check", async ({ page }) => {
    await page.goto("/offline");
    await expect(page.getByRole("heading", { name: "You are offline" })).toBeVisible();
    await expect(page.getByText(/Pages you opened recently/i)).toBeVisible();
    await expectNoAxeViolations(page, "offline page");
  });
});
