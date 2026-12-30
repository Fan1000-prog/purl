// The stats row on Home: today's words next to the all-time picture.

import { invoke } from "@tauri-apps/api/core";
import type { Stats } from "../types";

function isoDay(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

function stat(value: string, label: string): HTMLElement {
  const box = document.createElement("div");
  box.className = "stat";
  const num = document.createElement("span");
  num.className = "stat-num";
  num.textContent = value;
  const name = document.createElement("span");
  name.className = "stat-label";
  name.textContent = label;
  box.append(num, name);
  return box;
}

export async function renderStats(el: HTMLElement, summary: HTMLElement | null, chart?: HTMLElement): Promise<void> {
  chart?.replaceChildren();
  try {
    const s = await invoke<Stats>("get_stats");
    const today = s.per_day[isoDay(new Date())] ?? 0;
    if (summary) summary.textContent = today ? `${today.toLocaleString()} ${today === 1 ? "word" : "words"} today` : "";
    if (chart) {
      const now = new Date();
      const days = Array.from({length: 7}, (_, i) => {
        const date = new Date(now);
        date.setDate(now.getDate() - 6 + i);
        return { date, words: s.per_day[isoDay(date)] ?? 0 };
      });
      const max = Math.max(1, ...days.map(d => d.words));
      days.forEach(({date, words}, i) => {
        const col = document.createElement("div");
        const bar = document.createElement("div");
        bar.style.height = Math.round(150 * words / max) + "px";
        col.append(words.toLocaleString(), bar, i === 6 ? "Today" : date.toLocaleDateString(undefined, {weekday:"short"}));
        col.title = date.toLocaleDateString();
        chart.append(col);
      });
    }
    const minutes = s.total_record_ms / 60000;
    el.replaceChildren(
      stat(today.toLocaleString(), "words today"),
      stat(s.total_words.toLocaleString(), "words all time"),
      stat(minutes > 0 ? String(Math.round(s.total_words / minutes)) : "—", "words per minute"),
      stat(s.total_sessions.toLocaleString(), "dictations"),
    );
  } catch (err) {
    if (summary) summary.textContent = "";
    const msg = document.createElement("p");
    msg.className = "error-state";
    msg.setAttribute("role", "alert");
    msg.textContent = `Couldn't load your stats (${String(err)}).`;
    el.replaceChildren(msg);
  }
}
