// Lets `node --test` load the app's TypeScript modules: maps "@/…" to src/ and adds the .ts extension
// Next.js imports leave out. Node strips the types itself (Node 22.18+), so no extra dependency is needed.
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const SRC = new URL("../src/", import.meta.url);

export async function resolve(specifier, context, next) {
  let url;
  if (specifier.startsWith("@/")) url = new URL(specifier.slice(2), SRC);
  else if (/^\.\.?\//.test(specifier) && context.parentURL?.startsWith("file:")) url = new URL(specifier, context.parentURL);
  if (url && !/\.[cm]?[jt]sx?$/.test(url.pathname)) {
    for (const ext of [".ts", ".tsx", "/index.ts"]) {
      const candidate = new URL(url.href + ext);
      if (existsSync(fileURLToPath(candidate))) return next(candidate.href, context);
    }
  }
  return next(specifier, context);
}
