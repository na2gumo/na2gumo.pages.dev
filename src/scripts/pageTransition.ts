import { navigate } from "astro:transitions/client";

const EXIT_MS = 220;
const MAX_TYPING_MS = 1400;
const MIN_STEP_MS = 4;
const MAX_STEP_MS = 22;
const TYPING_TAIL_MS = 360;
const SKIP_TAGS = new Set([
  "script",
  "style",
  "noscript",
  "template",
  "textarea",
]);
const BLOCK_CLASS = "type-block";
const ITEM_SELECTOR = "h1, h2, h3, h4, p, li, .avatar";
const INIT_FLAG = "__na2gumoPageTransitions";

let transitioning = false;
let cleanupTyping: (() => void) | null = null;

const prefersReducedMotion = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const isInternalNavigation = (link: HTMLAnchorElement) => {
  if (link.hasAttribute("download")) return false;
  if (link.target && link.target !== "_self") return false;
  if (link.dataset.astroReload !== undefined) return false;

  const url = new URL(link.href, location.href);
  if (url.origin !== location.origin) return false;
  if (url.href === location.href) return false;
  if (
    url.pathname === location.pathname &&
    url.search === location.search &&
    url.hash
  ) {
    return false;
  }
  return true;
};

interface SplitRun {
  wrapper: HTMLSpanElement;
  original: string;
}

const splitTextNode = (
  node: Text,
  step: { value: number },
  runs: SplitRun[],
) => {
  const text = node.nodeValue ?? "";
  if (!text.trim()) return;

  const wrapper = document.createElement("span");
  wrapper.className = "type-run";
  const fragment = document.createDocumentFragment();

  for (const char of text) {
    if (/\s/.test(char)) {
      fragment.append(document.createTextNode(char));
      continue;
    }
    const span = document.createElement("span");
    span.className = "type-char";
    span.style.setProperty("--i", String(step.value));
    span.textContent = char;
    fragment.append(span);
    step.value += 1;
  }

  wrapper.append(fragment);
  node.replaceWith(wrapper);
  runs.push({ wrapper, original: text });
};

const markBlock = (element: Element) => {
  element.classList.add(BLOCK_CLASS);
};

const walkTypingTree = (
  node: Node,
  step: { value: number },
  runs: SplitRun[],
) => {
  if (node.nodeType === Node.TEXT_NODE) {
    splitTextNode(node as Text, step, runs);
    return;
  }
  if (!(node instanceof Element)) return;

  const tag = node.tagName.toLowerCase();
  if (SKIP_TAGS.has(tag)) return;

  if (
    tag === "img" ||
    tag === "svg" ||
    node.matches(".avatar") ||
    node.matches(".social-button")
  ) {
    markBlock(node);
    return;
  }

  if (node.matches(".project-card")) {
    markBlock(node);
  }

  for (const child of Array.from(node.childNodes)) {
    walkTypingTree(child, step, runs);
  }
};

const hasDirectText = (element: Element) =>
  Array.from(element.childNodes).some(
    (child) => child.nodeType === Node.TEXT_NODE && child.nodeValue?.trim(),
  );

const collectItems = (root: Element, items: Element[]) => {
  const visit = (node: Node) => {
    if (!(node instanceof Element)) return;
    const tag = node.tagName.toLowerCase();
    if (SKIP_TAGS.has(tag)) return;
    if (
      tag === "astro-island" ||
      node.matches(ITEM_SELECTOR) ||
      hasDirectText(node)
    ) {
      items.push(node);
      return;
    }
    for (const child of Array.from(node.childNodes)) visit(child);
  };
  for (const child of Array.from(root.childNodes)) visit(child);
};

const restoreTheme = () => {
  let theme = "dark";
  try {
    const stored = window.localStorage.getItem("theme");
    if (stored === "light" || stored === "dark") theme = stored;
  } catch {
    // Fall back to the default theme if storage is unavailable.
  }
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
};

const syncHeaderState = () => {
  const currentPath = location.pathname.replace(/\/+$/, "") || "/";

  document
    .querySelectorAll<HTMLAnchorElement>(".site-nav__link, .mobile-menu__link")
    .forEach((link) => {
      const linkPath =
        new URL(link.href, location.origin).pathname.replace(/\/+$/, "") || "/";
      if (linkPath === currentPath) {
        link.setAttribute("aria-current", "page");
      } else {
        link.removeAttribute("aria-current");
      }
    });

  const toggle = document.querySelector<HTMLButtonElement>(".menu-toggle");
  const menu = document.querySelector<HTMLElement>("#mobile-menu");
  if (toggle && menu) {
    toggle.setAttribute("aria-expanded", "false");
    toggle.setAttribute("aria-label", "メニューを開く");
    menu.hidden = true;
  }
};

const cleanup = () => {
  cleanupTyping?.();
  cleanupTyping = null;
};

const startTyping = () => {
  cleanup();
  if (prefersReducedMotion()) return;

  const main = document.querySelector<HTMLElement>(".site-main");
  if (!main) return;

  const items: Element[] = [];
  collectItems(main, items);
  if (items.length === 0) return;

  const runs: SplitRun[] = [];
  let maxSteps = 0;
  for (const item of items) {
    if (item.tagName.toLowerCase() === "astro-island") {
      maxSteps = Math.max(maxSteps, 1);
      continue;
    }
    const step = { value: 0 };
    walkTypingTree(item, step, runs);
    maxSteps = Math.max(maxSteps, step.value);
  }

  const steps = Math.max(1, maxSteps);
  const stepMs = Math.min(
    MAX_STEP_MS,
    Math.max(MIN_STEP_MS, MAX_TYPING_MS / steps),
  );
  main.style.setProperty("--type-step", `${stepMs.toFixed(2)}ms`);
  document.documentElement.classList.add("page-typing");

  const finish = () => {
    document.documentElement.classList.remove("page-typing");
    main.style.removeProperty("--type-step");

    for (const { wrapper, original } of runs) {
      if (wrapper.isConnected) {
        wrapper.replaceWith(document.createTextNode(original));
      }
    }
    main.querySelectorAll(`.${BLOCK_CLASS}`).forEach((element) => {
      element.classList.remove(BLOCK_CLASS);
      (element as HTMLElement).style.removeProperty("--i");
    });
  };

  const timer = window.setTimeout(finish, steps * stepMs + TYPING_TAIL_MS);

  cleanupTyping = () => {
    window.clearTimeout(timer);
    finish();
  };
};

export const initPageTransitions = () => {
  const globalWindow = window as unknown as Record<string, unknown>;
  if (globalWindow[INIT_FLAG]) return;
  globalWindow[INIT_FLAG] = true;

  document.addEventListener(
    "click",
    (event) => {
      if (event.defaultPrevented) return;
      if (
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }

      const target = event.composedPath()[0];
      const link = target instanceof Element ? target.closest("a") : null;
      if (!(link instanceof HTMLAnchorElement)) return;
      if (!isInternalNavigation(link)) return;

      event.preventDefault();
      event.stopImmediatePropagation();
      if (transitioning) return;

      const href = link.href;
      transitioning = true;
      if (prefersReducedMotion()) {
        navigate(href);
        return;
      }

      document.documentElement.classList.add("page-exiting");
      window.setTimeout(() => {
        navigate(href);
      }, EXIT_MS);
    },
    true,
  );

  document.addEventListener("astro:after-swap", () => {
    cleanup();
    const root = document.documentElement;
    root.classList.remove("page-exiting", "page-typing");

    restoreTheme();
    syncHeaderState();
    transitioning = false;

    startTyping();
  });
};
