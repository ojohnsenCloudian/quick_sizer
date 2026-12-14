// Shared by the server layout (inline script) and the client theme switch, so no "use client" here.

export const THEME_STORAGE_KEY = "qs-theme";

/**
 * Runs inline in <head> before the first paint (see layout.tsx), so a saved dark theme never flashes light.
 * Keep it in step with applyTheme in src/lib/theme.ts.
 */
export const THEME_INIT_SCRIPT = `(function(){try{var c=localStorage.getItem("${THEME_STORAGE_KEY}");var d=c==="dark"||((!c||c==="system")&&window.matchMedia("(prefers-color-scheme: dark)").matches);var e=document.documentElement;e.classList.toggle("dark",d);e.setAttribute("data-theme",d?"dark":"light");e.style.colorScheme=d?"dark":"light";}catch(_){}})();`;
