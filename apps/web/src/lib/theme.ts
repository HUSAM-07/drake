// Theme: follows the device (prefers-color-scheme) until the user picks light or dark.
// index.html runs the same logic inline before first paint, so there's no flash.
import { useSyncExternalStore } from "react";

export type ThemePref = "system" | "light" | "dark";
const KEY = "shipwith.theme";
const media = () => window.matchMedia("(prefers-color-scheme: dark)");

export function getPref(): ThemePref {
  try {
    const v = localStorage.getItem(KEY);
    return v === "light" || v === "dark" ? v : "system";
  } catch {
    return "system";
  }
}

const resolve = (pref: ThemePref): "light" | "dark" => (pref === "system" ? (media().matches ? "dark" : "light") : pref);

const listeners = new Set<() => void>();
function apply() {
  const theme = resolve(getPref());
  document.documentElement.dataset.theme = theme;
  // The status bar and the installed app's title bar follow the page.
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (meta) meta.content = theme === "dark" ? "#121212" : "#ffffff";
  for (const l of listeners) l();
}

export function setPref(pref: ThemePref) {
  try {
    if (pref === "system") localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, pref);
  } catch {
    // storage unavailable: applies for this page only
  }
  apply();
}

export function initTheme() {
  apply();
  media().addEventListener("change", () => getPref() === "system" && apply());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

/** The applied theme and the user's preference. */
export function useTheme(): { theme: "light" | "dark"; pref: ThemePref; setPref: (p: ThemePref) => void; toggle: () => void } {
  const theme = useSyncExternalStore(subscribe, () => (document.documentElement.dataset.theme === "dark" ? "dark" : "light"));
  const pref = useSyncExternalStore(subscribe, getPref);
  return { theme, pref, setPref, toggle: () => setPref(theme === "dark" ? "light" : "dark") };
}
