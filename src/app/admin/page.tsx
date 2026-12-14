import { requireAdmin } from "@/lib/admin-auth";
import { logoutAction, setFeatureAction } from "@/app/admin/actions";
import { getFeatureFlags } from "@/lib/features";
import { FEATURES } from "@/lib/feature-list";
import { prisma } from "@/lib/db";
import { POLICY_LABELS, type PolicyType } from "@/lib/calculator";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

export const dynamic = "force-dynamic";

const POLICY_COLORS: Record<string, string> = {
  RF_1DC: "bg-blue-500/15 text-blue-700 dark:text-blue-300",
  RF_2DC: "bg-indigo-500/15 text-indigo-700 dark:text-indigo-300",
  EC_1DC: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  EC_REPLICATED_2DC: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  EC_DISTRIBUTED_3DC: "bg-rose-500/15 text-rose-700 dark:text-rose-300",
  EC_DISTRIBUTED_4DC: "bg-fuchsia-500/15 text-fuchsia-700 dark:text-fuchsia-300",
};

function StatCard({ label, value, sub }: { label: string; value: string | number; sub?: string }) {
  return (
    <Card>
      <CardContent className="pt-5">
        <p className="text-xs text-muted-foreground uppercase tracking-wide">{label}</p>
        <p className="mt-1 text-3xl font-bold tabular-nums">{value}</p>
        {sub && <p className="mt-0.5 text-xs text-muted-foreground">{sub}</p>}
      </CardContent>
    </Card>
  );
}

function fmt(date: Date) {
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

function fmtTime(date: Date) {
  return date.toLocaleString("en-US", {
    month: "short", day: "numeric", year: "numeric",
    hour: "2-digit", minute: "2-digit",
  });
}

export default async function AdminPage() {
  await requireAdmin();

  const now = new Date();
  const day7 = new Date(now.getTime() - 7 * 86400_000);
  const day30 = new Date(now.getTime() - 30 * 86400_000);

  const [flags, configs, totalPageViews, weekPageViews, pageViewsByPath] = await Promise.all([
    getFeatureFlags(),
    prisma.config.findMany({ orderBy: { createdAt: "desc" }, take: 200 }),
    prisma.pageView.count(),
    prisma.pageView.count({ where: { createdAt: { gte: day7 } } }),
    prisma.pageView.groupBy({
      by: ["path"],
      _count: { path: true },
      orderBy: { _count: { path: "desc" } },
      take: 20,
    }),
  ]);

  const totalConfigs = configs.length;
  const weekConfigs = configs.filter((c) => c.createdAt >= day7).length;
  const monthConfigs = configs.filter((c) => c.createdAt >= day30).length;

  const byPolicy: Record<string, number> = {};
  for (const c of configs) {
    byPolicy[c.policyType] = (byPolicy[c.policyType] ?? 0) + 1;
  }
  const policyEntries = Object.entries(byPolicy).sort((a, b) => b[1] - a[1]);

  return (
    <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 sm:py-10 space-y-8">

      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Admin Dashboard</h1>
          <p className="text-sm text-muted-foreground mt-0.5">Quick Sizer — internal stats</p>
        </div>
        <form action={logoutAction}>
          <button
            type="submit"
            className="rounded-md border px-3 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            Sign out
          </button>
        </form>
      </div>

      {/* Calculators on/off */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Calculators</CardTitle>
          <p className="text-sm text-muted-foreground">
            A calculator that is off disappears from the navigation, the home page and links inside other pages, and its address returns
            404. Size is the core tool and is always on.
          </p>
        </CardHeader>
        <CardContent className="p-0">
          <ul className="divide-y border-t">
            <li className="flex items-center gap-4 px-4 py-3">
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium">
                  Size <span className="ml-1 font-mono text-xs text-muted-foreground">/new</span>
                </div>
                <div className="text-xs text-muted-foreground">Sizer, capacity planner, saved sizings and the home page estimate.</div>
              </div>
              <span className="text-xs font-medium text-muted-foreground">Always on</span>
            </li>
            {FEATURES.map((f) => {
              const on = flags[f.key];
              return (
                <li key={f.key} className="flex items-center gap-4 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium">
                      {f.label}{" "}
                      {on ? (
                        <a href={f.href} target="_blank" rel="noopener noreferrer" className="ml-1 font-mono text-xs text-primary hover:underline">
                          {f.href} ↗
                        </a>
                      ) : (
                        <span className="ml-1 font-mono text-xs text-muted-foreground">{f.href}</span>
                      )}
                    </div>
                    <div className="text-xs text-muted-foreground">{f.desc}</div>
                  </div>
                  <span className={`w-8 text-right text-xs font-semibold ${on ? "text-foreground" : "text-muted-foreground"}`}>{on ? "On" : "Off"}</span>
                  <form action={setFeatureAction}>
                    <input type="hidden" name="key" value={f.key} />
                    <input type="hidden" name="enabled" value={on ? "false" : "true"} />
                    <button
                      type="submit"
                      role="switch"
                      aria-checked={on}
                      aria-label={`${on ? "Turn off" : "Turn on"} ${f.label}`}
                      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${on ? "bg-primary" : "bg-muted-foreground/30"}`}
                    >
                      <span className={`inline-block size-5 rounded-full bg-white shadow transition-transform ${on ? "translate-x-[22px]" : "translate-x-0.5"}`} />
                    </button>
                  </form>
                </li>
              );
            })}
          </ul>
        </CardContent>
      </Card>

      {/* Stats row */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <StatCard label="Total configs" value={totalConfigs} />
        <StatCard label="This week" value={weekConfigs} sub="configurations saved" />
        <StatCard label="Page views (total)" value={totalPageViews} />
        <StatCard label="Page views (7 days)" value={weekPageViews} />
      </div>

      {/* Policy distribution */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Configs by Policy</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-2">
            {policyEntries.map(([policy, count]) => {
              const pct = totalConfigs ? Math.round((count / totalConfigs) * 100) : 0;
              return (
                <div key={policy} className="flex items-center gap-3">
                  <span className={`inline-flex rounded px-1.5 py-0.5 text-xs font-medium ${POLICY_COLORS[policy] ?? ""}`}>
                    {POLICY_LABELS[policy as PolicyType] ?? policy}
                  </span>
                  <div className="flex-1 overflow-hidden rounded-full bg-muted h-2">
                    <div className="h-2 rounded-full bg-primary" style={{ width: `${pct}%` }} />
                  </div>
                  <span className="text-sm tabular-nums w-16 text-right text-muted-foreground">
                    {count} ({pct}%)
                  </span>
                </div>
              );
            })}
            {policyEntries.length === 0 && (
              <p className="text-sm text-muted-foreground">No data yet.</p>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Page views by path */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Page Views by Path</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/40 text-xs text-muted-foreground">
                  <th className="px-4 py-2.5 text-left font-medium">Path</th>
                  <th className="px-4 py-2.5 text-right font-medium">Views</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {pageViewsByPath.map((row) => (
                  <tr key={row.path} className="hover:bg-muted/20">
                    <td className="px-4 py-2.5 font-mono text-xs">{row.path}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{row._count.path}</td>
                  </tr>
                ))}
                {pageViewsByPath.length === 0 && (
                  <tr>
                    <td colSpan={2} className="px-4 py-6 text-center text-muted-foreground">
                      No page views recorded yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Saved configurations */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            Saved Configurations
            <span className="ml-2 text-sm font-normal text-muted-foreground">({totalConfigs} total, showing last 200)</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/40 text-xs text-muted-foreground">
                  <th className="px-4 py-2.5 text-left font-medium">Created</th>
                  <th className="px-4 py-2.5 text-left font-medium">Policy</th>
                  <th className="px-4 py-2.5 text-right font-medium">Nodes</th>
                  <th className="px-4 py-2.5 text-right font-medium">Drives</th>
                  <th className="px-4 py-2.5 text-right font-medium">Drive size</th>
                  <th className="px-4 py-2.5 text-left font-medium">Notes</th>
                  <th className="px-4 py-2.5 text-left font-medium">Share code</th>
                  <th className="px-4 py-2.5 text-left font-medium">Link</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {configs.map((c) => (
                  <tr key={c.id} className="hover:bg-muted/20">
                    <td className="px-4 py-2.5 whitespace-nowrap text-xs text-muted-foreground">
                      {fmtTime(c.createdAt)}
                    </td>
                    <td className="px-4 py-2.5">
                      <span className={`inline-flex rounded px-1.5 py-0.5 text-xs font-medium ${POLICY_COLORS[c.policyType] ?? ""}`}>
                        {POLICY_LABELS[c.policyType as PolicyType] ?? c.policyType}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{c.nodes}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{c.drivesPerNode}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums whitespace-nowrap">
                      {c.driveSize} {c.driveSizeUnit}
                    </td>
                    <td className="px-4 py-2.5 max-w-[180px] truncate text-muted-foreground text-xs">
                      {c.notes ?? <span className="opacity-40">—</span>}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs">{c.shareCode}</td>
                    <td className="px-4 py-2.5">
                      <a
                        href={`/c/${c.token}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs text-primary hover:underline"
                      >
                        Open ↗
                      </a>
                    </td>
                  </tr>
                ))}
                {configs.length === 0 && (
                  <tr>
                    <td colSpan={8} className="px-4 py-6 text-center text-muted-foreground">
                      No configurations saved yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

    </main>
  );
}
