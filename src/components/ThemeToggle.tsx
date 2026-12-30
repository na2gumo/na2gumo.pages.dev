import { useEffect, useRef, useState } from "react";
import { MoonIcon, SunIcon } from "./icons";

type Theme = "dark" | "light";
const STORAGE_KEY = "theme";

function readStoredTheme(): Theme {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored === "light" || stored === "dark") return stored;
  } catch {
    // Storage can be unavailable in privacy-restricted contexts.
  }
  return (
    (document.documentElement.dataset.theme as Theme | undefined) ?? "dark"
  );
}

function applyTheme(theme: Theme) {
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.style.colorScheme = theme;
  try {
    window.localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // Ignore storage write failures; the in-memory theme still applies.
  }
}

export default function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>("dark");
  const dissolveTimer = useRef<number | undefined>(undefined);

  useEffect(() => {
    const initial = readStoredTheme();
    setTheme(initial);
    document.documentElement.dataset.theme = initial;
    document.documentElement.style.colorScheme = initial;

    const onStorage = (event: StorageEvent) => {
      if (event.key !== STORAGE_KEY) return;
      if (event.newValue !== "light" && event.newValue !== "dark") return;
      document.documentElement.dataset.theme = event.newValue;
      document.documentElement.style.colorScheme = event.newValue;
      setTheme(event.newValue);
    };

    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener("storage", onStorage);
      if (dissolveTimer.current !== undefined) {
        window.clearTimeout(dissolveTimer.current);
      }
    };
  }, []);

  const toggleTheme = () => {
    const next: Theme = theme === "dark" ? "light" : "dark";
    const root = document.documentElement;

    root.classList.add("theme-dissolve");
    // Flush styles so the color properties transition instead of snapping.
    void root.offsetWidth;
    applyTheme(next);
    setTheme(next);

    if (dissolveTimer.current !== undefined) {
      window.clearTimeout(dissolveTimer.current);
    }
    dissolveTimer.current = window.setTimeout(() => {
      root.classList.remove("theme-dissolve");
      dissolveTimer.current = undefined;
    }, 320);
  };

  const label =
    theme === "dark" ? "ライトテーマに切り替える" : "ダークテーマに切り替える";

  return (
    <button
      type="button"
      className="theme-toggle"
      onClick={toggleTheme}
      aria-label={label}
      title={label}
    >
      <span className="toggle-knob" aria-hidden="true" />
      <SunIcon className="toggle-icon toggle-icon--sun" />
      <MoonIcon className="toggle-icon toggle-icon--moon" />
    </button>
  );
}
