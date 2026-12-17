import { prisma } from "@/lib/db";
import { POLICY_LABELS_SHORT, type PolicyType } from "@/lib/calculator";

export const RANGES = [7, 30, 90] as const;
export type RangeDays = (typeof RANGES)[number];

const DAY = 86_400_000;
const SIZING_EVENTS = ["sizing", "expansion", "plan"] as const;
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const PAGE_LABELS: Record<string, string> = {
  "/": "Home",
  "/new": "Size",
  "/expansion": "Expand",
  "/throughput": "Throughput",
  "/hardwarespec": "Hardware guide",
  "/deletion": "Deletion rate",
  "/kvcache": "KV cache",
  "/mcp": "MCP",
  "/help": "Help",
};

/** Readable page name; shared-sizing links (/c/<token>) are grouped together. */
export function pageLabel(path: string): string {
  if (path.startsWith("/c/")) return "Shared sizing";
  return PAGE_LABELS[path] ?? path;
}

function dayKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function dayLabel(key: string): string {
  return new Date(key + "T00:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

function parseMeta(meta: string | null): Record<string, unknown> {
  if (!meta) return {};
  try {
    const v = JSON.parse(meta);
    return v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function distinct<T>(values: (T | null | undefined)[]): Set<T> {
  const s = new Set<T>();
  for (const v of values) if (v != null) s.add(v);
  return s;
}

/** Percentage change, or null when there is no previous value to compare with. */
function change(now: number, before: number): number | null {
  if (before === 0) return now === 0 ? 0 : null;
  return Math.round(((now - before) / before) * 100);
}

export interface Kpi {
  value: number;
  change: number | null;
}

export interface ActivityRow {
  at: string;
  what: string;
  detail: string;
  who: string;
}

function describe(name: string, meta: Record<string, unknown>): { what: string; detail: string } {
  const policy = typeof meta.policy === "string" ? POLICY_LABELS_SHORT[meta.policy as PolicyType] ?? meta.policy : "";
  switch (name) {
    case "sizing":
      return { what: "Sized a cluster", detail: [policy, meta.nodes ? `${meta.nodes} nodes` : ""].filter(Boolean).join(" · ") };
    case "expansion":
      return { what: "Planned an expansion", detail: [policy, meta.nodes ? `${meta.nodes} + ${meta.added} nodes` : ""].filter(Boolean).join(" · ") };
    case "plan":
      return { what: "Sized to a target", detail: meta.target ? `${meta.target} ${meta.unit} usable · ${meta.dc} DC · ${meta.options} options` : "" };
    case "save":
      return { what: "Saved a sizing", detail: [policy, meta.nodes ? `${meta.nodes} nodes` : ""].filter(Boolean).join(" · ") };
    case "share":
      return { what: "Shared an expansion plan", detail: "" };
    case "mcp":
      return { what: "MCP tool call", detail: typeof meta.tool === "string" ? meta.tool : "" };
    default:
      return { what: name, detail: "" };
  }
}

export async function getReport(days: RangeDays) {
  const now = new Date();
  const todayStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const start = new Date(todayStart - (days - 1) * DAY);
  const prevStart = new Date(start.getTime() - days * DAY);

  const [pv, prevPv, ev, prevEv, saves, prevSaves, firstTracked] = await Promise.all([
    prisma.pageView.findMany({
      where: { createdAt: { gte: start } },
      select: { createdAt: true, path: true, visitorId: true, sessionId: true, device: true, referrer: true },
      orderBy: { createdAt: "asc" },
    }),
    prisma.pageView.findMany({ where: { createdAt: { gte: prevStart, lt: start } }, select: { visitorId: true, sessionId: true } }),
    prisma.event.findMany({
      where: { createdAt: { gte: start } },
      select: { name: true, visitorId: true, sessionId: true, meta: true, createdAt: true },
      orderBy: { createdAt: "desc" },
    }),
    prisma.event.findMany({ where: { createdAt: { gte: prevStart, lt: start } }, select: { name: true, visitorId: true } }),
    prisma.config.count({ where: { createdAt: { gte: start } } }),
    prisma.config.count({ where: { createdAt: { gte: prevStart, lt: start } } }),
    prisma.pageView.findFirst({ where: { visitorId: { not: null } }, orderBy: { createdAt: "asc" }, select: { createdAt: true } }),
  ]);

  // ── headline numbers ───────────────────────────────────────────────────
  const visitors = distinct(pv.map((p) => p.visitorId));
  const sessions = distinct(pv.map((p) => p.sessionId));
  const prevVisitors = distinct(prevPv.map((p) => p.visitorId));
  const prevSessions = distinct(prevPv.map((p) => p.sessionId));
  const untrackedViews = pv.filter((p) => !p.visitorId).length;

  const sizingEvents = ev.filter((e) => (SIZING_EVENTS as readonly string[]).includes(e.name));
  const prevSizings = prevEv.filter((e) => (SIZING_EVENTS as readonly string[]).includes(e.name)).length;
  const shares = ev.filter((e) => e.name === "share").length;
  const prevShares = prevEv.filter((e) => e.name === "share").length;
  const mcpEvents = ev.filter((e) => e.name === "mcp");
  const prevMcp = prevEv.filter((e) => e.name === "mcp").length;

  // Returning: back for a second visit in this period, or first seen before it.
  const sessionsPerVisitor = new Map<string, Set<string>>();
  for (const p of pv) {
    if (!p.visitorId || !p.sessionId) continue;
    const s = sessionsPerVisitor.get(p.visitorId) ?? new Set<string>();
    s.add(p.sessionId);
    sessionsPerVisitor.set(p.visitorId, s);
  }
  const seenBefore =
    visitors.size > 0
      ? await prisma.pageView.findMany({
          where: { visitorId: { in: [...visitors] }, createdAt: { lt: start } },
          distinct: ["visitorId"],
          select: { visitorId: true },
        })
      : [];
  const returning = new Set<string>(seenBefore.map((r) => r.visitorId!).filter(Boolean));
  for (const [v, s] of sessionsPerVisitor) if (s.size > 1) returning.add(v);

  const trackedViews = pv.length - untrackedViews;

  // ── per day ────────────────────────────────────────────────────────────
  const dayKeys: string[] = [];
  for (let t = start.getTime(); t <= todayStart; t += DAY) dayKeys.push(dayKey(new Date(t)));
  const perDay = new Map(
    dayKeys.map((k) => [k, { visitors: new Set<string>(), sessions: new Set<string>(), views: 0, sizer: 0, expansion: 0, planner: 0 }])
  );
  for (const p of pv) {
    const d = perDay.get(dayKey(p.createdAt));
    if (!d) continue;
    d.views += 1;
    if (p.visitorId) d.visitors.add(p.visitorId);
    if (p.sessionId) d.sessions.add(p.sessionId);
  }
  for (const e of sizingEvents) {
    const d = perDay.get(dayKey(e.createdAt));
    if (!d) continue;
    if (e.name === "sizing") d.sizer += 1;
    else if (e.name === "expansion") d.expansion += 1;
    else d.planner += 1;
  }
  const traffic = dayKeys.map((k) => {
    const d = perDay.get(k)!;
    return { label: dayLabel(k), Visitors: d.visitors.size, Visits: d.sessions.size };
  });
  const sizingsPerDay = dayKeys.map((k) => {
    const d = perDay.get(k)!;
    return { label: dayLabel(k), Sizer: d.sizer, Expansion: d.expansion, Planner: d.planner };
  });

  // ── pages ──────────────────────────────────────────────────────────────
  const pages = new Map<string, { visitors: Set<string>; views: number }>();
  for (const p of pv) {
    const label = pageLabel(p.path);
    const row = pages.get(label) ?? { visitors: new Set<string>(), views: 0 };
    row.views += 1;
    if (p.visitorId) row.visitors.add(p.visitorId);
    pages.set(label, row);
  }
  const topPages = [...pages.entries()]
    .map(([label, r]) => ({ label, visitors: r.visitors.size, views: r.views }))
    .sort((a, b) => b.visitors - a.visitors || b.views - a.views);

  // ── devices (latest device per visitor) ────────────────────────────────
  const deviceOfVisitor = new Map<string, string>();
  for (const p of pv) if (p.visitorId && p.device) deviceOfVisitor.set(p.visitorId, p.device);
  const deviceCounts = { Desktop: 0, Mobile: 0, Tablet: 0 };
  for (const d of deviceOfVisitor.values()) {
    if (d === "mobile") deviceCounts.Mobile += 1;
    else if (d === "tablet") deviceCounts.Tablet += 1;
    else deviceCounts.Desktop += 1;
  }
  const devices = Object.entries(deviceCounts)
    .filter(([, v]) => v > 0)
    .map(([name, v]) => ({ name, visitors: v }));

  // ── where visits come from (first page of each visit) ──────────────────
  const firstOfSession = new Map<string, string | null>();
  for (const p of pv) if (p.sessionId && !firstOfSession.has(p.sessionId)) firstOfSession.set(p.sessionId, p.referrer);
  const refCounts = new Map<string, number>();
  for (const r of firstOfSession.values()) refCounts.set(r ?? "Direct or internal", (refCounts.get(r ?? "Direct or internal") ?? 0) + 1);
  const referrers = [...refCounts.entries()].map(([host, visits]) => ({ host, visits })).sort((a, b) => b.visits - a.visits).slice(0, 8);

  // ── when (UTC weekday × hour, page views) ──────────────────────────────
  const grid = WEEKDAYS.map(() => new Array<number>(24).fill(0));
  for (const p of pv) grid[(p.createdAt.getUTCDay() + 6) % 7][p.createdAt.getUTCHours()] += 1;
  const heatmap = WEEKDAYS.map((day, i) => ({ day, hours: grid[i] }));

  // ── what gets sized ────────────────────────────────────────────────────
  const policyCounts = new Map<string, number>();
  for (const e of ev) {
    if (e.name !== "sizing" && e.name !== "expansion" && e.name !== "save") continue;
    const p = parseMeta(e.meta).policy;
    if (typeof p !== "string") continue;
    const label = POLICY_LABELS_SHORT[p as PolicyType] ?? p;
    policyCounts.set(label, (policyCounts.get(label) ?? 0) + 1);
  }
  const policies = [...policyCounts.entries()].map(([name, sizings]) => ({ name, sizings })).sort((a, b) => b.sizings - a.sizings);

  // ── funnel (unique visitors) ───────────────────────────────────────────
  const sizedVisitors = distinct(sizingEvents.map((e) => e.visitorId));
  const keptVisitors = distinct(ev.filter((e) => e.name === "save" || e.name === "share").map((e) => e.visitorId));
  const funnel = [
    { name: "Visited", visitors: visitors.size },
    { name: "Ran a sizing", visitors: sizedVisitors.size },
    { name: "Saved or shared", visitors: keptVisitors.size },
  ];

  // ── latest activity ────────────────────────────────────────────────────
  const activity: ActivityRow[] = ev.slice(0, 14).map((e) => {
    const { what, detail } = describe(e.name, parseMeta(e.meta));
    const who = e.visitorId ? (e.visitorId.startsWith("mcp:") ? `MCP client ${e.visitorId.slice(4, 8)}` : `Visitor ${e.visitorId.slice(0, 4)}`) : "—";
    return { at: e.createdAt.toISOString(), what, detail, who };
  });

  const kpi = (value: number, before: number): Kpi => ({ value, change: change(value, before) });

  return {
    days,
    start: start.toISOString(),
    trackingSince: firstTracked?.createdAt.toISOString() ?? null,
    untrackedViews,
    kpis: {
      visitors: kpi(visitors.size, prevVisitors.size),
      sessions: kpi(sessions.size, prevSessions.size),
      pageViews: kpi(pv.length, prevPv.length),
      sizings: kpi(sizingEvents.length, prevSizings),
      saves: kpi(saves, prevSaves),
      shares: kpi(shares, prevShares),
      mcpCalls: kpi(mcpEvents.length, prevMcp),
    },
    sizingBreakdown: {
      sizer: sizingEvents.filter((e) => e.name === "sizing").length,
      expansion: sizingEvents.filter((e) => e.name === "expansion").length,
      planner: sizingEvents.filter((e) => e.name === "plan").length,
    },
    mcpClients: distinct(mcpEvents.map((e) => e.visitorId)).size,
    returningPct: visitors.size ? Math.round((returning.size / visitors.size) * 100) : 0,
    pagesPerVisit: sessions.size ? Math.round((trackedViews / sessions.size) * 10) / 10 : 0,
    sizingsPerVisitor: sizedVisitors.size ? Math.round((sizingEvents.length / sizedVisitors.size) * 10) / 10 : 0,
    traffic,
    sizingsPerDay,
    topPages,
    devices,
    referrers,
    heatmap,
    policies,
    funnel,
    activity,
  };
}

export type AnalyticsReport = Awaited<ReturnType<typeof getReport>>;
