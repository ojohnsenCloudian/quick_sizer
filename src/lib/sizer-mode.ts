"use client";

import { useSyncExternalStore } from "react";

export type SizerMode = "guided" | "wizard";

const STORAGE_KEY = "qs-mode";
const listeners = new Set<() => void>();
let mode: SizerMode | null = null;

function readMode(): SizerMode {
  if (mode) return mode;
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    mode = saved === "wizard" ? "wizard" : "guided";
  } catch {
    mode = "guided";
  }
  return mode;
}

function emit() {
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function setSizerMode(next: SizerMode) {
  mode = next;
  try {
    localStorage.setItem(STORAGE_KEY, next);
  } catch {}
  emit();
}

export function useSizerMode(): SizerMode {
  return useSyncExternalStore(subscribe, readMode, () => "guided");
}
