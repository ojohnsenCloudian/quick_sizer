import { type NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { CLIENT_EVENTS, deviceOf, identify, isBot, isTrackedPath, storeEvent } from "@/lib/analytics";

export const dynamic = "force-dynamic";

const meta = z.record(z.string().max(40), z.union([z.string().max(80), z.number(), z.boolean(), z.null()])).optional();

const body = z.discriminatedUnion("t", [
  z.object({ t: z.literal("pv"), path: z.string().min(1).max(200), ref: z.string().max(300).optional() }),
  z.object({ t: z.literal("ev"), name: z.enum(CLIENT_EVENTS), key: z.string().max(600).nullable(), meta }),
]);

/** Host of an external referrer, or null for direct visits and internal navigation. */
function referrerHost(ref: string | undefined, own: string | null): string | null {
  if (!ref) return null;
  try {
    const host = new URL(ref).hostname.replace(/^www\./, "");
    return host && host !== own?.replace(/^www\./, "").split(":")[0] ? host.slice(0, 100) : null;
  } catch {
    return null;
  }
}

// Page views and in-app events. Legacy clients sent { path } only; treat that as a page view.
export async function POST(request: NextRequest) {
  const ua = request.headers.get("user-agent");
  if (isBot(ua)) return new Response(null, { status: 204 });

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return new Response(null, { status: 400 });
  }
  if (raw && typeof raw === "object" && !("t" in raw) && "path" in raw) raw = { ...raw, t: "pv" };
  const parsed = body.safeParse(raw);
  if (!parsed.success) return new Response(null, { status: 400 });
  const msg = parsed.data;

  try {
    if (msg.t === "pv") {
      if (!isTrackedPath(msg.path)) return new Response(null, { status: 204 });
      const who = await identify();
      await prisma.pageView.create({
        data: {
          path: msg.path,
          visitorId: who.visitorId,
          sessionId: who.sessionId,
          device: deviceOf(ua ?? ""),
          referrer: who.newSession ? referrerHost(msg.ref, request.headers.get("host")) : null,
        },
      });
    } else {
      const who = await identify();
      await storeEvent(msg.name, who, msg.key, msg.meta);
    }
    return new Response(null, { status: 204 });
  } catch {
    return new Response(null, { status: 500 });
  }
}
