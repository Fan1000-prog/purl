// Illustrative text only. No microphone, model download, or clipboard access.
const examples = [
  ["New line", "Hi Sam. New line. Are you free at three?", "Hi Sam.\nAre you free at three?"],
  ["New paragraph", "The draft is ready. New paragraph. Let me know what you think.", "The draft is ready.\n\nLet me know what you think."],
];

export function voiceExample(): HTMLElement {
  const demo = document.createElement("div");
  demo.className = "voice-example";
  const label = document.createElement("span");
  label.className = "example-label";
  label.textContent = "Voice command example";
  const next = document.createElement("button");
  next.className = "example-next";
  next.type = "button";
  const spoken = document.createElement("p");
  const result = document.createElement("p");
  result.setAttribute("aria-live", "polite");
  const render = (index: number) => {
    const [command, raw, output] = examples[index];
    const [before, after] = raw.split(command);
    const mark = document.createElement("mark");
    mark.textContent = command;
    spoken.replaceChildren(before, mark, after);
    result.textContent = output;
    next.textContent = "Try “" + examples[1 - index][0].toLowerCase() + "”";
    next.onclick = () => render(1 - index);
  };
  const cell = (name: string, content: HTMLElement) => {
    const box = document.createElement("div");
    const title = document.createElement("span");
    title.textContent = name;
    box.append(title, content);
    return box;
  };
  const header = document.createElement("div");
  header.className = "example-head";
  header.append(label, next);
  const columns = document.createElement("div");
  columns.className = "example-columns";
  columns.append(cell("You say", spoken), cell("Purl writes", result));
  demo.append(header, columns);
  render(0);
  return demo;
}
