// First-run setup, four steps: welcome → permissions → speech model download
// → try it. Smart cleanup is offered afterwards on Home (smart-offer.ts), so it
// never sits in the critical path. "Set up later" is always there: a user who
// is offline or busy can finish setup from Home and Settings.

import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { openUrl } from "@tauri-apps/plugin-opener";
import { getSettings, saveOnboardingComplete } from "../main";
import { shortcutLabel } from "../components/shortcut";
import { mountModelDownload, type ModelDownload } from "../components/model-download";
import { platform, privacySettingsUrl } from "../platform";
import type { EngineState, EngineStatusView, Trust } from "../types";
import { showSmartOffer } from "./smart-offer";
import { getStatus } from "../status";
import { voiceExample } from "../components/voice-example";
import { FIELD_READING_DISCLOSURE } from "../disclosure";

const STEPS = ["welcome", "permissions", "model", "try"] as const;
type Step = (typeof STEPS)[number];
const SPEECH_MODEL = "parakeet-v3";
const PERMISSION_POLL_MS = 2000;


let root: HTMLElement;
let step: Step = "welcome";

let download: ModelDownload | null = null;
let pollTimer: ReturnType<typeof setInterval> | undefined;
let sttState: EngineState["state"] = "missing";
// True once the macOS Accessibility row, which carries the field-reading
// disclosure, has been on screen. Only then may finishing mark it disclosed.
let disclosureShown = false;

function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> & { className?: string } = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function button(label: string, kind: "primary" | "ghost", onClick: () => void): HTMLButtonElement {
  const b = h("button", { type: "button", className: kind === "primary" ? "btn btn-primary" : "btn" }, label);
  b.addEventListener("click", onClick);
  return b;
}

function hotkey() {
  return shortcutLabel(getSettings()?.hotkey ?? "CmdOrCtrl+Shift+Space");
}

// ---------- chrome ----------

function teardownStep() {
  clearInterval(pollTimer);
  pollTimer = undefined;

  download?.destroy();
  download = null;
}

function frame(title: string, body: Node[], actions: Node[]) {
  const index = STEPS.indexOf(step);
  const dots = h("ol", { className: "onb-dots" });
  dots.setAttribute("aria-label", `Step ${index + 1} of ${STEPS.length}`);
  STEPS.forEach((_, i) => dots.append(h("li", { className: i <= index ? "on" : "" })));

  const later = step === "welcome" ? [] : [h("button", { type: "button", className: "onb-later" }, "Set up later")];
  later[0]?.addEventListener("click", () => void finish());

  root.replaceChildren(
    h("div", { className: "onb-art" }, h("div", { className: "rail-lockup" }, "Purl"), h("span", {}, "Your audio stays on this device")),
    h(
      "div",
      { className: "onb-panel" },
      h("div", { className: "onb-progress" }, dots,
        h("span", {}, `${index + 1} of ${STEPS.length} · ${["Welcome", "Permissions", "Speech model", "Try it"][index]}`)),
      h("h1", { id: "onb-title", className: "onb-title" }, title),
      ...body,
      h("div", { className: "onb-actions" }, ...actions),
      ...later,
    ),
  );
  root.scrollTop = 0;
  const primary = root.querySelector<HTMLElement>(".btn-primary:not(:disabled), textarea");
  if (step !== "permissions" && primary && primary.getBoundingClientRect().bottom <= root.clientHeight) {
    primary.focus({ preventScroll: true });
  } else {
    const heading = root.querySelector<HTMLElement>("#onb-title")!;
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  }
}

function go(next: Step) {
  teardownStep();
  step = next;
  root.dataset.step = next;
  ({ welcome, permissions, model, try: tryIt })[next]();
}

const back = () => go(STEPS[STEPS.indexOf(step) - 1]);

// ---------- 1. welcome ----------

function welcome() {
  frame(
    "Speak softly.\nSend it clean.",
    [
      h(
        "p",
        { className: "onb-lede" },
        "Hold ", hotkey(), " and speak in any text field. Release to insert your words.",
      ),
      voiceExample(),
    ],
    [button("Set up Purl", "primary", () => go("permissions"))],
  );
}

// ---------- 2. permissions ----------

type PermissionState = Trust | "unknown" | "unasked";

const TRUST_LABEL: Record<PermissionState, string> = {
  granted: "Allowed",
  denied: "Not allowed",
  not_required: "Not needed",
  unasked: "Not yet asked",
  unknown: "Unknown",
};

function permissionRow(name: string, why: string, url: string) {
  const status = h("span", { className: "perm-status" });
  const description = h("div", { className: "perm-why muted" }, why);
  const action = button("Open Settings", "ghost", () => {
    if (row.dataset.trust === "unasked") {
      void invoke("request_mic_access").catch(() => {
        description.textContent = "Couldn’t request access. Try starting dictation from Home.";
      });
    } else {
      void openUrl(url);
    }
  });
  const row = h(
    "li",
    { className: "perm-row" },
    h("div", {}, h("div", { className: "perm-name" }, name), description),
    status,
    action,
  );
  const set = (t: PermissionState) => {
    if (row.dataset.trust === t) return;
    action.textContent = t === "unasked" ? "Request access" : "Open Settings";
    description.textContent = t === "unasked" ? "Ask macOS for microphone access to start dictating." : why;
    row.dataset.trust = t;
    status.textContent = TRUST_LABEL[t];
  };
  return { row, set };
}

async function micTrust(): Promise<Trust | "unknown"> {
  return invoke<Trust>("mic_status").catch(() => "unknown" as const);
}

function permissions() {
  const os = platform();
  const mic = permissionRow("Microphone", "So Purl can hear you.", privacySettingsUrl("mic")!);
  const rows = [mic.row];
  const ax = os === "macos"
    ? permissionRow(
        "Accessibility",
        `So Purl can paste at your cursor. Without it, your words go to the clipboard. ${FIELD_READING_DISCLOSURE}`,
        privacySettingsUrl("accessibility")!,
      )
    : null;
  if (ax) {
    rows.push(ax.row);
    disclosureShown = true;
  }

  const note = h("p", { className: "onb-note warn-text", hidden: true });
  frame(
    ax ? "Connect your Mac" : "Microphone access.",
    [
      h("p", { className: "onb-lede" }, os === "macos"
        ? "Purl needs microphone access to hear you and Accessibility access to paste at your cursor."
        : "Windows asks before any app can use your microphone. Turn it on, then come back here."),
      h("ul", { className: "perm-list" }, ...rows),
      note,
    ],
    [button("Back", "ghost", back), button("Continue", "primary", () => go("model"))],
  );

  const update = async () => {
    const m = await micTrust();
    // The macOS backend uses not_required until the user answers the prompt.
    mic.set(os === "macos" && m === "not_required" ? "unasked" : m);
    if (ax) ax.set((await getStatus().catch(() => null))?.pasteTrust ?? "denied");
    note.hidden = m !== "denied";
    note.textContent = "Purl can't hear you without the microphone. You can still continue and turn it on later.";
  };
  void update();
  pollTimer = setInterval(() => void update(), PERMISSION_POLL_MS);
}

// ---------- 3. speech model ----------

function model() {
  const slot = h("div");
  const next = button("Continue", "primary", () => go("try"));
  next.disabled = true;
  frame(
    "Take dictation offline",
    [
      h("p", { className: "onb-lede" }, "Purl turns speech into text on your computer, so it needs this model once. After that it works offline."),
      slot,
    ],
    [button("Back", "ghost", back), next],
  );
  download = mountModelDownload(slot, {
    id: SPEECH_MODEL,
    title: "Parakeet v3",
    detail: "runs on your computer",
    onReady: () => {
      next.disabled = false;
      next.focus();
    },
  });
}

// ---------- 4. try it ----------

function tryIt() {
  const box = h("textarea", { className: "onb-try", rows: 4, placeholder: "Your words will appear here." });
  box.setAttribute("aria-label", "Try dictating here");
  const status = h("p", { className: "onb-note muted", hidden: true });
  status.setAttribute("role", "status");
  frame(
    "Try your shortcut",
    [h("p", { className: "onb-lede" }, "Hold ", hotkey(), " and say something. Let go to see your words here."), box, status],
    [button("Back", "ghost", back), button("Finish", "primary", () => void finish())],
  );
  showWarmup();
}

function showWarmup() {
  const status = root.querySelector<HTMLElement>(".onb-note");
  if (!status || step !== "try") return;
  status.hidden = sttState !== "loading";
  status.textContent = "Warming up the speech model. Your first dictation may take a few seconds.";
}

// ---------- open / close ----------

async function finish() {
  teardownStep();
  root.classList.add("hidden");
  root.replaceChildren(); // Drop the practice text when setup closes.
  document.querySelector<HTMLElement>(".shell")!.inert = false;
  await saveOnboardingComplete(disclosureShown).catch(() => {
    // Non-fatal: setup shows again next launch.
  });
  void showSmartOffer();
}

export function openOnboarding() {
  disclosureShown = false;
  document.querySelector<HTMLElement>(".shell")!.inert = true;
  root.classList.remove("hidden");
  go("welcome");
}

export function showPracticeResult(text: string) {
  if (step !== "try" || root.classList.contains("hidden")) return;
  const box = root.querySelector<HTMLTextAreaElement>(".onb-try");
  if (box) box.value = text;
}

export function initOnboarding() {
  root = document.getElementById("onboarding")!;
  document.getElementById("replay-tour")?.addEventListener("click", openOnboarding);

  const onEngine = (v: EngineStatusView) => {
    sttState = v.stt.state;
    showWarmup();
  };
  void listen<EngineStatusView>("engine-status", (e) => onEngine(e.payload));
  // engine_status arrives with the speech engine; until then, no warm-up note.
  void invoke<EngineStatusView>("engine_status").then(onEngine, () => {});

  if (getSettings()?.onboarding_complete === false) openOnboarding();
  else void showSmartOffer();
}
