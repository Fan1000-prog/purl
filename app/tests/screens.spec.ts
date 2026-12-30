import { test, expect, type Page } from "@playwright/test";

// The redesigned screens against the dev-only Tauri mock (src/dev/mock-tauri.ts).
const SCREENS = [
  { view: "home", title: "Dictation" },
  { view: "dictionary", title: "Dictionary" },
  { view: "snippets", title: "Snippets" },
  { view: "transforms", title: "Transforms" },
  { view: "settings", title: "Settings" },
  { view: "insights", title: "Insights" },
  { view: "subscription", title: "Subscription" },
] as const;

async function open(page: Page, params = "") {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`/?mock=1&onboarded=1&step_ms=30${params}`);
  await expect(page.locator("#view-home")).toBeVisible();
  return errors;
}

async function go(page: Page, view: string) {
  await page.locator(`.nav-btn[data-view="${view}"]`).click();
  await expect(page.locator(`#view-${view}`)).toBeVisible();
}

const calls = (page: Page, cmd: string) =>
  page.evaluate((c) => window.__purlMock!.calls.filter((x) => x.cmd === c).map((x) => x.args as any), cmd);

for (const scheme of ["light", "dark"] as const) {
  test(`every screen renders in ${scheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    const errors = await open(page, "&data=demo&models=ready");
    for (const s of SCREENS) {
      await go(page, s.view);
      await expect(page.locator(`#view-${s.view} .page-title`)).toHaveText(s.title);
      await expect(page.locator(`.nav-btn[data-view="${s.view}"]`)).toHaveAttribute("aria-current", "page");
    }
    const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(bg).toBe(scheme === "light" ? "rgb(255, 254, 250)" : "rgb(33, 29, 32)");
    expect(errors).toEqual([]);
  });
}

test("empty states on every list", async ({ page }) => {
  await open(page, "&models=ready");
  await expect(page.locator("#last-empty")).toBeVisible();
  await expect(page.locator("#history-empty")).toBeVisible();
  await expect(page.locator("#clear-history-btn")).toBeHidden();
  await go(page, "dictionary");
  await expect(page.locator("#dict-empty")).toBeVisible();
  await expect(page.locator("#learned-empty")).toBeVisible();
  await go(page, "snippets");
  await expect(page.locator("#snippet-empty")).toBeVisible();
  await go(page, "transforms");
  await expect(page.locator("#transforms-empty")).toBeVisible();
});

test("error states on every list, and no form that could overwrite the file", async ({ page }) => {
  await open(page, "&models=ready&fail_cmd=get_history,get_stats,get_glossary,get_learned_rules,get_snippets,get_transforms");
  await expect(page.locator("#history-error")).toContainText("Couldn't load your history");
  await expect(page.locator("#home-stats")).toContainText("Couldn't load your stats");
  await go(page, "dictionary");
  await expect(page.locator("#dict-error")).toContainText("Couldn't load your dictionary");
  await expect(page.locator("#dict-form")).toBeHidden();
  await expect(page.locator("#learned-msg")).toContainText("Couldn't load learned corrections");
  await go(page, "snippets");
  await expect(page.locator("#snippet-error")).toContainText("Couldn't load your snippets");
  await expect(page.locator("#snippet-form")).toBeHidden();
  await go(page, "transforms");
  await expect(page.locator("#transform-list .error-state")).toContainText("Couldn't load your transforms");
  await expect(page.locator("#transforms-reset")).toBeHidden();
});

test("Home: last dictation toggles cleaned and raw, and updates on a new result", async ({ page }) => {
  await open(page, "&data=demo&models=ready");
  await expect(page.locator("#last-text")).toHaveText("Hey Sam, thanks for the notes. I'll send the deck by Friday.");
  await page.locator(".history-entry:visible").first().click();
  await page.getByRole("button", { name: "Show original" }).click();
  await expect(page.locator("#last-text")).toHaveText("hey sam thanks for the notes ill send the deck by friday");
  await page.getByRole("button", { name: "Show cleaned text" }).click();
  await page.evaluate(() => window.__purlMock!.dictate("Testing Purl, one two three."));
  await expect(page.locator("#home-title")).toHaveText("Text ready");
  await expect(page.locator("#home-state")).toHaveAttribute("data-state", "done");
  await expect(page.locator("#last-text")).toHaveText("Testing Purl, one two three.");
});

test("Home distinguishes a transcript from clipboard fallback and recovers from errors", async ({ page }) => {
  await open(page, "&models=ready&ax=denied");
  await expect(page.locator("#home-output")).toHaveText("Let go to copy.");
  await page.evaluate(() => {
    window.__purlMock!.emit("state", "processing");
    window.__purlMock!.emit("result", { raw: "hello", cleaned: "Hello" });
  });
  await expect(page.locator("#toggle-btn")).toBeDisabled();
  await page.evaluate(() => window.__purlMock!.emit("state", "copied"));
  await expect(page.locator("#note")).toContainText("Paste with ⌘V");
  await page.evaluate(() => {
    window.__purlMock!.emit("state", "processing");
    window.__purlMock!.emit("pipeline-error", "Clipboard unavailable");
  });
  await expect(page.locator("#toggle-btn")).toBeEnabled();
  await expect(page.locator("#note")).toHaveText("Clipboard unavailable");
});

test("Home banners: Accessibility denied, speech model missing, speech failed", async ({ page }) => {
  await open(page, "&models=ready&ax=denied");
  await expect(page.locator("#home-banner")).toContainText("Accessibility to paste at the cursor");
  await expect(page.locator("#home-banner").getByRole("button", { name: "Open Accessibility settings" })).toBeVisible();

  await open(page, "");
  await expect(page.locator("#home-banner")).toContainText("Download the speech model");
  await expect(page.locator("#home-title")).toHaveText("One more step.");
  await expect(page.locator("#home-state")).toHaveAttribute("data-state", "blocked");
  await expect(page.locator("#toggle-btn")).toBeDisabled();
  await page.locator("#home-banner").getByRole("button", { name: "Download" }).click();
  await expect(page.locator("#home-banner")).toBeHidden();
  await expect(page.locator("#toggle-btn")).toBeEnabled();

  await open(page, "&models=ready&stt=failed");
  await expect(page.locator("#home-banner")).toContainText("couldn't load");
  await expect(page.locator("#home-title")).toHaveText("Speech isn't working.");
});

test("Dictionary: add and remove keep the rest of the file, comments included", async ({ page }) => {
  await open(page, "&data=demo&models=ready");
  await go(page, "dictionary");
  await expect(page.locator("#dict-list li")).toHaveCount(3);
  await page.locator("#dict-open").click();
  await page.locator("#dict-term").fill("Fani");
  await page.locator("#dict-form button[type=submit]").click();
  await expect(page.locator("#dict-list li")).toHaveCount(4);
  await page.locator("#dict-term").fill("yesware");
  await page.locator("#dict-form button[type=submit]").click();
  await expect(page.locator("#dict-msg")).toHaveText('"yesware" is already in your dictionary.');
  await page.getByRole("button", { name: "Remove Yesware" }).click();
  await expect(page.locator("#dict-list li")).toHaveCount(3);
  const saved = await calls(page, "save_glossary");
  expect(saved.at(-1).content).toBe("# My words\npr = PR\nGoogle Chat\nFani\n");
});

test("Settings: choosing Smart without a model downloads it, then turns Smart on", async ({ page }) => {
  await open(page, "&data=demo&cleanup=off");
  await go(page, "settings");
  await expect(page.locator('#cleanup-mode button[data-value="off"]')).toHaveAttribute("aria-checked", "true");
  await page.locator('#cleanup-mode button[data-value="smart"]').click();
  await expect(page.locator("#cleanup-help")).toContainText("Smart turns on when the download finishes");
  // The help says Fast is used meanwhile, so the backend must be on Fast, not Off.
  await expect.poll(async () => (await calls(page, "save_settings")).at(-1)?.newSettings.cleanup_mode).toBe("fast");
  const card = page.locator("#smart-download .model-card");
  await expect(card).toContainText("Smart cleanup");
  await expect(card).toContainText("1.4 GB");
  expect((await calls(page, "save_settings")).some((a) => a.newSettings.cleanup_mode === "smart")).toBe(false);

  await page.locator('#smart-model button[data-value="qwen3.5-4b"]').click();
  await expect(card).toContainText("3.0 GB");
  await card.getByRole("button", { name: "Download" }).click();
  await expect(card).toHaveAttribute("data-state", "ready");
  await expect(page.locator("#cleanup-help")).toContainText("language model on this computer");
  const last = (await calls(page, "save_settings")).at(-1).newSettings;
  expect(last).toMatchObject({ cleanup_mode: "smart", smart_model: "qwen3.5-4b" });
});

test("Settings: toggles save on change; models can be deleted after a confirm", async ({ page }) => {
  await open(page, "&models=ready");
  await go(page, "settings");
  await page.locator("#command-detection").click();
  await expect.poll(async () => (await calls(page, "save_settings")).at(-1)?.newSettings.command_detection).toBe(false);
  await page.locator(".settings-tabs [data-section=models]").click();
  const del = page.getByRole("button", { name: "Delete Parakeet v3 (speech)" });
  await del.click();
  await expect(del).toHaveText("Delete? Re-download any time.");
  await del.click();
  await expect(page.locator("#models-list")).toContainText("Parakeet v3 (speech)671 MB · not downloaded");
});

test("macOS: Home and Settings say hold to talk", async ({ page }) => {
  await open(page, "&models=ready&data=demo");
  await expect(page.locator("#home-hint")).toHaveText("Hold ⌘⇧Space to talk Let go to paste.");
  await go(page, "settings");
  await expect(page.locator("#view-settings .setting", { hasText: "Hotkey" }).locator(".setting-help")).toHaveText(
    "Hold to talk. Release to finish.",
  );
});

test("Windows mode: no learning, Ctrl hotkeys", async ({ page }) => {
  await open(page, "&platform=windows&models=ready&data=demo");
  await expect(page.locator("#hotkey-label")).toHaveText("Ctrl+Shift+Space");
  // Hold to talk: a tap is discarded, so the hint must never say "press".
  await expect(page.locator("#home-hint")).toHaveText("Hold Ctrl+Shift+Space to talk Let go to paste.");
  await go(page, "settings");
  await expect(page.locator("#learn-corrections")).toBeDisabled();
  await expect(page.locator("#learn-help")).toHaveText("Coming to Windows soon.");
  await go(page, "dictionary");
  await expect(page.locator("#learned-section")).toBeHidden();
  await go(page, "transforms");
  await expect(page.locator(".transform-chip").first()).toHaveText("Alt+1");
});

test("Transforms say they need Smart cleanup's model when none is downloaded", async ({ page }) => {
  await open(page, "&data=demo");
  await go(page, "transforms");
  await expect(page.locator("#transforms-needs-smart")).toContainText("Transforms use Smart cleanup's model");
});

test("settings that fail to load lock every control", async ({ page }) => {
  await open(page, "&models=ready&fail_cmd=get_settings");
  await go(page, "settings");
  await expect(page.locator("#settings-msg")).toContainText("Couldn't load your settings");
  await expect(page.locator("#learn-corrections")).toBeDisabled();
  await expect(page.locator('#cleanup-mode button[data-value="smart"]')).toBeDisabled();
});

test("360 px wide: no horizontal scroll on any screen", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 700 });
  await open(page, "&data=demo&models=ready");
  for (const s of SCREENS) {
    await go(page, s.view);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, s.view).toBeLessThanOrEqual(0);
  }
});

test("the what's-new card owes the 90-second disclosure on macOS only", async ({ page }) => {
  await open(page, "&models=ready&disclosed=0");
  const card = page.locator("#field-notice");
  await expect(card).toBeVisible();
  await expect(card).toContainText("up to 90 seconds after pasting");
  await card.getByRole("button", { name: "Got it" }).click();
  await expect(card).toBeHidden();
  expect((await calls(page, "save_settings")).at(-1).newSettings.field_reading_disclosed).toBe(true);

  await open(page, "&models=ready&disclosed=0&platform=windows");
  await expect(page.locator("#field-notice")).toBeHidden();
  // A new version on Windows: still no field-reading paragraph, so no card.
  await open(page, "&models=ready&platform=windows&version=1.0.0");
  await expect(page.locator("#field-notice")).toBeHidden();
});

test("radio groups: one Tab stop each, arrow keys move focus and select, wrapping", async ({ page }) => {
  await open(page, "&data=demo&models=ready");
  await page.locator(".history-entry:visible").first().click();
  const original = page.locator("#show-original");
  await original.focus();
  await page.keyboard.press("Space");
  await expect(original).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#last-text")).toHaveText("hey sam thanks for the notes ill send the deck by friday");
  await page.keyboard.press("Enter");
  await expect(original).toHaveAttribute("aria-pressed", "false");

  await go(page, "settings");
  const mode = (v: string) => page.locator(`#cleanup-mode button[data-value="${v}"]`);
  await expect(mode("fast")).toHaveAttribute("tabindex", "0");
  await expect(mode("off")).toHaveAttribute("tabindex", "-1");
  await mode("fast").focus();
  await page.keyboard.press("ArrowRight");
  await expect(mode("smart")).toBeFocused();
  await expect(mode("smart")).toHaveAttribute("aria-checked", "true");
  await expect(mode("smart")).toHaveAttribute("tabindex", "0");
  await page.keyboard.press("ArrowDown"); // wraps to Off
  await expect(mode("off")).toBeFocused();
  await expect(mode("off")).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("ArrowUp"); // wraps back to Smart
  await expect(mode("smart")).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(mode("fast")).toBeFocused();
  await expect(mode("fast")).toHaveAttribute("aria-checked", "true");
  await expect.poll(async () => (await calls(page, "save_settings")).at(-1)?.newSettings.cleanup_mode).toBe("fast");
});

test("the 90-second disclosure has one source: Settings help and the what's-new card", async ({ page }) => {
  await open(page, "&models=ready&disclosed=0");
  await expect(page.locator("#fn-learning")).toHaveText(
    "Learn corrections is optional. When enabled, Purl reads the pasted field for up to 90 seconds after pasting (less once you stop editing) to notice your edits. Review your choice in Settings → Learn corrections.",
  );
  await expect(page.locator("#fn-learning strong")).toHaveText("Learn corrections is optional.");
  await expect(page.locator("#learn-help")).toHaveText(
    "When enabled, Purl reads the pasted field for up to 90 seconds after pasting (less once you stop editing). Corrections and nearby words stay on this Mac. Purl skips fields marked as passwords.",
  );
  const html = await (await page.request.get("/index.html")).text();
  expect(html).not.toContain("90 seconds");
});

test("shortcut keys stay consistent when a modifier changes", async ({ page }) => {
  const errors = await open(page, "&models=ready&data=demo");
  const shortcut = page.locator("#hotkey-label");
  await expect(shortcut).toHaveAttribute("aria-label", "Command + Shift + Space");
  await expect(shortcut.locator("kbd")).toHaveCount(3);
  await expect(shortcut.locator("svg")).toHaveCount(2);
  await go(page, "settings");
  const recorder = page.locator("#hotkey-recorder");
  await recorder.getByRole("button", { name: "Change" }).click();
  await page.keyboard.press("Alt+Shift+K");
  await expect(recorder.locator(".shortcut")).toHaveAttribute("aria-label", "Option + Shift + K");
  await go(page, "home");
  await expect(shortcut).toHaveAttribute("aria-label", "Option + Shift + K");
  await expect(shortcut.locator("kbd").last()).toHaveText("K");
  expect(errors).toEqual([]);
});

test("history search filters all entries locally without hiding the latest result", async ({ page }) => {
  await open(page, "&models=ready&data=demo");
  const query = page.locator("#history-query");
  await expect(page.locator(".history-item")).toHaveCount(2);
  await page.keyboard.press("Meta+f");
  await expect(query).toBeFocused();
  await query.fill("deck");
  await expect(page.locator(".history-item")).toHaveCount(1);
  await query.fill("absent");
  await expect(page.locator("#history-empty")).toHaveText("No matching dictations.");
  await expect(page.locator("#last-text")).toContainText("deck");
  await query.fill("STANDUP");
  await expect(page.locator(".history-item")).toHaveCount(1);
  await page.getByLabel("Dictation options").click();
  await page.locator("#clear-history-btn").click();
  await expect(page.locator("#clear-history-btn")).toContainText("2 saved dictations");
  expect(await calls(page, "clear_history")).toHaveLength(0);
  await page.locator("#clear-history-btn").click();
  await expect(page.locator("#last-empty")).toBeVisible();
  await expect(query).toBeHidden();
});

test("discarding a take keeps the previous transcript", async ({ page }) => {
  await open(page, "&models=ready&data=demo");
  await expect(page.locator("#last-text")).toContainText("deck");
  await page.locator("#toggle-btn").click();
  await expect(page.locator("#home-stage")).toBeVisible();
  await page.locator("#cancel-recording").click();
  await expect(page.locator("#home-hint")).toBeVisible();
  await expect(page.locator("#last-text")).toContainText("deck");
  expect(await calls(page, "cancel_dictation")).toHaveLength(1);
});

test("snippet starters do not save or replace a draft", async ({ page }) => {
  await open(page, "&models=ready");
  await go(page, "snippets");
  await page.locator("#snippet-open").click();
  await page.getByRole("button", { name: "Follow-up" }).click();
  await expect(page.locator("#snippet-expansion")).toHaveValue(/checking in/);
  await expect(page.locator("#snippet-starters")).toBeHidden();
  expect(await calls(page, "save_snippets")).toHaveLength(0);
  await page.locator("#snippet-cancel").click();
  await expect(page.locator("#snippet-starters")).toBeVisible();
});

test("transform editors expose editable fields and custom shortcut keys", async ({ page }) => {
  await open(page, "&models=ready&data=demo");
  await go(page, "transforms");
  const card = page.locator(".transform-card").first();
  await expect(card.locator(".shortcut")).toHaveAttribute("aria-label", "Option + 1");
  await card.focus();
  await page.keyboard.press("Enter");
  await expect(card.getByLabel("Name")).toBeFocused();
  await expect(card).not.toHaveAttribute("role", "button");
  await card.getByRole("button", { name: "Cancel" }).click();
  await page.locator(".transform-create").click();
  await expect(page.locator(".transform-create input").first()).toBeFocused();
});

test("Cadence selects a previous entry, copies its exact original, and stars by metadata only", async ({ page }) => {
  await open(page, "&models=ready&data=demo");
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", { value: {
      writeText: async (value: string) => { document.body.dataset.copied = value; },
    }});
  });
  const entries = page.locator(".history-entry:visible");
  await entries.first().focus();
  await page.keyboard.press("ArrowDown");
  await expect(entries.last()).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("#last-text")).toHaveText("Can we move the standup to 10?");
  await page.locator("#show-original").click();
  await page.locator("#copy-text").click();
  await expect(page.locator("body")).toHaveAttribute("data-copied", "um so can we move the standup to ten");
  await page.locator("#star-result").click();
  await page.locator("#saved-only").click();
  await expect(entries).toHaveCount(1);
  await expect(entries).toContainText("standup");
  const stars = await page.evaluate(() => localStorage.getItem("purl.historyStars"));
  expect(stars).toMatch(/^\["[0-9-]+"\]$/);
  await page.getByLabel("Dictation options").click();
  await page.locator("#clear-history-btn").click();
  await page.locator("#clear-history-btn").click();
  await expect(page.locator("#last-empty")).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("purl.historyStars"))).toBeNull();
});

test("Cadence keeps a failed paste available across history selection", async ({ page }) => {
  await open(page, "&data=demo&models=ready");
  await expect(page.locator("#last-text")).toContainText("deck");
  await page.evaluate(() => {
    window.__purlMock!.emit("result", { raw: "one", cleaned: "<b>One</b>\n\nTwo." });
    window.__purlMock!.emit("pipeline-error", "Paste failed. Copy manually.");
  });
  await page.locator("#back-list").click();
  await page.locator(".history-item").last().click();
  await page.locator("#recover").click();
  expect(await page.locator("#last-text").textContent()).toBe("<b>One</b>\n\nTwo.");
  await expect(page.locator("#last-text b")).toHaveCount(0);
  await expect(page.locator("#star-result")).toBeHidden();
});

test("a failed first paste can be discarded even with no saved history", async ({ page }) => {
  await open(page, "&models=ready");
  const reads = (await calls(page, "get_last_result")).length;
  await page.evaluate(() => {
    window.__purlMock!.emit("result", { raw: "first", cleaned: "First." });
    window.__purlMock!.emit("pipeline-error", "Paste failed.");
  });
  await expect(page.locator("#last-text")).toHaveText("First.");
  expect(await calls(page, "get_last_result")).toHaveLength(reads + 1);
  await page.getByLabel("Dictation options").click();
  const clear = page.locator("#clear-history-btn");
  await clear.click();
  await expect(clear).toHaveText("Discard the unsaved dictation?");
  await clear.click();
  await expect(page.locator("#last-empty")).toBeVisible();
  await expect(page.locator("#last-text")).not.toContainText("First.");
  await expect(page.locator("#recover")).toBeHidden();
  expect(await calls(page, "clear_history")).toHaveLength(1);
});

test("narrow Dictation keeps recording controls accessible after a transcript", async ({ page }) => {
  await page.setViewportSize({ width: 540, height: 640 });
  await open(page, "&models=ready");
  await page.evaluate(() => window.__purlMock!.dictate("A short test."));
  await expect(page.locator("#last-text")).toHaveText("A short test.");
  await page.locator("#back-list").click();
  await page.locator("#close-history").click();
  await expect(page.locator("#toggle-btn")).toBeVisible();
  await go(page, "home");
  await page.locator("#toggle-btn").click();
  await go(page, "home");
  await expect(page.locator("#toggle-btn")).toBeVisible();
  await expect(page.locator("#toggle-btn")).toHaveText("Finish");
  await page.locator("#browse").click();
  await page.locator("#history-list .history-entry").first().click();
  await page.locator("#cancel-recording").click();
  await expect(page.locator("#home-state")).toHaveAttribute("data-state", "idle");
});

test("Cadence narrow history closes safely and preserves keyboard access", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 560 });
  await open(page, "&data=demo&models=ready");
  const browse = page.locator("#browse");
  await browse.click();
  await expect(page.locator("#content")).toHaveAttribute("inert", "");
  await expect(page.locator("#close-history")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(browse).toBeFocused();
  await expect(page.locator("#last-day")).toBeVisible();
  await browse.click();
  await page.mouse.click(265, 520);
  await expect(browse).toHaveAttribute("aria-expanded", "false");
  expect(await calls(page, "toggle_recording")).toHaveLength(0);
  await page.keyboard.press("Meta+f");
  await expect(page.locator("#history-query")).toBeFocused();
  await page.locator(".history-item").last().click();
  await expect(page.locator("#last-text")).toContainText("standup");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

test("microphone denial keeps history and a direct recovery action available", async ({ page }) => {
  await open(page, "&mic=denied&data=demo&models=ready");
  await expect(page.getByRole("button", {name: "Open microphone settings"})).toBeVisible();
  await expect(page.locator("#last-text")).toContainText("deck");
  await expect(page.locator("#copy-text")).toBeEnabled();
});

test("Cadence quick actions preserve the list, star by metadata and copy cleaned text", async ({page}) => {
  await open(page, "&models=ready&data=demo");
  await page.evaluate(() => Object.defineProperty(navigator, "clipboard", {value: {
    writeText: async (s: string) => { document.body.dataset.copied = s; },
  }}) && undefined);
  await page.locator(".history-item .quick-copy").last().click();
  await expect(page.locator("body")).toHaveAttribute("data-copied", "Can we move the standup to 10?");
  await page.locator(".history-item .favorite").last().click();
  await page.locator("#saved-only").click();
  await expect(page.locator(".history-item")).toHaveCount(1);
  await expect(page.locator(".history-item")).toContainText("standup");
  await page.locator(".favorite").click();
  await expect(page.locator("#history-empty")).toBeVisible();
  await go(page, "home");
  await expect(page.locator(".history-item")).toHaveCount(2);
});

test("Insights uses local stats and plan preview is reversible", async ({page}) => {
  await open(page, "&data=demo&models=ready");
  await go(page, "insights");
  await expect(page.locator("#week > div")).toHaveCount(7);
  await expect(page.locator("#totals")).toContainText("19");
  await go(page, "subscription");
  await page.locator("#monthly").click();
  await expect(page.locator("#price")).toHaveText("$4 a month");
  await page.locator("#yearly").click();
  await expect(page.locator("#price")).toHaveText("$36 a year");
  await page.locator("#back-home").click();
  await expect(page.locator("#toggle-btn")).toBeVisible();
});

test("paste help follows the running app's access and selected delivery mode", async ({page}) => {
  await open(page, "&ax=denied&models=ready");
  await go(page, "settings");
  await expect(page.locator("#paste-access")).toBeVisible();
  await page.locator("#inject-mode").selectOption("clipboard_only");
  await expect(page.locator("#paste-access")).toBeHidden();
  await page.locator("#inject-mode").selectOption("paste");
  await expect(page.locator("#paste-access")).toBeVisible();
  await page.evaluate(() => {
    window.__purlMock!.setTrust({ax: "granted"});
    window.dispatchEvent(new Event("focus"));
  });
  await expect(page.locator("#paste-access")).toBeHidden();
  await expect(page.locator("#paste-state")).toContainText("focused text field");
});

test("dictation and search display markup as literal text", async ({ page }) => {
  await open(page, "&models=ready");
  const sample = "<strong>sample text</strong>";
  await page.evaluate(text => window.__purlMock!.dictate(text), sample);
  await expect(page.locator("#last-text")).toHaveText(sample);
  await expect(page.locator("#last-text strong, #history-list strong")).toHaveCount(0);
  await page.locator("#back-list").click();
  await page.locator("#search-history").click();
  await page.locator("#history-query").fill("<strong>");
  await expect(page.locator(".history-entry:visible")).toContainText(sample);
});
