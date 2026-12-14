"use client";

import { useSyncExternalStore } from "react";
import { THEME_COLORS, THEME_STORAGE_KEY } from "@/lib/theme-script";

/** Light, dark, or follow the operating system. */
export type ThemeChoice = "light" | "dark" | "system";
export type ResolvedTheme = "light" | "dark";

const EVENT = "qs-theme-change";

const media = () => window.matchMedia("(prefers-color-scheme: dark)");

function readChoice(): ThemeChoice {
  try {
    const c = localStorage.getItem(THEME_STORAGE_KEY);
    return c === "light" || c === "dark" ? c : "system";
  } catch {
    return "system";
  }
}

function resolve(choice: ThemeChoice): ResolvedTheme {
  return choice === "system" ? (media().matches ? "dark" : "light") : choice;
}

/** Sets the class, data-theme (read by the charts) and color-scheme on <html>, without animating every colour. */
function applyTheme(choice: ThemeChoice) {
  const resolved = resolve(choice);
  const el = document.documentElement;
  const calm = document.createElement("style");
  calm.textContent = "*,*::before,*::after{transition:none!important}";
  document.head.appendChild(calm);
  el.classList.toggle("dark", resolved === "dark");
  el.setAttribute("data-theme", resolved);
  el.style.colorScheme = resolved;
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute("content", THEME_COLORS[resolved]));
  void window.getComputedStyle(document.body).opacity; // flush styles before transitions return
  requestAnimationFrame(() => calm.remove());
}

export function setTheme(choice: ThemeChoice) {
  try {
    if (choice === "system") localStorage.removeItem(THEME_STORAGE_KEY);
    else localStorage.setItem(THEME_STORAGE_KEY, choice);
  } catch {}
  applyTheme(choice);
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(cb: () => void) {
  const onSystem = () => {
    if (readChoice() === "system") applyTheme("system");
    cb();
  };
  const onStorage = (e: StorageEvent) => {
    if (e.key !== THEME_STORAGE_KEY) return;
    applyTheme(readChoice()); // another tab changed it
    cb();
  };
  const mq = media();
  mq.addEventListener("change", onSystem);
  window.addEventListener("storage", onStorage);
  window.addEventListener(EVENT, cb);
  return () => {
    mq.removeEventListener("change", onSystem);
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(EVENT, cb);
  };
}

/** The saved choice; "system" on the server and before hydration. */
export function useThemeChoice(): ThemeChoice {
  return useSyncExternalStore(subscribe, readChoice, () => "system");
}

/** The theme actually shown. */
export function useResolvedTheme(): ResolvedTheme {
  return useSyncExternalStore(
    subscribe,
    () => resolve(readChoice()),
    () => "light"
  );
}
