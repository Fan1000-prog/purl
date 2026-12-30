// Keep the last delivery independent of the history selection.
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { openUrl } from "@tauri-apps/plugin-opener";
import type { EngineState, HistoryEntry } from "../types";
import { getSettings, onViewShow, switchView, type TranscriptPayload } from "../main";
import { mountModelDownload, type ModelDownload } from "../components/model-download";
import { confirmButton } from "../components/confirm-button";
import { SPEECH_MODEL, watchSpeechEngine } from "../engine";
import { getStatus } from "../status";
import { privacySettingsUrl } from "../platform";
import { renderStats } from "./insights";
import { showPracticeResult } from "./onboarding";
import type { Trust } from "../types";
import { renderShortcut, shortcutLabel } from "../components/shortcut";
import { voiceExample } from "../components/voice-example";
import { voiceMeter } from "../level";
import { formatElapsed } from "../brand/components";

const STATUS_POLL_MS = 5000;
const DONE_MS = 2400;


const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

let dictation: "idle" | "recording" | "processing" | "done" = "idle";
let stt: EngineState = { state: "ready" };
let pasteTrust: Trust = "granted";
let doneTimer: ReturnType<typeof setTimeout> | undefined;
let last: TranscriptPayload | null = null;
let showRaw = false;
let bannerDownload: ModelDownload | null = null;
let bannerKey = "";
let micDenied = false;

type HeroState = "idle" | "listening" | "thinking" | "done" | "blocked";

function renderHero() {
  const ready = stt.state === "ready" || stt.state === "idle";
  const [title, state]: [string, HeroState] =
    dictation === "recording" ? ["Listening…", "listening"]
    : dictation === "processing" ? ["Transcribing…", "thinking"]
    : dictation === "done" ? ["Text ready", "done"]
    : stt.state === "loading" ? ["Warming up…", "thinking"]
    : stt.state === "missing" ? ["One more step.", "blocked"]
    : stt.state === "failed" ? ["Speech isn't working.", "blocked"]
    : ["Ready to dictate", "idle"];
  if ($("home-title").textContent !== title) $("home-title").textContent = title;
  $("home-output").textContent = pasteTrust === "denied" || getSettings()?.inject_mode === "clipboard_only"
    ? "Let go to copy." : "Let go to paste.";
  const active = dictation === "recording" || dictation === "processing";
  syncClock(dictation === "recording");
  if (dictation === "processing") $("home-stage-text").textContent = title;
  $("home-hint").hidden = active || !ready;
  $("home-stage").hidden = !active && ready;
  if (!ready && !active) $("home-stage-text").textContent = title;
  $("home-output").classList.toggle("visually-hidden", $("home-output").textContent !== "Let go to copy.");
  $("home-state").dataset.state = state;

  const btn = $<HTMLButtonElement>("toggle-btn");
  $("toggle-label").textContent = dictation === "recording" ? "Finish"
    : dictation === "processing" ? "Processing…" : "Record";
  $("cancel-recording").hidden = dictation !== "recording";
  btn.disabled = dictation === "processing" || !(ready || stt.state === "loading");
  btn.classList.toggle("is-recording", dictation === "recording");
}

// ---------- banner: what blocks dictation or paste ----------

function renderBanner() {
  const banner = $("home-banner");
  const key = micDenied ? "mic" : stt.state === "missing" ? "missing" : stt.state === "failed" ? "failed" : pasteTrust === "denied" && getSettings()?.inject_mode !== "clipboard_only" ? "trust" : "";
  if (key === bannerKey) return;
  bannerKey = key;
  bannerDownload?.destroy();
  bannerDownload = null;
  banner.classList.toggle("hidden", key === "");
  banner.dataset.kind = key;
  banner.replaceChildren();
  if (!key) return;

  const text = document.createElement("p");
  banner.append(text);
  if (key === "mic") {
    text.textContent = "Allow microphone access in system settings to record. You can still read and copy saved text.";
    const url = privacySettingsUrl("mic");
    if (url) banner.append(actionButton("Open microphone settings", () => void openUrl(url)));
  } else if (key === "missing") {
    text.textContent = "Download the speech model to start dictating. It runs on this computer, so it's needed once.";
    const slot = document.createElement("div");
    banner.append(slot);
    bannerDownload = mountModelDownload(slot, { id: SPEECH_MODEL, title: "Parakeet v3", detail: "runs on your computer" });
  } else if (key === "failed") {
    text.textContent = stt.state === "failed" ? stt.reason : "";
    banner.append(actionButton("Open Settings", () => switchView("settings")));
  } else {
    text.textContent = "Turn on Purl in System Settings → Privacy & Security → Accessibility to paste at the cursor. If Purl is already on after an update, remove it and add the copy in Applications again.";
    const url = privacySettingsUrl("accessibility");
    if (url) banner.append(actionButton("Open Accessibility settings", () => void openUrl(url)));
  }
}

function actionButton(label: string, onClick: () => void): HTMLButtonElement {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "btn";
  b.textContent = label;
  b.addEventListener("click", onClick);
  return b;
}

async function refreshStatus() {
  try {
    const [s, mic] = await Promise.all([getStatus(), invoke<Trust>("mic_status").catch(() => null)]);
    pasteTrust = s.pasteTrust;
    const blocked = pasteTrust === "denied" && getSettings()?.inject_mode !== "clipboard_only";
    $("paste-access").hidden = !blocked;
    $("paste-state").textContent = blocked ? "Accessibility access required" :
      getSettings()?.inject_mode === "paste" ? "Pastes into the focused text field." : "";
    micDenied = mic === "denied";
    const keys = $("hotkey-label");
    if (keys.dataset.shortcut !== s.hotkey) {
      renderShortcut(keys, s.hotkey);
      keys.dataset.shortcut = s.hotkey;
    }
    if (dictation !== "done") dictation = s.state === "recording" || s.state === "processing" ? s.state : "idle";
    renderHero();
    renderBanner();
  } catch {
    // Status is advisory here; the next poll tries again.
  }
}

let timer: number | undefined;
function syncClock(running: boolean) {
  if (running && timer === undefined) {
    const start = performance.now();
    const update = () => {
      $("home-stage-text").textContent = formatElapsed((performance.now() - start) / 1000);
    };
    update();
    timer = window.setInterval(update, 250);
  } else if (!running && timer !== undefined) {
    clearInterval(timer);
    timer = undefined;
  }
}

// A selection is a reference into the bounded history, never another persisted transcript.
let entries: HistoryEntry[] = [];
let selected: HistoryEntry | null = null;
let revision = 0;
let resultRequest = 0;
let starredOnly = false;
const starKey = "purl.historyStars";
const keyOf = (e: HistoryEntry) => [e.ts, e.record_ms, e.transcribe_ms, e.cleanup_ms].join("-");
const stars = new Set<string>();
function storeStars() {
  try {
    if (stars.size) localStorage.setItem(starKey, JSON.stringify([...stars]));
    else localStorage.removeItem(starKey);
  } catch {
    $("note").textContent = "Stars are available only until you quit Purl.";
  }
}
function day(ts: number) {
  const d = new Date(ts * 1000);
  const now = new Date();
  if (now.toDateString() === d.toDateString()) return "Today";
  now.setDate(now.getDate() - 1);
  return now.toDateString() === d.toDateString() ? "Yesterday" : d.toLocaleDateString();
}
const time = (ts: number) => new Date(ts * 1000).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
function textToCopy() {
  const item = selected ?? last;
  return item ? (showRaw ? item.raw : item.cleaned) : "";
}

function sameAsLatest() {
  const recent = entries[entries.length - 1];
  return !!(recent && last && recent.raw === last.raw && recent.cleaned === last.cleaned);
}

function renderLast() {
  const has = !!(selected || last);
  if (!has) readEntry(false);
  $("last-empty").hidden = has;
  $("last-text").hidden = $("copy-text").hidden = $("show-original").hidden = !has;
  const text = textToCopy();
  if ($("last-text").textContent !== (text || "—")) {
    const parts = text.split(/(\n\n)/);
    $("last-text").replaceChildren(...parts.map(part => {
      if (part !== "\n\n") return document.createTextNode(part);
      const space = document.createElement("span");
      space.className = "paragraph-break";
      space.textContent = part;
      return space;
    }));
    if (!text) $("last-text").textContent = "—";
  }
  $("last-text").classList.toggle("long", text.length > 210);
  $("last-day").textContent = selected ? day(selected.ts) : has ? "Latest" : "Dictation";
  $("last-when").textContent = selected ? time(selected.ts) : "";
  $("show-original").setAttribute("aria-pressed", String(showRaw));
  $("show-original").querySelector("span")!.textContent = showRaw ? "Show cleaned text" : "Show original";
  $("star-result").hidden = !selected;
  const starred = !!selected && stars.has(keyOf(selected));
  $("star-result").setAttribute("aria-pressed", String(starred));
  $("star-result").title = starred ? "Remove star" : "Star dictation";
  const count = text.match(/\S+/g)?.length ?? 0;
  $("result-info").textContent = has ? count + (count === 1 ? " word" : " words")
    + ((selected ?? last)?.used_llm && !showRaw ? " · Smart cleanup" : "") : "";
  $("recover").hidden = !last || sameAsLatest() || (!selected && !$("reader").hidden);
  $("last-meta").textContent = (!selected || (selected === entries[entries.length - 1] && sameAsLatest())) ? last?.note ?? "" : "";
}

const library = () => document.querySelector<HTMLElement>(".library")!;
const options = () => $<HTMLDetailsElement>("options");
const compact = matchMedia("(max-width: 760px)");
function readEntry(open: boolean) {
  $("reader").hidden = !open;
  $("recover").hidden = !last || sameAsLatest() || (!selected && open);
  $("view-home").classList.toggle("reading", open);
}

function browse(open: boolean) {
  $("scrim").hidden = !(open && compact.matches);
  $("content").inert = open && compact.matches;
  library().classList.toggle("browsing", open && compact.matches);
  $("browse").setAttribute("aria-expanded", String(open && compact.matches));
}
function search(open: boolean) {
  $("history-filter").hidden = !open;
  $("search-history").setAttribute("aria-expanded", String(open));
  const field = $<HTMLInputElement>("history-query");
  if (open) {
    if (!compact.matches) readEntry(false);
    browse(true);
    field.focus();
    field.select();
  } else {
    field.value = "";
    renderHistory();
  }
}

function toggleStar(entry: HistoryEntry) {
  const key = keyOf(entry);
  if (!stars.delete(key)) stars.add(key);
  storeStars();
  renderHistory();
  renderLast();
}

function renderHistory() {
  const query = $<HTMLInputElement>("history-query").value.toLocaleLowerCase().trim();
  const matches = entries.filter(e => (!starredOnly || stars.has(keyOf(e))) &&
    (!query || e.cleaned.toLocaleLowerCase().includes(query) || e.raw.toLocaleLowerCase().includes(query)));
  const list = $("history-list");
  list.replaceChildren();

  matches.reverse();
  const current = selected && matches.includes(selected) ? selected : matches[0];
  for (const e of matches) {
    const li = document.createElement("li");
    li.className = "history-item";
    const item = actionButton("", () => {
      if ($("content").dataset.view !== "home") switchView("home");
      readEntry(true);
      selected = e;
      showRaw = false;
      browse(false);
      renderLast();
      list.querySelectorAll<HTMLButtonElement>(".history-entry").forEach(b => {
        b.setAttribute("aria-current", String(b === item));
        b.tabIndex = b === item ? 0 : -1;
      });
      const pane = document.querySelector<HTMLElement>(".folio-scroll")!;
      pane.scrollTop = 0;
      $("back-list").focus({preventScroll: true});
    });
    item.className = "history-entry";
    item.tabIndex = e === current ? 0 : -1;
    item.setAttribute("aria-current", String(e === selected));
    const when = document.createElement("time");
    when.textContent = (day(e.ts) !== "Today" ? day(e.ts) + " · " : "") + time(e.ts);
    when.dateTime = new Date(e.ts * 1000).toISOString();
    const excerpt = document.createElement("span");
    excerpt.className = "excerpt";
    const preview = e.cleaned.trim().replace(/\s+/g, " ");
    // End at a sentence boundary when it fits the two-line preview.
    excerpt.textContent = preview.match(/^.{38,65}?[.!?](?=\s)/u)?.[0] || preview || "—";
    item.append(when, excerpt);
    const favorite = actionButton("", () => {
      toggleStar(e);
      const row = Array.from(list.children)[matches.indexOf(e)];
      (row?.querySelector<HTMLButtonElement>(".favorite") ?? $("search-history")).focus();
    });
    favorite.className = "tool favorite";
    favorite.setAttribute("aria-label", "Star dictation at " + when.textContent);
    favorite.setAttribute("aria-pressed", String(stars.has(keyOf(e))));
    favorite.append($("star-result").querySelector("svg")!.cloneNode(true));
    const copy = actionButton("", async () => {
      try {
        await navigator.clipboard.writeText(e.cleaned);
        copy.classList.add("copied");
        copy.setAttribute("aria-label", "Copied");
        setTimeout(() => {
          copy.classList.remove("copied");
          copy.setAttribute("aria-label", "Copy dictation at " + when.textContent);
        }, 1400);
      } catch {
        item.click();
        $("note").textContent = "Couldn’t copy. Select the text and copy it manually.";
      }
    });
    copy.className = "tool quick-copy";
    copy.setAttribute("aria-label", "Copy dictation at " + when.textContent);
    li.append(item, favorite, copy);
    list.append(li);
  }

  $("history-empty").textContent = query ? "No matching dictations." : starredOnly ? "No starred dictations."
    : "Your dictations will appear here, saved only on this computer.";
  $("history-empty").hidden = matches.length > 0 || !$("history-error").classList.contains("hidden");
}

async function refreshHistory() {
  const request = ++revision;
  try {
    const next = await invoke<HistoryEntry[]>("get_history");
    if (request !== revision) return;
    entries = next;
    const latest = entries[entries.length - 1];
    if (!last && latest) last = { ...latest, note: null };
    // A failed paste can leave an unsaved result. Never cover it with an older entry.
    const existing = selected;
    selected = existing ? entries.find(e => keyOf(e) === keyOf(existing)) ?? null : null;
    if (!selected && latest && sameAsLatest()) selected = latest;
    const previous = stars.size;
    for (const k of stars) if (!entries.some(e => keyOf(e) === k)) stars.delete(k);
    if (stars.size !== previous) storeStars();
    $("history-error").classList.add("hidden");
    $("clear-history-btn").hidden = !entries.length && !last;
    renderHistory();
    renderLast();
  } catch {
    if (request !== revision) return;
    $("clear-history-btn").hidden = true;
    $("history-list").replaceChildren();
    $("history-empty").hidden = true;
    if (last) readEntry(true);
    $("history-error").textContent = "Couldn't load your history. Reopen Purl to try again.";
    $("history-error").classList.remove("hidden");
  }
}

function refreshAll() {
  renderHero();
  renderLast();
  if ($("content").dataset.view === "insights") void renderStats($("totals"), null, $("week"));
  void refreshHistory();
  void renderStats($("home-stats"), $("today-total"));
}

export function initHome() {
  $("last-empty").append(voiceExample());
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(starKey) ?? "[]");
    if (Array.isArray(saved)) for (const key of saved) if (typeof key === "string") stars.add(key);
  } catch { /* Local storage may be unavailable. */ }

  const pane = document.querySelector<HTMLElement>(".folio-scroll")!;
  $("back-list").onclick = () => {
    readEntry(false);
    pane.scrollTop = 0;
    if (compact.matches) {
      browse(true);
      $("search-history").focus();
      return;
    }
    ($("history-list").querySelector<HTMLButtonElement>('.history-entry[aria-current=true]') ?? $("search-history")).focus();
  };
  // Narrow windows keep the keyboard-accessible history drawer.
  const region = $("history-region");
  const searchButton = $("search-history");
  const layout = () => {
    if (compact.matches) {
      library().querySelector(".library-head")!.append(searchButton);
      library().append(region);
      readEntry(!!(last || selected));
    } else {
      $("stamp").before(searchButton);
      $("home-offer").before(region);
    }
  };
  layout();
  compact.addEventListener("change", layout);
  const archive = document.querySelector<HTMLElement>(".archive")!;
  const updateEdge = () => archive.classList.toggle("has-more", archive.scrollHeight > archive.clientHeight + archive.scrollTop + 2);
  archive.addEventListener("scroll", updateEdge);
  const measure = new ResizeObserver(updateEdge);
  measure.observe(archive);
  measure.observe($("history-list"));
  $("history-query").addEventListener("input", renderHistory);
  $("search-history").onclick = () => search($("history-filter").hidden);

  $("star-result").onclick = () => {
    if (!selected) return;
    toggleStar(selected);
  };
  $("recover").onclick = () => {
    if ($("content").dataset.view !== "home") switchView("home");
    readEntry(true);
    selected = null;
    showRaw = false;
    browse(false);
    renderLast();
    renderHistory();
    pane.scrollTop = 0;
    pane.focus();
  };
  $("history-list").onkeydown = event => {
    if (!(event.target instanceof HTMLButtonElement)) return;
    if (!event.target.matches(".history-entry")) return;
    const buttons = Array.from($("history-list").querySelectorAll<HTMLButtonElement>(".history-entry"));
    const index = buttons.indexOf(event.target);
    const target = event.key === "ArrowDown" ? index + 1 : event.key === "ArrowUp" ? index - 1
      : event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1 : null;
    if (target === null) return;
    event.preventDefault();
    if (!buttons[target]) return;
    event.target.tabIndex = -1;
    buttons[target].tabIndex = 0;
    buttons[target].focus();
  };
  $("close-history").onclick = $("scrim").onclick = () => {
    browse(false);
    $("browse").focus();
  };
  $("browse").onclick = () => {
    browse(true);
    $("search-history").focus();
  };
  library().querySelectorAll(".nav-btn").forEach(b => b.addEventListener("click", () => { if (b.id !== "saved-only") browse(false); }));
  compact.addEventListener("change", () => browse(false));
  options().addEventListener("focusout", e => {
    if (e.relatedTarget instanceof Node && !options().contains(e.relatedTarget)) options().open = false;
  });
  document.addEventListener("pointerdown", e => {
    if (!options().contains(e.target as Node)) options().open = false;
    if (!library().contains(e.target as Node) && e.target !== $("scrim")) browse(false);
  });
  document.addEventListener("keydown", e => {
    if (e.defaultPrevented || library().closest("[inert]")) return;
    if (e.key === "Escape") {
      if (options().open) {
        options().open = false;
        options().querySelector("summary")!.focus();
      } else if (!$("history-filter").hidden) {
        search(false);
        $("search-history").focus();
      } else if (library().classList.contains("browsing")) {
        browse(false);
        $("browse").focus();
      }
    }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "f" && $("content").dataset.view === "home") {
      e.preventDefault();
      search(true);
    }
  });
  $("show-original").onclick = () => {
    showRaw = !showRaw;
    renderLast();
    pane.scrollTop = 0;
    if ($("show-original").getBoundingClientRect().bottom > pane.getBoundingClientRect().bottom) pane.focus();
  };
  $("copy-text").onclick = async () => {
    try {
      await navigator.clipboard.writeText(textToCopy());
      $("copy-text").textContent = "Copied";
      setTimeout(() => { $("copy-text").textContent = "Copy"; }, 1200);
    } catch {
      $("note").textContent = "Couldn’t copy. Select the text and copy it manually.";
      pane.scrollTop = 0;
    }
  };
  const bars = Array.from({ length: 21 }, () => document.createElement("i"));
  $("home-level").append(...bars);
  const meter = voiceMeter(bars);
  meter.reset();
  void listen<number>("audio-level", e => {
    if (dictation === "recording") meter.push(e.payload);
  });
  const run = (cmd: "cancel_dictation" | "toggle_recording") => {
    void invoke(cmd).catch(() => {
      $("note").textContent = "Couldn’t change the recording. Check the microphone and try again.";
      pane.scrollTop = 0;
      void refreshStatus();
    });
  };
  $("cancel-recording").onclick = () => run("cancel_dictation");
  $("toggle-btn").onclick = () => run("toggle_recording");

  const confirmClear = () => {
    if (!entries.length) return "Discard the unsaved dictation?";
    const unsaved = last && !sameAsLatest() ? " and the unsaved dictation" : "";
    return `Delete ${entries.length} saved dictation${entries.length === 1 ? "" : "s"}${unsaved} from this computer?`;
  };
  confirmButton($("clear-history-btn"), confirmClear, () => {
    invoke("clear_history")
      .then(() => {
        $<HTMLInputElement>("history-query").value = "";
        ++resultRequest;
        entries = [];
        last = selected = null;
        if (starredOnly) switchView("home");
        options().open = false;
        options().querySelector("summary")!.focus();
        search(false);
        showRaw = false;
        refreshAll();
      })
      .catch((err) => ($("note").textContent = String(err)));
  });

  void listen<string>("state", (e) => {
    const state = e.payload;
    if (state === "done" || state === "copied") {
      clearTimeout(doneTimer);
      dictation = "done";
      $("note").replaceChildren();
      if (state === "copied") {
        $("note").append("Copied to clipboard. Paste with ", shortcutLabel("CmdOrCtrl+V"), ".");
      }
      // The backend sends result before delivery, then commits history
      // and totals before reporting done/copied.
      refreshAll();
      doneTimer = setTimeout(() => {
        dictation = "idle";
        renderHero();
      }, DONE_MS);
      return;
    }
    if (state !== "recording" && state !== "processing" && state !== "idle") return;
    if (state === "idle" && dictation === "done") return;
    if (state === "idle" && document.activeElement === $("cancel-recording")) $("toggle-btn").focus();
    if (state === "recording") {
      if (starredOnly && $("content").dataset.view === "home") switchView("home");
      readEntry(false);
      options().open = false;
      $("note").textContent = "";
      meter.reset();
    }
    clearTimeout(doneTimer);
    dictation = state;
    renderHero();
  });
  // A transcript can be ready before the paste attempt finishes.
  void listen("result", async () => {
    const request = ++resultRequest;
    ++revision;
    const result = await invoke<TranscriptPayload | null>("get_last_result").catch(() => null);
    if (request !== resultRequest || !result) return;
    last = result;
    selected = sameAsLatest() ? entries[entries.length - 1] : null;
    pane.scrollTop = 0;
    renderHistory();
    $("clear-history-btn").hidden = false;
    if (document.getElementById("onboarding")!.classList.contains("hidden")) readEntry(true);
    else showPracticeResult(result.cleaned);
    showRaw = false;
    renderLast();
  });
  void listen<string>("pipeline-error", (e) => {
    clearTimeout(doneTimer);
    dictation = "idle";
    renderHero();
    $("note").textContent = e.payload;
    pane.scrollTop = 0;
  });

  watchSpeechEngine((next) => {
    stt = next;
    renderHero();
    renderBanner();
  });

  const showList = (starred: boolean) => {
    starredOnly = starred;
    $("workspace-title").textContent = starred ? "Starred" : "Dictation";
    $("list-title").textContent = starred ? "Starred dictations" : "Recent dictations";
    $("view-home").classList.toggle("starred", starred);
    readEntry(false);
    search(false);
    refreshAll();
    pane.scrollTop = 0;
    void refreshStatus();
    if (compact.matches && starred) {
      browse(true);
      $("search-history").focus();
    }
  };
  onViewShow("home", () => showList(false));
  onViewShow("starred", () => showList(true));
  const initial = revision;
  void invoke<TranscriptPayload | null>("get_last_result").catch(() => null).then((payload) => {
    if (initial !== revision) return;
    last = payload;
    if (compact.matches && last) readEntry(true);
    refreshAll();
  });
  void refreshStatus();
  $("paste-access").onclick = () => {
    const url = privacySettingsUrl("accessibility");
    if (url) void openUrl(url);
  };
  window.addEventListener("focus", () => void refreshStatus());
  document.addEventListener("delivery-mode-changed", () => void refreshStatus());
  setInterval(() => void refreshStatus(), STATUS_POLL_MS);
}
