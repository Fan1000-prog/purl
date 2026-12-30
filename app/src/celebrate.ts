const TOAST_MS = 2600;

let root: HTMLDivElement | null = null;

function getRoot(): HTMLDivElement {
  if (root) return root;
  root = document.createElement("div");
  root.id = "celebrate-root";
  root.setAttribute("role", "status");
  document.body.appendChild(root);
  return root;
}

export function celebrate(message: string) {
  const container = getRoot();
  container.replaceChildren();
  celebrateToast(container, message);
}

function celebrateToast(container: HTMLElement, message: string) {
  const toast = document.createElement("div");
  toast.className = "celebrate-toast";
  toast.textContent = message;
  container.appendChild(toast);
  requestAnimationFrame(() => toast.classList.add("in"));
  setTimeout(() => {
    toast.classList.remove("in");
    setTimeout(() => toast.remove(), 200);
  }, TOAST_MS);
}
