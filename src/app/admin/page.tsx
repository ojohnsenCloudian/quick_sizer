import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowUpRightIcon,
  BarChart3Icon,
  BookmarkIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  GaugeIcon,
  LayoutGridIcon,
  LogOutIcon,
  RouteIcon,
} from "lucide-react";

import { cn } from "@/lib/utils";
import { requireAdmin } from "@/lib/admin-auth";
import { logoutAction, setBetaAction, setFeatureAction, setPerfModeAction } from "@/app/admin/actions";
import { getBetaFlags, getFeatureFlags, getPerfMode } from "@/lib/features";
import {
  estimatePerformance,
  FLASH_RDMA_REFERENCE,
  FLASH_REFERENCE,
  fmtUplift,
  formatGBps,
  PERF_REFERENCES,
  RDMA_UPLIFT,
  type PerfMode,
} from "@/lib/performance";
import { FEATURES, type BetaKey } from "@/lib/feature-list";
import { BetaBadge } from "@/components/beta-badge";
import { prisma } from "@/lib/db";
import { calculate, formatBytes, POLICY_LABELS, type PolicyType } from "@/lib/calculator";
import { configToCalculatorInput } from "@/lib/config-mapping";
import { PerfDisclaimer } from "@/components/sizer-ui";

export const metadata: Metadata = {
  title: "Admin — Cloudian Sizing Tools",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";

const CARD = "flex min-w-0 flex-col gap-4 rounded-2xl border border-border/80 bg-card px-5 pb-5 pt-4 shadow-[0_1px_2px_rgb(0_0_0/0.04)] sm:px-[22px]";
const TH = "px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-[0.05em] text-muted-foreground";
const nf = new Intl.NumberFormat("en-US");

const PERF_MODES: { mode: PerfMode; title: string; text: string }[] = [
  {
    mode: "as-is",
    title: "Figures as measured",
    text: "The test figures are client throughput. The protection policy does not change the estimate.",
  },
  {
    mode: "policy",
    title: "Scale writes by policy",
    text: "The test figures are disk throughput. Writes are divided by the policy's write overhead: ×3 for RF3, ×1.5 for EC 4+2, twice that for replicated EC. Reads are unchanged.",
  },
];

function SectionTitle({
  icon: Icon,
  title,
  sub,
  aside,
}: {
  icon: React.ElementType;
  title: string;
  sub?: React.ReactNode;
  aside?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
      <div className="flex min-w-0 flex-col gap-0.5">
        <h2 className="flex items-center gap-2 text-[15px] font-semibold">
          <Icon className="size-4 text-brand-ink" />
          {title}
        </h2>
        {sub && <p className="max-w-[680px] text-[13px] leading-[18px] text-muted-foreground">{sub}</p>}
      </div>
      {aside}
    </div>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-[120px] items-center justify-center rounded-xl border border-dashed border-border px-4 text-center text-[13px] text-muted-foreground">
      {children}
    </div>
  );
}

function Pill({ on, children }: { on: boolean; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex h-6 items-center rounded-full px-2.5 text-[11px] font-semibold",
        on ? "bg-brand/30 text-brand-ink-strong" : "bg-muted text-muted-foreground"
      )}
    >
      {children}
    </span>
  );
}

function Radio({ selected }: { selected: boolean }) {
  return (
    <span
      className={cn(
        "flex size-[18px] shrink-0 items-center justify-center rounded-full border-[1.5px] bg-card",
        selected ? "border-primary" : "border-control"
      )}
    >
      <span className={cn("size-2 rounded-full", selected && "bg-primary")} />
    </span>
  );
}

function Bar({ pct }: { pct: number }) {
  return (
    <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
      <div className="h-full rounded-full bg-brand" style={{ width: `${Math.max(pct, 2)}%` }} />
    </div>
  );
}

function when(date: Date) {
  return date.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

/** Short protection label, e.g. "EC 4+2 · 1 DC" or "RF3 · 1 DC". */
function protection(c: { policyType: string; ecK: number | null; ecM: number | null; rfCopiesDc1: number | null; rfCopiesDc2: number | null }) {
  const dc: Record<string, string> = { RF_1DC: "1 DC", RF_2DC: "2 DCs", EC_1DC: "1 DC", EC_REPLICATED_2DC: "2 DCs, replicated", EC_DISTRIBUTED_3DC: "3 DCs", EC_DISTRIBUTED_4DC: "4 DCs" };
  const scheme = c.policyType.startsWith("RF")
    ? c.policyType === "RF_2DC"
      ? `RF ${c.rfCopiesDc1 ?? "?"}+${c.rfCopiesDc2 ?? "?"}`
      : `RF${c.rfCopiesDc1 ?? 3}`
    : `EC ${c.ecK ?? "?"}+${c.ecM ?? "?"}`;
  return `${scheme} · ${dc[c.policyType] ?? c.policyType}`;
}

const PAGE_SIZE = 25;

/** Page numbers to show: the first, the last, and two either side of the current one, with gaps as null. */
function pageList(page: number, pages: number): (number | null)[] {
  const keep = new Set([1, pages, page - 2, page - 1, page, page + 1, page + 2].filter((n) => n >= 1 && n <= pages));
  const sorted = [...keep].sort((a, b) => a - b);
  const out: (number | null)[] = [];
  sorted.forEach((n, i) => {
    if (i > 0 && n - sorted[i - 1] > 1) out.push(null);
    out.push(n);
  });
  return out;
}

const pageHref = (n: number) => `/admin${n > 1 ? `?page=${n}` : ""}#saved-sizings`;

function Pagination({ page, pages, total }: { page: number; pages: number; total: number }) {
  const from = (page - 1) * PAGE_SIZE + 1;
  const to = Math.min(page * PAGE_SIZE, total);
  const btn = "inline-flex h-8 min-w-8 items-center justify-center gap-1 rounded-lg px-2.5 text-[13px] font-semibold tabular-nums transition-colors";
  const step = (n: number, label: string, Icon: React.ElementType, iconFirst: boolean) =>
    n >= 1 && n <= pages ? (
      <Link href={pageHref(n)} className={cn(btn, "border border-border bg-card hover:border-primary/40")} aria-label={`${label} page`}>
        {iconFirst && <Icon className="size-3.5" />}
        <span className="hidden sm:inline">{label}</span>
        {!iconFirst && <Icon className="size-3.5" />}
      </Link>
    ) : (
      <span className={cn(btn, "border border-border/60 text-muted-foreground/50")} aria-disabled>
        {iconFirst && <Icon className="size-3.5" />}
        <span className="hidden sm:inline">{label}</span>
        {!iconFirst && <Icon className="size-3.5" />}
      </span>
    );
  return (
    <nav aria-label="Saved sizings pages" className="flex flex-wrap items-center justify-between gap-3">
      <span className="text-[13px] text-muted-foreground tabular-nums">
        Showing <span className="font-semibold text-foreground">{nf.format(from)}–{nf.format(to)}</span> of {nf.format(total)}
      </span>
      {pages > 1 && (
        <div className="flex items-center gap-1">
          {step(page - 1, "Previous", ChevronLeftIcon, true)}
          {pageList(page, pages).map((n, i) =>
            n === null ? (
              <span key={`gap-${i}`} className="px-1 text-[13px] text-muted-foreground">
                …
              </span>
            ) : n === page ? (
              <span key={n} aria-current="page" className={cn(btn, "bg-primary text-primary-foreground")}>
                {n}
              </span>
            ) : (
              <Link key={n} href={pageHref(n)} className={cn(btn, "text-muted-foreground hover:bg-muted hover:text-foreground")}>
                {n}
              </Link>
            )
          )}
          {step(page + 1, "Next", ChevronRightIcon, false)}
        </div>
      )}
    </nav>
  );
}

function netUsable(c: Parameters<typeof configToCalculatorInput>[0]): string {
  try {
    return formatBytes(calculate(configToCalculatorInput(c)).netUsableBytes, "TB");
  } catch {
    return "—";
  }
}

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ [key: string]: string | string[] | undefined }> }) {
  await requireAdmin();
  const rawPage = (await searchParams).page;
  const requested = Math.floor(Number(Array.isArray(rawPage) ? rawPage[0] : rawPage)) || 1;

  const now = new Date();
  const day7 = new Date(now.getTime() - 7 * 86400_000);
  const day30 = new Date(now.getTime() - 30 * 86400_000);

  const totalConfigs = await prisma.config.count();
  const pages = Math.max(1, Math.ceil(totalConfigs / PAGE_SIZE));
  const page = Math.min(Math.max(requested, 1), pages);

  const [flags, beta, perfMode, configs, weekConfigs, monthConfigs, policyCounts, totalPageViews, weekPageViews, pageViewsByPath] = await Promise.all([
    getFeatureFlags(),
    getBetaFlags(),
    getPerfMode(),
    prisma.config.findMany({ orderBy: { createdAt: "desc" }, skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE }),
    prisma.config.count({ where: { createdAt: { gte: day7 } } }),
    prisma.config.count({ where: { createdAt: { gte: day30 } } }),
    prisma.config.groupBy({ by: ["policyType"], _count: { policyType: true } }),
    prisma.pageView.count(),
    prisma.pageView.count({ where: { createdAt: { gte: day7 } } }),
    prisma.pageView.groupBy({ by: ["path"], _count: { path: true }, orderBy: { _count: { path: "desc" } }, take: 12 }),
  ]);

  const onCount = FEATURES.filter((f) => flags[f.key]).length + 1; // Size is always on
  const modeTitle = PERF_MODES.find((m) => m.mode === perfMode)!.title;

  const policyEntries = policyCounts.map((p) => [p.policyType, p._count.policyType] as const).sort((a, b) => b[1] - a[1]);
  const topViews = pageViewsByPath[0]?._count.path ?? 0;

  // Reference figures: what every throughput estimate is built from.
  const refs = [
    ...PERF_REFERENCES.map((r) => ({
      media: "HDD",
      layout: r.label,
      protocol: "S3 over TCP",
      read: (r.readMBps * r.drives) / 1000,
      write: (r.writeMBps * r.drives) / 1000,
      basis: "Tested",
      tested: true,
    })),
    ...PERF_REFERENCES.map((r) => {
      const e = estimatePerformance(1, r.drives, null, "as-is", "hdd", "rdma")!;
      return { media: "HDD", layout: r.label, protocol: "S3 over RDMA", read: e.readPerNode, write: e.writePerNode, basis: "Derived from flash uplift", tested: false };
    }),
    {
      media: "Flash",
      layout: `${FLASH_REFERENCE.nodes} nodes, RF3, 1 MiB objects`,
      protocol: "S3 over TCP",
      read: FLASH_REFERENCE.readPerNode,
      write: FLASH_REFERENCE.writePerNode,
      basis: "Tested",
      tested: true,
    },
    {
      media: "Flash",
      layout: `${FLASH_RDMA_REFERENCE.nodes} × 1U, ${FLASH_RDMA_REFERENCE.drives} drives, ${FLASH_RDMA_REFERENCE.scheme}, 32 MiB objects`,
      protocol: "S3 over RDMA",
      read: FLASH_RDMA_REFERENCE.readPerNode,
      write: FLASH_RDMA_REFERENCE.writePerNode,
      basis: "Tested",
      tested: true,
    },
  ];

  const stats = [
    { label: "Saved sizings", value: totalConfigs, sub: `${monthConfigs} in the last 30 days` },
    { label: "Saved this week", value: weekConfigs, sub: "share links created" },
    { label: "Page views", value: totalPageViews, sub: "all time" },
    { label: "Page views, 7 days", value: weekPageViews, sub: "bots excluded" },
  ];

  return (
    <main className="mx-auto flex w-full max-w-[1180px] flex-1 flex-col gap-6 px-4 pb-16 pt-6 sm:px-6">
      {/* Top row */}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <div className="flex items-baseline gap-3">
          <h1 className="text-[26px] font-semibold leading-8 tracking-[-0.02em]">Admin</h1>
          <span className="text-[13px] text-muted-foreground">Calculators, estimates and saved sizings</span>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/analytics"
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-[13px] font-semibold transition-colors hover:border-primary/40"
          >
            <BarChart3Icon className="size-3.5" />
            Analytics
          </Link>
          <form action={logoutAction}>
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
          <div className="text-[13px] text-white/65">Right now</div>
          <p className="max-w-[520px] text-[22px] font-semibold leading-[30px] tracking-[-0.02em] text-pretty">
            <span className="text-brand">{onCount}</span> of {FEATURES.length + 1} calculators are on, and throughput uses{" "}
            <span className="text-brand">{modeTitle.toLowerCase()}</span>.
          </p>
          <p className="text-[13px] text-white/60">Changes apply at once to every page and to the MCP tools.</p>
        </div>
        <div className="relative grid grid-cols-2 gap-x-8 gap-y-4 sm:grid-cols-4 lg:gap-x-10">
          {stats.map((s) => (
            <div key={s.label} className="flex min-w-0 flex-col gap-0.5">
              <div className="whitespace-nowrap text-xs text-white/65">{s.label}</div>
              <div className="text-[32px] font-semibold leading-10 tracking-[-0.03em] tabular-nums">{nf.format(s.value)}</div>
              <div className="truncate text-[11px] text-white/55">{s.sub}</div>
            </div>
          ))}
        </div>
      </section>

      <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        {/* Calculators */}
        <section className={CARD}>
          <SectionTitle
            icon={LayoutGridIcon}
            title="Calculators"
            sub="A calculator that is off disappears from the navigation, the home page and links in other pages, and its address returns 404. Beta adds a Beta badge wherever it appears; it still works as normal."
          />
          <ul className="-mx-5 divide-y divide-border/70 border-t border-border/70 sm:-mx-[22px]">
            <li className="flex items-center gap-4 px-5 py-3 sm:px-[22px]">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2 text-sm font-semibold">
                  Size <span className="font-mono text-xs font-normal text-muted-foreground">/new</span>
                  {beta.size && <BetaBadge />}
                </div>
                <div className="text-xs leading-[17px] text-muted-foreground">Sizer, capacity planner, saved sizings and the home page estimate.</div>
              </div>
              <BetaToggle k="size" label="Size" on={beta.size} />
              <Pill on>Always on</Pill>
            </li>
            {FEATURES.map((f) => {
              const on = flags[f.key];
              return (
                <li key={f.key} className="flex items-center gap-4 px-5 py-3 sm:px-[22px]">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 text-sm font-semibold">
                      {f.label}
                      {beta[f.key] && <BetaBadge />}
                      {on ? (
                        <a
                          href={f.href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-0.5 font-mono text-xs font-normal text-primary underline-offset-2 hover:underline"
                        >
                          {f.href}
                          <ArrowUpRightIcon className="size-3" />
                        </a>
                      ) : (
                        <span className="font-mono text-xs font-normal text-muted-foreground">{f.href}</span>
                      )}
                    </div>
                    <div className="text-xs leading-[17px] text-muted-foreground">{f.desc}</div>
                  </div>
                  <BetaToggle k={f.key} label={f.label} on={beta[f.key]} />
                  <Pill on={on}>{on ? "On" : "Off"}</Pill>
                  <form action={setFeatureAction}>
                    <input type="hidden" name="key" value={f.key} />
                    <input type="hidden" name="enabled" value={on ? "false" : "true"} />
                    <button
                      type="submit"
                      role="switch"
                      aria-checked={on}
                      aria-label={`${on ? "Turn off" : "Turn on"} ${f.label}`}
                      className={cn(
                        "relative inline-flex h-[26px] w-[46px] shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-brand/40",
                        on ? "bg-primary dark:bg-brand" : "bg-control-track"
                      )}
                    >
                      <span
                        className={cn(
                          "inline-block size-5 rounded-full shadow-[0_1px_2px_rgb(0_0_0/0.2)] transition-transform",
                          on ? "translate-x-[23px] bg-brand dark:bg-hero" : "translate-x-[3px] bg-white"
                        )}
                      />
                    </button>
                  </form>
                </li>
              );
            })}
          </ul>
        </section>

        {/* Throughput scaling */}
        <section className={CARD}>
          <SectionTitle
            icon={GaugeIcon}
            title="Throughput estimates"
            sub="How the read and write throughput shown with every result is worked out. Applies to the sizer, planners, Expand, Hardware and MCP."
          />
          <div className="flex flex-col gap-2.5">
            {PERF_MODES.map(({ mode, title, text }) => {
              const selected = perfMode === mode;
              return (
                <form key={mode} action={setPerfModeAction}>
                  <input type="hidden" name="mode" value={mode} />
                  <button
                    type="submit"
                    aria-pressed={selected}
                    disabled={selected}
                    className={cn(
                      "flex w-full flex-col gap-1.5 rounded-[14px] border-[1.5px] px-4 py-3.5 text-left transition-colors",
                      selected ? "border-primary bg-primary/5" : "border-border bg-card hover:border-primary/40"
                    )}
                  >
                    <span className="flex items-center gap-2.5 text-sm font-semibold">
                      <Radio selected={selected} />
                      {title}
                      {selected && (
                        <span className="ml-auto">
                          <Pill on>In use</Pill>
                        </span>
                      )}
                    </span>
                    <span className="pl-[28px] text-xs leading-[17px] text-muted-foreground">{text}</span>
                  </button>
                </form>
              );
            })}
          </div>
          <PerfDisclaimer />
        </section>
      </div>

      {/* Reference figures */}
      <section className={CARD}>
        <SectionTitle
          icon={GaugeIcon}
          title="Reference figures"
          sub={
            <>
              Per node, before any policy scaling. Between 12 and 45 HDDs the per-node rate is interpolated linearly; outside that range the
              nearest tested per-drive rate is used. Flash is rated per node, whatever the drive count. HDD over RDMA is the TCP figure ×{" "}
              {fmtUplift(RDMA_UPLIFT.read)} read and × {fmtUplift(RDMA_UPLIFT.write)} write, the uplift RDMA showed over TCP on flash. Defined in{" "}
              <code className="rounded bg-muted px-1 font-mono text-[12px]">src/lib/performance.ts</code>.
            </>
          }
        />
        <div className="-mx-5 overflow-x-auto sm:-mx-[22px]">
          <table className="w-full min-w-[720px] text-[13px]">
            <thead>
              <tr className="border-y border-border/70">
                <th className={cn(TH, "pl-5 sm:pl-[22px]")}>Media</th>
                <th className={TH}>Tested on</th>
                <th className={TH}>Protocol</th>
                <th className={cn(TH, "text-right")}>Read / node</th>
                <th className={cn(TH, "text-right")}>Write / node</th>
                <th className={cn(TH, "pr-5 sm:pr-[22px]")}>Basis</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {refs.map((r) => (
                <tr key={`${r.media}-${r.layout}-${r.protocol}`}>
                  <td className="py-2.5 pl-5 pr-4 font-semibold sm:pl-[22px]">{r.media}</td>
                  <td className="px-4 py-2.5">{r.layout}</td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-muted-foreground">{r.protocol}</td>
                  <td className="px-4 py-2.5 text-right font-semibold tabular-nums">{formatGBps(r.read)}</td>
                  <td className="px-4 py-2.5 text-right font-semibold tabular-nums">{formatGBps(r.write)}</td>
                  <td className="py-2.5 pl-4 pr-5 sm:pr-[22px]">
                    <Pill on={r.tested}>{r.basis}</Pill>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Usage */}
      <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <section className={CARD}>
          <SectionTitle icon={BookmarkIcon} title="Saved sizings by policy" sub={`Across all ${nf.format(totalConfigs)} saved sizings`} />
          {policyEntries.length ? (
            <div className="flex flex-col gap-3">
              {policyEntries.map(([policy, count]) => {
                const pct = totalConfigs ? Math.round((count / totalConfigs) * 100) : 0;
                return (
                  <div key={policy} className="flex flex-col gap-1.5">
                    <div className="flex items-baseline justify-between gap-3 text-[13px]">
                      <span className="truncate font-medium">{POLICY_LABELS[policy as PolicyType] ?? policy}</span>
                      <span className="shrink-0 tabular-nums text-muted-foreground">
                        <span className="font-semibold text-foreground">{nf.format(count)}</span> · {pct}%
                      </span>
                    </div>
                    <Bar pct={pct} />
                  </div>
                );
              })}
            </div>
          ) : (
            <Empty>No saved sizings yet.</Empty>
          )}
        </section>

        <section className={CARD}>
          <SectionTitle
            icon={RouteIcon}
            title="Top pages"
            sub="Page views by path, all time"
            aside={
              <Link href="/analytics" className="inline-flex items-center gap-1 text-[13px] font-semibold text-primary underline-offset-2 hover:underline">
                Full analytics
                <ArrowUpRightIcon className="size-3.5" />
              </Link>
            }
          />
          {pageViewsByPath.length ? (
            <div className="flex flex-col gap-3">
              {pageViewsByPath.map((row) => (
                <div key={row.path} className="flex flex-col gap-1.5">
                  <div className="flex items-baseline justify-between gap-3 text-[13px]">
                    <span className="truncate font-mono text-xs">{row.path}</span>
                    <span className="shrink-0 font-semibold tabular-nums">{nf.format(row._count.path)}</span>
                  </div>
                  <Bar pct={topViews ? (row._count.path / topViews) * 100 : 0} />
                </div>
              ))}
            </div>
          ) : (
            <Empty>No page views recorded yet.</Empty>
          )}
        </section>
      </div>

      {/* Saved sizings */}
      <section id="saved-sizings" className={cn(CARD, "scroll-mt-20")}>
        <SectionTitle
          icon={BookmarkIcon}
          title="Saved sizings"
          sub={`Newest first, ${PAGE_SIZE} per page. Net usable at the 90% stop-write threshold.`}
        />
        {configs.length ? (
          <div className="-mx-5 overflow-x-auto sm:-mx-[22px]">
            <table className="w-full min-w-[860px] text-[13px]">
              <thead>
                <tr className="border-y border-border/70">
                  <th className={cn(TH, "pl-5 sm:pl-[22px]")}>Saved</th>
                  <th className={TH}>Hardware</th>
                  <th className={TH}>Protection</th>
                  <th className={cn(TH, "text-right")}>Net usable</th>
                  <th className={TH}>Notes</th>
                  <th className={TH}>Code</th>
                  <th className={cn(TH, "pr-5 sm:pr-[22px]")} />
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {configs.map((c) => (
                  <tr key={c.id} className="transition-colors hover:bg-muted/40">
                    <td className="whitespace-nowrap py-2.5 pl-5 pr-4 text-xs text-muted-foreground sm:pl-[22px]">{when(c.createdAt)}</td>
                    <td className="whitespace-nowrap px-4 py-2.5 tabular-nums">
                      <span className="font-semibold">{c.nodes}</span> × {c.drivesPerNode} × {c.driveSize} {c.driveSizeUnit}
                    </td>
                    <td className="px-4 py-2.5">
                      <span
                        title={POLICY_LABELS[c.policyType as PolicyType] ?? c.policyType}
                        className="inline-flex whitespace-nowrap rounded-md bg-muted px-2 py-0.5 text-xs font-medium"
                      >
                        {protection(c)}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-right font-semibold tabular-nums">{netUsable(c)}</td>
                    <td className="max-w-[200px] truncate px-4 py-2.5 text-xs text-muted-foreground">{c.notes || "—"}</td>
                    <td className="px-4 py-2.5 font-mono text-xs">{c.shareCode}</td>
                    <td className="py-2.5 pl-4 pr-5 text-right sm:pr-[22px]">
                      <a
                        href={`/c/${c.token}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-0.5 whitespace-nowrap text-xs font-semibold text-primary underline-offset-2 hover:underline"
                      >
                        Open
                        <ArrowUpRightIcon className="size-3" />
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty>No sizings saved yet.</Empty>
        )}
        {configs.length > 0 && <Pagination page={page} pages={pages} total={totalConfigs} />}
      </section>
    </main>
  );
}

/** Marks a calculator as beta, or removes the mark. */
function BetaToggle({ k, label, on }: { k: BetaKey; label: string; on: boolean }) {
  return (
    <form action={setBetaAction}>
      <input type="hidden" name="key" value={k} />
      <input type="hidden" name="beta" value={on ? "false" : "true"} />
      <button
        type="submit"
        aria-pressed={on}
        aria-label={`${on ? "Remove the beta label from" : "Mark as beta:"} ${label}`}
        title={on ? "Shown as beta. Click to remove the label." : "Not marked as beta. Click to mark it."}
        className={cn(
          "inline-flex h-[26px] shrink-0 items-center rounded-full border px-2.5 text-[11px] font-bold uppercase tracking-[0.08em] transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-brand/40",
          on
            ? "border-transparent bg-[oklch(0.82_0.14_75)] text-[oklch(0.25_0.05_60)]"
            : "border-dashed border-border text-muted-foreground hover:border-foreground/40 hover:text-foreground"
        )}
      >
        Beta
      </button>
    </form>
  );
}
