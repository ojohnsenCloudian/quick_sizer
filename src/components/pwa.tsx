"use client";

import { useEffect, useSyncExternalStore } from "react";
import { DownloadIcon, ShareIcon, WifiOffIcon } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

// ── install prompt store ─────────────────────────────────────────────────────

type InstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

let deferred: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());
const subscribeInstall = (cb: () => void) => {
  listeners.add(cb);
  return () => listeners.delete(cb);
};

function isStandalone() {
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

function isIosSafari() {
  const ua = navigator.userAgent;
  const ios = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  return ios && /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua);
}

/** "prompt" (Chromium can show its install dialog), "ios" (Share → Add to Home Screen), or null. */
function installMode(): "prompt" | "ios" | null {
  if (isStandalone()) return null;
  if (deferred) return "prompt";
  return isIosSafari() ? "ios" : null;
}

// ── registration, updates, install capture ───────────────────────────────────

/** Registers the service worker in production and offers a reload when a new version is ready. */
export function PwaRegister() {
  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault(); // keep it for our own Install button
      deferred = e as InstallPromptEvent;
      notify();
    };
    const onInstalled = () => {
      deferred = null;
      notify();
      toast.success("Cloudian Sizing Tools is installed", { description: "Open it from your dock, start menu or home screen." });
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);

    // In development a service worker would cache over hot reloads, so only production registers one.
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) {
      return () => {
        window.removeEventListener("beforeinstallprompt", onPrompt);
        window.removeEventListener("appinstalled", onInstalled);
      };
    }

    let reloading = false;
    const onControllerChange = () => {
      if (reloading) return;
      reloading = true;
      window.location.reload();
    };
    const offerUpdate = (worker: ServiceWorker) => {
      toast("A new version of Cloudian Sizing Tools is ready", {
        description: "Reload to get the latest figures and fixes.",
        duration: Infinity,
        action: { label: "Reload", onClick: () => worker.postMessage({ type: "SKIP_WAITING" }) },
      });
    };

    navigator.serviceWorker
      .register("/sw.js", { scope: "/", updateViaCache: "none" })
      .then((reg) => {
        // Only offer a reload when an older version is in control; the first install needs none.
        if (reg.waiting && navigator.serviceWorker.controller) offerUpdate(reg.waiting);
        reg.addEventListener("updatefound", () => {
          const next = reg.installing;
          next?.addEventListener("statechange", () => {
            if (next.state === "installed" && navigator.serviceWorker.controller) offerUpdate(next);
          });
        });
        // Check for a new version when the app comes back to the foreground.
        const onVisible = () => document.visibilityState === "visible" && reg.update().catch(() => {});
        document.addEventListener("visibilitychange", onVisible);
      })
      .catch(() => {});
    navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);

    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
      navigator.serviceWorker.removeEventListener("controllerchange", onControllerChange);
    };
  }, []);
  return null;
}

// ── offline notice ───────────────────────────────────────────────────────────

const subscribeOnline = (cb: () => void) => {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
};

export function useOnline() {
  return useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);
}

/** A small notice while the device is offline: calculators keep working, saving and sharing don't. */
export function OfflineNotice() {
  const online = useOnline();
  useEffect(() => {
    if (online) return;
    return () => {
      toast.success("Back online");
    };
  }, [online]);
  if (online) return null;
  return (
    <div
      role="status"
      className="fixed inset-x-3 bottom-3 z-50 mx-auto flex max-w-[560px] items-start gap-2.5 rounded-xl border border-amber-500/40 bg-card px-3.5 py-2.5 text-[13px] leading-[18px] shadow-[0_8px_24px_rgb(0_0_0/0.12)] sm:items-center"
    >
      <WifiOffIcon className="mt-0.5 size-4 shrink-0 text-amber-600 sm:mt-0 dark:text-amber-400" />
      <span>
        <strong className="font-semibold">You&apos;re offline.</strong>{" "}
        <span className="text-muted-foreground">Calculators keep working. Saving, sharing and opening saved sizings need a connection.</span>
      </span>
    </div>
  );
}

// ── install button ───────────────────────────────────────────────────────────

/** "Install app" in the footer: the browser's install dialog, or on iPhone and iPad, how to add it. */
export function InstallAppButton({ className }: { className?: string }) {
  const mode = useSyncExternalStore(subscribeInstall, installMode, () => null);
  if (!mode) return null;

  const cls = cn(
    "inline-flex h-7 items-center gap-1.5 rounded-full border border-border bg-card px-3 text-xs font-semibold text-foreground transition-colors hover:border-primary/40",
    className
  );

  if (mode === "ios") {
    return (
      <button
        type="button"
        className={cls}
        onClick={() =>
          toast("Install Cloudian Sizing Tools", {
            description: "Tap the Share button in Safari, then “Add to Home Screen”.",
            icon: <ShareIcon className="size-4" />,
          })
        }
      >
        <DownloadIcon className="size-3.5" />
        Install app
      </button>
    );
  }

  return (
    <button
      type="button"
      className={cls}
      onClick={async () => {
        const e = deferred;
        if (!e) return;
        await e.prompt();
        await e.userChoice.catch(() => undefined);
        deferred = null; // a prompt can only be used once
        notify();
      }}
    >
      <DownloadIcon className="size-3.5" />
      Install app
    </button>
  );
}

/** Reloads the page; used on the offline page. */
export function RetryButton() {
  return (
    <button
      type="button"
      onClick={() => window.location.reload()}
      className="inline-flex h-10 items-center justify-center rounded-[10px] bg-primary px-4 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/85"
    >
      Try again
    </button>
  );
}
