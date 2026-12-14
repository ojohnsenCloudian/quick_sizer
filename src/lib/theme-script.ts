// Shared by the server layout (inline script) and the client theme switch, so no "use client" here.

export const THEME_STORAGE_KEY = "qs-theme";

/** Browser and installed-app title bar colour per theme (the page background). */
export const THEME_COLORS = { light: "#f9fafb", dark: "#090f16" } as const;

/**
 * Runs inline in <head> before the first paint (see layout.tsx), so a saved dark theme never flashes light.
 * It also keeps the theme-color tags (browser and installed-app title bar) on the chosen theme, even after
 * client-side navigation re-renders them.
 * Keep it in step with applyTheme in src/lib/theme.ts.
 */
export const THEME_INIT_SCRIPT = `(function(){try{var c=localStorage.getItem("${THEME_STORAGE_KEY}");var d=c==="dark"||((!c||c==="system")&&window.matchMedia("(prefers-color-scheme: dark)").matches);var e=document.documentElement;e.classList.toggle("dark",d);e.setAttribute("data-theme",d?"dark":"light");e.style.colorScheme=d?"dark":"light";var m=function(){var k=e.getAttribute("data-theme")==="dark";document.querySelectorAll('meta[name="theme-color"]').forEach(function(t){var v=k?"${THEME_COLORS.dark}":"${THEME_COLORS.light}";if(t.getAttribute("content")!==v)t.setAttribute("content",v)})};m();document.addEventListener("DOMContentLoaded",m);new MutationObserver(m).observe(document.head,{childList:true,subtree:true});}catch(_){}})();`;
