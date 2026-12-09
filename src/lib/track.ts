"use client";

import { useEffect } from "react";

type Meta = Record<string, string | number | boolean | null>;
type ClientEvent = "sizing" | "expansion" | "plan" | "share";

const sent = new Set<string>();

function post(payload: object) {
  fetch("/api/track", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    keepalive: true,
  }).catch(() => {});
}

export function trackPageView(path: string) {
  // Referrer only matters on the first page of a visit; the server ignores it otherwise.
  post({ t: "pv", path, ref: document.referrer || undefined });
}

/** Record an in-app event. The same name + key is sent once per page load (and stored once per visit). */
export function trackEvent(name: ClientEvent, key: string | null, meta?: Meta) {
  const id = `${name}|${key ?? ""}`;
  if (sent.has(id)) return;
  sent.add(id);
  post({ t: "ev", name, key, meta });
}

/**
 * Counts a completed calculation once its inputs have been stable for a moment, so typing
 * "1", "12", "120" doesn't log three sizings. Pass key = null while there is no result.
 */
export function useTrackSizing(name: ClientEvent, key: string | null, meta?: Meta, delayMs = 1500) {
  const metaJson = meta ? JSON.stringify(meta) : undefined;
  useEffect(() => {
    if (!key) return;
    const t = window.setTimeout(() => trackEvent(name, key, metaJson ? (JSON.parse(metaJson) as Meta) : undefined), delayMs);
    return () => window.clearTimeout(t);
  }, [name, key, metaJson, delayMs]);
}
