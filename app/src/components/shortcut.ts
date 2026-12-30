import { displayHotkey, platform } from "../platform";

// All modifiers share a 16-unit grid and stroke. The accelerator text remains
// available when copying the combination or using assistive technology.
const modifiers: Record<string, [string, string]> = {
  "⌘": ["Command", "M5.5 5.5H3.4a2.1 2.1 0 1 1 2.1-2.1v9.2a2.1 2.1 0 1 1-2.1-2.1h9.2a2.1 2.1 0 1 1-2.1 2.1V3.4a2.1 2.1 0 1 1 2.1 2.1H5.5Z"],
  "⇧": ["Shift", "M8 1.4 1.4 8h3.4v6.1h6.4V8h3.4Z"],
  "⌥": ["Option", "M1.5 3h3.3l6.1 10h3.6M10.5 3h4"],
  "⌃": ["Control", "m2 10.5 6-6 6 6"],
};

export function styleKey(key: HTMLElement) {
  const part = key.textContent ?? "";
  const modifier = modifiers[part];
  if (!modifier) return;
  const [name, path] = modifier;
  key.setAttribute("aria-label", name);
  key.classList.add("modifier");
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 16 16");
  svg.setAttribute("aria-hidden", "true");
  const line = document.createElementNS(svg.namespaceURI, "path");
  line.setAttribute("d", path);
  svg.append(line);
  key.append(svg);
}

export function renderShortcut(host: HTMLElement, shortcut: string | null, fallback = "Not set") {
  const parts = shortcut?.split("+").map(displayHotkey) ?? [];
  host.dataset.platform = platform();
  host.classList.toggle("shortcut", !!shortcut);
  host.replaceChildren();
  if (!shortcut) {
    host.removeAttribute("role");
    host.removeAttribute("aria-label");
    host.textContent = fallback;
    return;
  }
  host.setAttribute("role", "img");
  host.setAttribute("aria-label", parts.map((p) => modifiers[p]?.[0] ?? p).join(" + "));
  parts.forEach((part, i) => {
    if (i && platform() === "windows") host.append("+");
    const key = document.createElement("kbd");
    key.textContent = part;
    styleKey(key);
    host.append(key);
  });
}

export function shortcutLabel(shortcut: string) {
  const host = document.createElement("span");
  renderShortcut(host, shortcut);
  return host;
}
