import type { Metadata } from "next";
import Link from "next/link";
import { ArrowDownRightIcon, ArrowUpRightIcon, LogOutIcon, MinusIcon } from "lucide-react";

import { cn } from "@/lib/utils";
import { analyticsPasswordSet, isAnalyticsAuthed } from "@/lib/analytics-auth";
import { getReport, RANGES, type Kpi, type RangeDays } from "@/lib/analytics-report";
import { analyticsLogout } from "@/app/analytics/actions";
import { AnalyticsLogin } from "@/app/analytics/login-form";
import { TrafficChart } from "@/components/charts/TrafficChart";
import { SizingsChart } from "@/components/charts/SizingsChart";
import { TopPagesChart } from "@/components/charts/TopPagesChart";
import { DeviceDonut } from "@/components/charts/DeviceDonut";
import { ConversionFunnel } from "@/components/charts/ConversionFunnel";
import { ActivityHeatmap } from "@/components/charts/ActivityHeatmap";
import { PolicyTreemap } from "@/components/charts/PolicyTreemap";

export const metadata: Metadata = {
  title: "Analytics — Cloudian Sizing Tools",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";

type SearchParams = { [key: string]: string | string[] | undefined };

const NAVY = "var(--viz-navy)";
const LIME = "var(--viz-lime)";
const GREY = "var(--viz-grey)";

const nf = new Intl.NumberFormat("en-US");

function Change({ c, dark }: { c: number | null; dark?: boolean }) {
  if (c === null) {
    return <span className={cn("text-[11px] font-semibold", dark ? "text-white/55" : "text-muted-foreground")}>new</span>;
  }
  const Icon = c > 0 ? ArrowUpRightIcon : c < 0 ? ArrowDownRightIcon : MinusIcon;
  return (
    <span
      className={cn(
        "inline-flex h-5 items-center gap-0.5 rounded-full px-1.5 text-[11px] font-semibold tabular-nums",
        c > 0
          ? dark
            ? "bg-brand text-brand-foreground"
            : "bg-brand/25 text-brand-ink-strong"
          : c < 0
            ? dark
              ? "bg-white/15 text-white"
              : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
            : dark
              ? "bg-white/10 text-white/70"
              : "bg-muted text-muted-foreground"
      )}
    >
      <Icon className="size-3" strokeWidth={2.5} />
      {Math.abs(c)}%
    </span>
  );
}

function Panel({
  title,
  sub,
  legend,
  className,
  children,
}: {
  title: string;
  sub?: string;
  legend?: { label: string; color: string }[];
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section
      className={cn(
        "flex min-w-0 flex-col gap-4 rounded-2xl border border-border/80 bg-card px-5 pb-5 pt-4 shadow-[0_1px_2px_rgb(0_0_0/0.04)]",
        className
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold">{title}</h2>
          {sub && <p className="text-[13px] text-muted-foreground">{sub}</p>}
        </div>
        {legend && (
          <div className="flex flex-wrap gap-3 pt-1 text-[11px] text-muted-foreground">
            {legend.map((l) => (
              <span key={l.label} className="flex items-center gap-[5px]">
                <span className="size-2 rounded-[2px]" style={{ background: l.color }} />
                {l.label}
              </span>
            ))}
          </div>
        )}
      </div>
      {children}
    </section>
  );
}

function Empty({ children = "No data in this period yet." }: { children?: React.ReactNode }) {
  return (
    <div className="flex min-h-[140px] items-center justify-center rounded-xl border border-dashed border-border px-4 text-center text-[13px] text-muted-foreground">
      {children}
    </div>
  );
}

function StatCard({ label, kpi, value, sub }: { label: string; kpi?: Kpi; value?: string; sub?: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-2xl border border-border/80 bg-card px-4 py-3.5 shadow-[0_1px_2px_rgb(0_0_0/0.04)]">
      <div className="truncate text-xs text-muted-foreground">{label}</div>
      <div className="flex items-baseline gap-2">
        <span className="text-[26px] font-semibold leading-8 tracking-[-0.02em] tabular-nums">{value ?? nf.format(kpi?.value ?? 0)}</span>
        {kpi && <Change c={kpi.change} />}
      </div>
      {sub && <div className="truncate text-xs text-muted-foreground">{sub}</div>}
    </div>
  );
}

function parseRange(v: string | string[] | undefined): RangeDays {
  const n = Number(Array.isArray(v) ? v[0] : v);
  return (RANGES as readonly number[]).includes(n) ? (n as RangeDays) : 30;
}

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const shell = (children: React.ReactNode) => (
    <main className="mx-auto flex w-full max-w-[1180px] flex-1 flex-col px-4 pb-16 pt-6 sm:px-6">{children}</main>
  );

  if (!analyticsPasswordSet()) {
    return shell(
      <div className="flex flex-1 items-center justify-center py-16">
        <div className="max-w-md rounded-2xl border border-border/80 bg-card p-6 text-[14px] shadow-[0_1px_2px_rgb(0_0_0/0.04)]">
          <h1 className="text-lg font-semibold">Analytics is locked</h1>
          <p className="mt-1 text-muted-foreground">
            Set <code className="rounded bg-muted px-1 font-mono text-[13px]">ADMIN_PASSWORD</code> in the server&apos;s
            .env file and restart the app to open this page.
          </p>
        </div>
      </div>
    );
  }
  if (!(await isAnalyticsAuthed())) return shell(<AnalyticsLogin />);

  const days = parseRange((await searchParams).range);
  const r = await getReport(days);
  const k = r.kpis;
  const periodLabel = `last ${days} days`;
  const hasTraffic = r.traffic.some((d) => d.Visitors > 0 || d.Visits > 0);
  const hasSizings = r.sizingsPerDay.some((d) => d.Sizer + d.Expansion + d.Planner > 0);
  const hasActivity = r.heatmap.some((d) => d.hours.some((h) => h > 0));
  const conversion = k.visitors.value ? Math.round((r.funnel[1].visitors / k.visitors.value) * 100) : 0;
  const since = r.trackingSince ? new Date(r.trackingSince) : null;

  const hero: { label: string; kpi: Kpi; sub: string }[] = [
    { label: "Unique visitors", kpi: k.visitors, sub: `${r.returningPct}% came back` },
    { label: "Visits", kpi: k.sessions, sub: `${r.pagesPerVisit} pages per visit` },
    { label: "Sizings run", kpi: k.sizings, sub: `${r.sizingsPerVisitor} per sizing visitor` },
    { label: "Page views", kpi: k.pageViews, sub: r.untrackedViews ? `${nf.format(r.untrackedViews)} before unique tracking` : "all pages, bots excluded" },
  ];

  return shell(
    <div className="flex flex-col gap-6">
      {/* Top row */}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <div className="flex items-baseline gap-3">
          <h1 className="text-[26px] font-semibold leading-8 tracking-[-0.02em]">Analytics</h1>
          <span className="text-[13px] text-muted-foreground">Usage of Cloudian Sizing Tools · UTC</span>
        </div>
        <div className="flex items-center gap-3">
          <nav aria-label="Period" className="flex gap-0.5 rounded-[10px] bg-muted p-[3px]">
            {RANGES.map((d) => (
              <Link
                key={d}
                href={`/analytics?range=${d}`}
                aria-current={d === days ? "page" : undefined}
                className={cn(
                  "inline-flex h-8 items-center rounded-lg px-3 text-[13px] font-semibold transition-colors",
                  d === days ? "bg-card text-foreground shadow-[0_1px_2px_rgb(0_0_0/0.08)]" : "text-muted-foreground hover:text-foreground"
                )}
              >
                {d} days
              </Link>
            ))}
          </nav>
          <form action={analyticsLogout}>
            <button
              type="submit"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2 text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              <LogOutIcon className="size-3.5" />
              Sign out
            </button>
          </form>
        </div>
      </div>

      {/* Hero */}
      <section className="relative grid gap-6 overflow-hidden rounded-[18px] bg-hero px-5 py-[22px] text-white sm:px-[30px] lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center lg:gap-10">
        <div aria-hidden className="pointer-events-none absolute -right-[60px] -top-[90px] size-80 rounded-full bg-brand/[0.14] blur-[40px]" />
        <div className="relative flex min-w-0 flex-col gap-2">
          <div className="text-[13px] text-white/65">In the {periodLabel}</div>
          <p className="max-w-[560px] text-[22px] font-semibold leading-[30px] tracking-[-0.02em] text-pretty">
            <span className="text-brand">{nf.format(k.visitors.value)}</span> unique {k.visitors.value === 1 ? "visitor" : "visitors"} ran{" "}
            <span className="text-brand">{nf.format(k.sizings.value)}</span> {k.sizings.value === 1 ? "sizing" : "sizings"} and saved{" "}
            <span className="text-brand">{nf.format(k.saves.value)}</span>.
          </p>
          <p className="text-[13px] text-white/60">
            {conversion}% of visitors ran a sizing · compared with the {days} days before
          </p>
        </div>
        <div className="relative grid grid-cols-2 gap-x-8 gap-y-4 sm:grid-cols-4 lg:gap-x-10">
          {hero.map((h) => (
            <div key={h.label} className="flex min-w-0 flex-col gap-0.5">
              <div className="whitespace-nowrap text-xs text-white/65">{h.label}</div>
              <div className="flex items-baseline gap-2">
                <span className="text-[32px] font-semibold leading-10 tracking-[-0.03em] tabular-nums">{nf.format(h.kpi.value)}</span>
                <Change c={h.kpi.change} dark />
              </div>
              <div className="truncate text-[11px] text-white/55">{h.sub}</div>
            </div>
          ))}
        </div>
      </section>

      {/* Secondary stats */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Saved sizings" kpi={k.saves} sub="share links created" />
        <StatCard label="Expansion plans shared" kpi={k.shares} sub="links copied" />
        <StatCard label="MCP tool calls" kpi={k.mcpCalls} sub={`${r.mcpClients} unique ${r.mcpClients === 1 ? "client" : "clients"}`} />
        <StatCard
          label="Sizings by calculator"
          value={`${r.sizingBreakdown.sizer} · ${r.sizingBreakdown.expansion} · ${r.sizingBreakdown.planner}`}
          sub="Size · Expand · Target planner"
        />
      </div>

      {/* Traffic + funnel */}
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <Panel
          title="Visitors and visits"
          sub="Unique visitors and visits per day"
          legend={[
            { label: "Visitors", color: NAVY },
            { label: "Visits", color: LIME },
          ]}
        >
          {hasTraffic ? <TrafficChart data={r.traffic} /> : <Empty />}
        </Panel>
        <Panel title="From visit to saved sizing" sub="Unique visitors at each step">
          {k.visitors.value > 0 ? <ConversionFunnel data={r.funnel} /> : <Empty />}
        </Panel>
      </div>

      {/* Sizings + policies */}
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <Panel
          title="Sizings per day"
          sub="Each distinct configuration counts once per visit"
          legend={[
            { label: "Size", color: NAVY },
            { label: "Expand", color: LIME },
            { label: "Target planner", color: GREY },
          ]}
        >
          {hasSizings ? <SizingsChart data={r.sizingsPerDay} /> : <Empty>No sizings in this period yet.</Empty>}
        </Panel>
        <Panel title="Protection policies sized" sub="Sizings, expansions and saves by policy">
          {r.policies.length > 0 ? <PolicyTreemap data={r.policies} /> : <Empty />}
        </Panel>
      </div>

      {/* Pages + devices/referrers */}
      <div className="grid gap-3 lg:grid-cols-2">
        <Panel title="Pages" sub="Unique visitors per page">
          {r.topPages.length > 0 ? (
            <>
              <TopPagesChart data={r.topPages.slice(0, 8).map(({ label, visitors }) => ({ label, visitors }))} />
              <table className="w-full text-[13px]">
                <thead>
                  <tr className="border-b border-border text-xs text-muted-foreground">
                    <th className="py-2 text-left font-medium">Page</th>
                    <th className="py-2 text-right font-medium">Visitors</th>
                    <th className="py-2 text-right font-medium">Views</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {r.topPages.slice(0, 10).map((p) => (
                    <tr key={p.label}>
                      <td className="py-2 font-medium">{p.label}</td>
                      <td className="py-2 text-right tabular-nums">{nf.format(p.visitors)}</td>
                      <td className="py-2 text-right tabular-nums text-muted-foreground">{nf.format(p.views)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          ) : (
            <Empty />
          )}
        </Panel>
        <div className="flex min-w-0 flex-col gap-3">
          <Panel title="Devices" sub="Unique visitors by device">
            {r.devices.length > 0 ? <DeviceDonut data={r.devices} style={{ "--gr-donut": "112px" } as React.CSSProperties} /> : <Empty />}
          </Panel>
          <Panel title="Where visits start" sub="Referring site of the first page in each visit">
            {r.referrers.length > 0 ? (
              <ul className="flex flex-col gap-2">
                {r.referrers.map((ref) => {
                  const max = r.referrers[0].visits || 1;
                  return (
                    <li key={ref.host} className="flex items-center gap-3 text-[13px]">
                      <span className="w-40 shrink-0 truncate font-medium">{ref.host}</span>
                      <span className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                        <span className="block h-full rounded-full bg-primary" style={{ width: `${(ref.visits / max) * 100}%` }} />
                      </span>
                      <span className="w-10 text-right tabular-nums text-muted-foreground">{nf.format(ref.visits)}</span>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <Empty />
            )}
          </Panel>
        </div>
      </div>

      {/* When */}
      <Panel title="When people use it" sub="Page views by weekday and hour, UTC">
        {hasActivity ? <ActivityHeatmap data={r.heatmap} /> : <Empty />}
      </Panel>

      {/* Latest activity */}
      <Panel title="Latest activity" sub="Most recent sizings, saves, shares and MCP calls">
        {r.activity.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-[13px]">
              <thead>
                <tr className="border-b border-border text-xs text-muted-foreground">
                  <th className="py-2 text-left font-medium">When (UTC)</th>
                  <th className="py-2 text-left font-medium">What</th>
                  <th className="py-2 text-left font-medium">Detail</th>
                  <th className="py-2 text-right font-medium">Who</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {r.activity.map((a, i) => (
                  <tr key={`${a.at}-${i}`}>
                    <td className="whitespace-nowrap py-2 tabular-nums text-muted-foreground">
                      {new Date(a.at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "UTC" })}
                    </td>
                    <td className="py-2 font-medium">{a.what}</td>
                    <td className="py-2 text-muted-foreground">{a.detail || "—"}</td>
                    <td className="whitespace-nowrap py-2 text-right font-mono text-xs text-muted-foreground">{a.who}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty>Sizings, saves and shares show up here as people use the app.</Empty>
        )}
      </Panel>

      <p className="text-xs leading-5 text-muted-foreground">
        Visitors are counted with an anonymous first-party cookie (no IP addresses or personal data are stored), so each
        browser counts once. A visit ends after 30 minutes without activity. Bots and crawlers are excluded, as are the admin
        and analytics pages. Sizings count each distinct, completed configuration once per visit.
        {since && ` Unique counts start on ${since.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })}; older page views are included in page-view totals only.`}
      </p>
    </div>
  );
}
