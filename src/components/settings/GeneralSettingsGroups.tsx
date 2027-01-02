"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { toast } from "sonner";
import {
  BookOpen,
  HardDrive,
  HelpCircle,
  Keyboard,
  NotebookPen,
  Palette,
  RotateCcw,
} from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { useGeneralPrefs } from "@/components/settings/GeneralPrefsProvider";
import { useTour } from "@/components/tour/TourProvider";
import { useShortcuts } from "@/components/shortcuts/ShortcutsProvider";
import { usePwaInstall } from "@/hooks/usePwaInstall";
import { OfflineCenterCard } from "@/components/settings/OfflineCenterCard";
import { SettingsCard, SettingsRow, type SettingsGroup } from "@/components/settings/SettingsLayout";
import { PrefSelect, ToolbarPositionRow, ViewerRow } from "@/components/settings/SettingsControls";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { VIEWER_LABELS } from "@/lib/documentViewer";
import { NOTE_BG_DEFAULT, NOTE_PALETTES, isNoteBg } from "@/lib/notes/noteThemes";

interface UseGeneralSettingsGroupsArgs {
  mounted: boolean;
  defaultLanguage: "en" | "bn";
  languageSaving: boolean;
  changeLanguage: (language: "en" | "bn") => Promise<void>;
}

/** Builds the General and Account settings sections for UnifiedSettingsView. */
export function useGeneralSettingsGroups({
  mounted,
  defaultLanguage,
  languageSaving,
  changeLanguage,
}: UseGeneralSettingsGroupsArgs): SettingsGroup[] {
  const router = useRouter();
  const { user, profile, logout } = useAuth();
  const { theme, setTheme } = useTheme();
  const { prefs, setPrefs } = useGeneralPrefs();
  const { startTour, resetAll } = useTour();
  const { enabled: shortcutsEnabled, setEnabled: setShortcutsEnabled, openHelp } = useShortcuts();
  const pwa = usePwaInstall();

  return React.useMemo(
    () => [
      {
        id: "appearance",
        section: "General",
        label: "Appearance & Language",
        description: "Theme and default language for AI-generated content.",
        icon: Palette,
        keywords: ["theme", "dark", "light", "system", "language", "english", "bengali", "bangla"],
        render: () => (
          <>
            <SettingsCard title="Appearance" description="Light, dark, or follow your device.">
              <SettingsRow label="Theme">
                {mounted ? (
                  <Select value={theme ?? "system"} onValueChange={setTheme}>
                    <SelectTrigger className="w-40" aria-label="Theme"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="system">System</SelectItem>
                      <SelectItem value="light">Light</SelectItem>
                      <SelectItem value="dark">Dark</SelectItem>
                    </SelectContent>
                  </Select>
                ) : <div className="h-10 w-40" />}
              </SettingsRow>
            </SettingsCard>

            <SettingsCard
              title="Language"
              description="Default language for everything the AI generates. You can change it for one generation next to each Generate button."
            >
              <SettingsRow label="Default AI language">
                <Select
                  value={defaultLanguage}
                  onValueChange={(value) => { if (value === "en" || value === "bn") void changeLanguage(value); }}
                  disabled={languageSaving}
                >
                  <SelectTrigger className="w-24" aria-label="Default AI language"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="en">EN</SelectItem>
                    <SelectItem value="bn">BN</SelectItem>
                  </SelectContent>
                </Select>
              </SettingsRow>
            </SettingsCard>
          </>
        ),
      },
      {
        id: "notes",
        section: "General",
        label: "Notes",
        description: "Storage, editor appearance, typography, and selection toolbar.",
        icon: NotebookPen,
        keywords: ["notes", "large pages", "drive", "firebase", "background", "paper", "width", "font", "serif", "sans", "toolbar", "reset"],
        render: () => (
          <SettingsCard
            title="Note editor"
            description="Where large Note pages are saved and how pages look while you write. Text is encrypted in your browser either way."
          >
            <SettingsRow
              label="Large pages"
              hint="Ask each time, always use Google Drive, or keep it in Firebase while it fits under the size limit."
            >
              <PrefSelect
                prefKey="notesLargeBodies"
                label="Large Note pages"
                valueOf={(v) => v}
                parse={(v) => (v === "drive" || v === "keep" ? v : "ask")}
                options={[
                  { value: "ask", label: "Ask each time" },
                  { value: "drive", label: "Google Drive" },
                  { value: "keep", label: "Keep in Firebase" },
                ]}
                width="w-44"
              />
            </SettingsRow>
            <SettingsRow
              label="Editor background"
              hint="The paper colour behind your note. Follows light and dark theme."
            >
              <PrefSelect
                prefKey="noteBg"
                label="Note editor background"
                valueOf={(v) => v}
                parse={(v) => (isNoteBg(v) ? v : "paper")}
                options={NOTE_PALETTES.map((palette) => ({ value: palette.key, label: palette.name }))}
                width="w-40"
              />
            </SettingsRow>
            <SettingsRow label="Text width">
              <PrefSelect
                prefKey="noteWidth"
                label="Note text width"
                valueOf={(v) => v}
                parse={(v) => (v === "narrow" || v === "wide" ? v : "normal")}
                options={[
                  { value: "narrow", label: "Narrow" },
                  { value: "normal", label: "Normal" },
                  { value: "wide", label: "Wide" },
                ]}
                width="w-36"
              />
            </SettingsRow>
            <SettingsRow label="Body font">
              <PrefSelect
                prefKey="noteFont"
                label="Note body font"
                valueOf={(v) => v}
                parse={(v) => (v === "serif" ? "serif" : "sans")}
                options={[
                  { value: "sans", label: "Sans" },
                  { value: "serif", label: "Serif" },
                ]}
                width="w-32"
              />
            </SettingsRow>
            <ToolbarPositionRow />
            <SettingsRow
              label="Reset appearance"
              hint="Return background, width and font to Paper, Normal and Sans."
            >
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={prefs.noteBg === NOTE_BG_DEFAULT && prefs.noteWidth === "normal" && prefs.noteFont === "sans"}
                onClick={() => {
                  const previous = { noteBg: prefs.noteBg, noteWidth: prefs.noteWidth, noteFont: prefs.noteFont };
                  void setPrefs({ noteBg: NOTE_BG_DEFAULT, noteWidth: "normal", noteFont: "sans" }).then(() => {
                    toast("Appearance reset", {
                      action: { label: "Undo", onClick: () => void setPrefs(previous) },
                    });
                  });
                }}
              >
                <RotateCcw className="mr-1.5 h-3.5 w-3.5" aria-hidden />
                Reset appearance
              </Button>
            </SettingsRow>
          </SettingsCard>
        ),
      },
      {
        id: "reading",
        section: "General",
        label: "Reading & Materials",
        description: "How your study materials list and document viewers open.",
        icon: BookOpen,
        keywords: ["study materials", "grid", "list", "sort", "reading", "pdf", "zoom", "viewer", "google docs", "sheets", "office", "word", "excel", "powerpoint", "study panel", "dock"],
        render: () => (
          <>
            <SettingsCard title="Study Materials" description="How your study materials list opens.">
              <SettingsRow label="Default view">
                <PrefSelect
                  prefKey="studyViewMode"
                  label="Default view"
                  valueOf={(v) => v}
                  parse={(v) => (v === "list" ? "list" : "grid")}
                  options={[{ value: "grid", label: "Grid" }, { value: "list", label: "List" }]}
                  width="w-40"
                />
              </SettingsRow>
              <SettingsRow label="Default sort">
                <PrefSelect
                  prefKey="studySort"
                  label="Default sort"
                  valueOf={(v) => v}
                  parse={(v) => (v === "title" || v === "size" ? v : "recent")}
                  options={[{ value: "recent", label: "Recently added" }, { value: "title", label: "Title" }, { value: "size", label: "File size" }]}
                  width="w-44"
                />
              </SettingsRow>
            </SettingsCard>

            <SettingsCard title="Reading" description="How documents open. You can also switch the viewer on the document page itself.">
              <SettingsRow
                label="Study panel position"
                hint="Where Summary, Quiz and Notes sit on large screens. Automatic puts it beside the page on very wide screens and under it otherwise. Phones always use a bottom sheet."
              >
                <PrefSelect
                  prefKey="studyDock"
                  label="Study panel position"
                  valueOf={(v) => v ?? "auto"}
                  parse={(v) => (v === "right" || v === "bottom" || v === "hidden" ? v : null)}
                  options={[{ value: "auto", label: "Automatic" }, { value: "right", label: "Right" }, { value: "bottom", label: "Bottom" }, { value: "hidden", label: "Hidden" }]}
                />
              </SettingsRow>
              <SettingsRow label="Default PDF zoom">
                <PrefSelect
                  prefKey="readerZoom"
                  label="Default PDF zoom"
                  valueOf={(v) => v}
                  parse={(v) => (v === "fit-page" || v === "actual" ? v : "fit-width")}
                  options={[{ value: "fit-width", label: "Fit width" }, { value: "fit-page", label: "Fit page" }, { value: "actual", label: "100 %" }]}
                  width="w-40"
                />
              </SettingsRow>
            </SettingsCard>

            <SettingsCard
              title="Default viewer"
              description="Choose the built-in reader or Google/Drive preview per file type. PowerPoint files always open in the Drive preview."
            >
              <ViewerRow prefKey="viewerPdf" title="PDFs" previewKind="drive-preview" previewLabel={VIEWER_LABELS["drive-preview"]} />
              <ViewerRow prefKey="viewerGoogleDoc" title="Google Docs" previewKind="google-preview" previewLabel={VIEWER_LABELS["google-preview"]} />
              <ViewerRow prefKey="viewerGoogleSheet" title="Google Sheets" previewKind="google-preview" previewLabel={VIEWER_LABELS["google-preview"]} />
              <ViewerRow prefKey="viewerOffice" title="Word and Excel files" previewKind="drive-preview" previewLabel={VIEWER_LABELS["drive-preview"]} />
            </SettingsCard>
          </>
        ),
      },
      {
        id: "shortcuts",
        section: "General",
        label: "Keyboard Shortcuts",
        description: "Player keys and quick navigation shortcuts in this browser.",
        icon: Keyboard,
        keywords: ["keyboard", "shortcuts", "hotkeys", "player", "space", "arrow"],
        render: () => (
          <SettingsCard
            title="Keyboard shortcuts"
            description="YouTube-style keys for the video player (Space, J, L, arrows, F, M ...), plus quick actions such as A to save a video. Shortcuts pause while you type. This choice is kept in this browser."
          >
            <SettingsRow label="Use keyboard shortcuts">
              <Switch checked={shortcutsEnabled} onCheckedChange={setShortcutsEnabled} aria-label="Use keyboard shortcuts" />
            </SettingsRow>
            <SettingsRow label="See every shortcut" hint="You can also press ? on any page.">
              <Button variant="outline" size="sm" onClick={openHelp}>Show shortcuts</Button>
            </SettingsRow>
          </SettingsCard>
        ),
      },
      {
        id: "offline",
        section: "General",
        label: "App & Offline",
        description: "Install Study Lamp and manage offline pages, cached notes, and device storage.",
        icon: HardDrive,
        keywords: ["app", "install", "pwa", "offline", "cache", "storage", "sync", "queue", "shared device", "clear data", "persistent"],
        render: () => (
          <>
            <SettingsCard
              title="App"
              description="Install Study Lamp for a full-screen app experience. Pages you opened recently and your saved data stay available offline; AI, Drive, and video playback need a connection."
            >
              {pwa.isStandalone ? (
                <SettingsRow label="Installation status" hint="This app is running from its installed window.">
                  <Badge variant="secondary">Installed</Badge>
                </SettingsRow>
              ) : pwa.canInstall ? (
                <SettingsRow label="Install Study Lamp" hint="Available in supported Chromium browsers.">
                  <Button type="button" size="sm" onClick={() => void pwa.promptInstall()}>Install app</Button>
                </SettingsRow>
              ) : pwa.platform === "ios" ? (
                <SettingsRow label="Install Study Lamp" hint="On iPhone or iPad: tap Share, then Add to Home Screen.">
                  <Badge variant="outline">Add to Home Screen</Badge>
                </SettingsRow>
              ) : pwa.platform === "macos-safari" ? (
                <SettingsRow label="Install Study Lamp" hint="In Safari on Mac: open File, then Add to Dock.">
                  <Badge variant="outline">Add to Dock</Badge>
                </SettingsRow>
              ) : pwa.platform === "firefox" ? (
                <SettingsRow label="Install Study Lamp" hint="Works offline in the browser. Install is not available here.">
                  <Badge variant="outline">Browser tab</Badge>
                </SettingsRow>
              ) : (
                <SettingsRow label="Install Study Lamp" hint="Use your browser's install option if available.">
                  <Badge variant="outline">Use browser menu</Badge>
                </SettingsRow>
              )}
            </SettingsCard>

            <OfflineCenterCard />
          </>
        ),
      },
      {
        id: "account",
        section: "Account",
        label: "Help & Account",
        description: "Guided tours, dismissed hints, and your signed-in account.",
        icon: HelpCircle,
        keywords: ["help", "tour", "welcome", "hints", "account", "sign out", "logout", "email"],
        render: () => (
          <>
            <SettingsCard title="Help" description="Guided tours and hints.">
              <SettingsRow label="Welcome tour" hint="Walk through the main features on the dashboard.">
                <Button type="button" variant="outline" size="sm" onClick={() => startTour("welcome", { force: true })}>
                  Replay welcome tour
                </Button>
              </SettingsRow>
              <SettingsRow label="Dismissed hints" hint="Re-enable page tips and tour badges you dismissed.">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => { void resetAll().then(() => toast.success("Tours reset — they'll be offered again.")); }}
                >
                  Reset dismissed hints
                </Button>
              </SettingsRow>
            </SettingsCard>

            <SettingsCard title="Account" description="The account you are signed in with.">
              <SettingsRow label={profile?.email ?? user?.email ?? "Signed in"}>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={async () => {
                    const signedOut = await logout();
                    if (!signedOut) return;
                    router.push("/login");
                    toast.success("Logged out");
                  }}
                >
                  Sign out
                </Button>
              </SettingsRow>
            </SettingsCard>
          </>
        ),
      },
    ],
    [
      mounted,
      theme,
      setTheme,
      defaultLanguage,
      changeLanguage,
      languageSaving,
      prefs.noteBg,
      prefs.noteWidth,
      prefs.noteFont,
      setPrefs,
      shortcutsEnabled,
      setShortcutsEnabled,
      openHelp,
      pwa,
      startTour,
      resetAll,
      profile?.email,
      user?.email,
      logout,
      router,
    ],
  );
}
