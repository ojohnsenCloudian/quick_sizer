import Link from "next/link";
import {
  ServerIcon,
  ShieldCheckIcon,
  SlidersHorizontalIcon,
  NotebookPenIcon,
  HardDriveIcon,
  FolderTreeIcon,
  ShieldHalfIcon,
  DropletsIcon,
  ArrowLeftIcon,
  Link2Icon,
  LockIcon,
  PencilIcon,
  InfoIcon,
  TriangleAlertIcon,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";

const toc = [
  { id: "getting-started", label: "Getting Started" },
  { id: "steps", label: "Step-by-Step Guide" },
  { id: "calculation", label: "How Capacity Is Calculated" },
  { id: "policies", label: "Protection Policies" },
  { id: "ec-schemes", label: "Erasure Coding Schemes" },
  { id: "save-share", label: "Saving & Sharing" },
  { id: "units", label: "TB vs TiB" },
];

function SectionHeading({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="mb-4 text-xl font-bold tracking-tight sm:text-2xl">{children}</h2>
  );
}

function SubHeading({ children }: { children: React.ReactNode }) {
  return <h3 className="mb-2 mt-5 text-base font-semibold">{children}</h3>;
}

function InfoBox({ children }: { children: React.ReactNode }) {
  return (
    <div className="my-4 flex gap-3 rounded-lg border border-brand/30 bg-brand/8 p-4 text-sm">
      <InfoIcon className="mt-0.5 size-4 shrink-0 text-brand" />
      <div className="text-foreground/80">{children}</div>
    </div>
  );
}

function WarnBox({ children }: { children: React.ReactNode }) {
  return (
    <div className="my-4 flex gap-3 rounded-lg border border-amber-500/40 bg-amber-500/8 p-4 text-sm">
      <TriangleAlertIcon className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" />
      <div className="text-foreground/80">{children}</div>
    </div>
  );
}

export default function HelpPage() {
  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6 sm:py-10">
      {/* Back link + CTA */}
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <div>
          <Link
            href="/"
            className="mb-3 flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeftIcon className="size-3.5" />
            Back to Quick Sizer
          </Link>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            Help &amp; Documentation
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Learn how to use Quick Sizer and understand the sizing calculations.
          </p>
        </div>
        <Link href="/" className={buttonVariants()}>Open Quick Sizer</Link>
      </div>

      <div className="grid gap-10 lg:grid-cols-[200px_1fr]">
        {/* Sticky sidebar TOC — desktop only */}
        <aside className="hidden lg:block">
          <div className="sticky top-20">
            <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              On this page
            </p>
            <nav>
              <ul className="space-y-0.5">
                {toc.map((item) => (
                  <li key={item.id}>
                    <a
                      href={`#${item.id}`}
                      className="block rounded-md px-2 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground"
                    >
                      {item.label}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          </div>
        </aside>

        {/* Main content */}
        <div className="min-w-0 space-y-16">

          {/* ── Getting Started ── */}
          <section id="getting-started">
            <SectionHeading>Getting Started</SectionHeading>
            <p className="text-muted-foreground leading-relaxed">
              Quick Sizer calculates the <strong className="text-foreground">net writable storage</strong> available in a
              Cloudian HyperStore cluster. Enter your hardware configuration and
              choose a data protection policy — the results update instantly as you
              type.
            </p>
            <InfoBox>
              The result shown is the capacity HyperStore will let you actually write
              to, after accounting for filesystem formatting, your chosen protection
              policy, and the built-in stop-write safety threshold.
            </InfoBox>
            <p className="text-sm text-muted-foreground leading-relaxed">
              No login is required. When you are happy with your configuration, use
              the <strong className="text-foreground">Save &amp; Get Shareable Link</strong> button to
              generate a permanent URL you can share with your team.
            </p>
          </section>

          {/* ── Step-by-Step Guide ── */}
          <section id="steps">
            <SectionHeading>Step-by-Step Guide</SectionHeading>
            <div className="space-y-4">

              {/* Step 1 */}
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="flex items-center gap-2.5 text-base">
                    <span className="flex size-6 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
                      1
                    </span>
                    <ServerIcon className="size-4 text-muted-foreground" />
                    Hardware
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-2 text-sm text-muted-foreground">
                  <p>Enter the physical specifications of your cluster:</p>
                  <ul className="ml-4 list-disc space-y-1">
                    <li>
                      <strong className="text-foreground">Total nodes</strong> — the
                      total number of storage nodes across <em>all</em> data centers.
                    </li>
                    <li>
                      <strong className="text-foreground">Drives / node</strong> — how
                      many data drives are in each node.
                    </li>
                    <li>
                      <strong className="text-foreground">Drive size</strong> — the
                      capacity of a single drive, in TB or TiB (see{" "}
                      <a href="#units" className="text-foreground underline underline-offset-2">
                        TB vs TiB
                      </a>
                      ).
                    </li>
                  </ul>
                  <p className="pt-1">
                    The raw capacity hint below the fields updates live so you can
                    verify the total before applying any policy overhead.
                  </p>
                </CardContent>
              </Card>

              {/* Step 2 */}
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="flex items-center gap-2.5 text-base">
                    <span className="flex size-6 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
                      2
                    </span>
                    <ShieldCheckIcon className="size-4 text-muted-foreground" />
                    Data Protection
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-2 text-sm text-muted-foreground">
                  <p>
                    Choose how many data centers participate, then select a protection
                    policy.
                  </p>
                  <ul className="ml-4 list-disc space-y-1">
                    <li>
                      <strong className="text-foreground">Data centers</strong> — click
                      1, 2, or 3. The policy list below filters automatically to only
                      show policies valid for that topology.
                    </li>
                    <li>
                      <strong className="text-foreground">Protection policy</strong> —
                      also filters to only show policies your node count can actually
                      support. Policies that require more nodes than you have entered
                      are hidden.
                    </li>
                  </ul>
                  <InfoBox>
                    If a policy you expect to see is missing, increase the node count in
                    Step 1. Each policy has a minimum node requirement.
                  </InfoBox>
                </CardContent>
              </Card>

              {/* Step 3 */}
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="flex items-center gap-2.5 text-base">
                    <span className="flex size-6 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
                      3
                    </span>
                    <SlidersHorizontalIcon className="size-4 text-muted-foreground" />
                    Policy Configuration
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-2 text-sm text-muted-foreground">
                  <p>Fine-tune the protection parameters:</p>
                  <ul className="ml-4 list-disc space-y-1">
                    <li>
                      <strong className="text-foreground">Replication policies</strong>{" "}
                      — set the number of full copies per data center.
                    </li>
                    <li>
                      <strong className="text-foreground">Erasure Coding policies</strong>{" "}
                      — pick a preset k+m scheme from the dropdown, or choose{" "}
                      <em>Custom k+m…</em> to enter your own values. The dropdown only
                      shows schemes that fit your node count.
                    </li>
                  </ul>
                  <p className="pt-1">
                    Badges below the selector show the selected scheme&apos;s fragment
                    count and storage efficiency at a glance.
                  </p>
                </CardContent>
              </Card>

              {/* Step 4 */}
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="flex items-center gap-2.5 text-base">
                    <span className="flex size-6 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
                      4
                    </span>
                    <NotebookPenIcon className="size-4 text-muted-foreground" />
                    Notes &amp; Saving
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-2 text-sm text-muted-foreground">
                  <p>
                    Optionally add notes — customer name, planned expansion date,
                    assumptions — then click{" "}
                    <strong className="text-foreground">Save &amp; Get Shareable Link</strong>.
                    A dialog will appear with a unique URL, a 6-digit{" "}
                    <strong className="text-foreground">share code</strong> (for
                    read-only access), and a 6-digit{" "}
                    <strong className="text-foreground">edit code</strong> (to update
                    later). See{" "}
                    <a href="#save-share" className="text-foreground underline underline-offset-2">
                      Saving &amp; Sharing
                    </a>{" "}
                    for details.
                  </p>
                </CardContent>
              </Card>
            </div>
          </section>

          {/* ── Calculation ── */}
          <section id="calculation">
            <SectionHeading>How Capacity Is Calculated</SectionHeading>
            <p className="mb-5 text-sm text-muted-foreground leading-relaxed">
              Every result is produced by the same four-step formula applied to your
              raw hardware numbers:
            </p>

            {/* Calculation flow */}
            <div className="rounded-xl border bg-card p-5">
              <div className="space-y-0">

                {/* Raw */}
                <div className="flex items-center gap-3 rounded-lg bg-muted/40 px-4 py-3">
                  <HardDriveIcon className="size-5 shrink-0 text-muted-foreground" />
                  <div className="flex-1">
                    <p className="font-medium text-sm">Raw Capacity</p>
                    <p className="text-xs text-muted-foreground">Nodes × Drives/node × Drive size</p>
                  </div>
                </div>

                {/* Connector */}
                <div className="ml-7 flex items-start gap-3 py-1.5">
                  <div className="flex flex-col items-center">
                    <div className="h-5 w-px bg-border" />
                  </div>
                  <p className="text-xs text-muted-foreground pt-0.5">
                    <span className="font-medium text-foreground">−3.13%</span> filesystem overhead
                    (formatting &amp; reserved blocks)
                  </p>
                </div>

                {/* After FS */}
                <div className="flex items-center gap-3 rounded-lg bg-muted/40 px-4 py-3">
                  <FolderTreeIcon className="size-5 shrink-0 text-muted-foreground" />
                  <div className="flex-1">
                    <p className="font-medium text-sm">After Filesystem</p>
                    <p className="text-xs text-muted-foreground">Raw × 96.87%</p>
                  </div>
                </div>

                {/* Connector */}
                <div className="ml-7 flex items-start gap-3 py-1.5">
                  <div className="flex flex-col items-center">
                    <div className="h-5 w-px bg-border" />
                  </div>
                  <p className="text-xs text-muted-foreground pt-0.5">
                    <span className="font-medium text-foreground">× RF/EC efficiency</span>{" "}
                    (the fraction of capacity devoted to your data vs. protection overhead)
                  </p>
                </div>

                {/* After RF/EC */}
                <div className="flex items-center gap-3 rounded-lg bg-muted/40 px-4 py-3">
                  <ShieldHalfIcon className="size-5 shrink-0 text-muted-foreground" />
                  <div className="flex-1">
                    <p className="font-medium text-sm">After RF/EC</p>
                    <p className="text-xs text-muted-foreground">After filesystem × policy efficiency</p>
                  </div>
                </div>

                {/* Connector */}
                <div className="ml-7 flex items-start gap-3 py-1.5">
                  <div className="flex flex-col items-center">
                    <div className="h-5 w-px bg-border" />
                  </div>
                  <p className="text-xs text-muted-foreground pt-0.5">
                    <span className="font-medium text-foreground">× 90%</span> stop-write threshold
                    (HyperStore stops accepting writes at 90% disk fill to protect performance)
                  </p>
                </div>

                {/* Net usable */}
                <div className="flex items-center gap-3 rounded-lg border border-brand/30 bg-brand/10 px-4 py-3">
                  <DropletsIcon className="size-5 shrink-0 text-brand" />
                  <div className="flex-1">
                    <p className="font-semibold text-sm">Net Usable (Writable)</p>
                    <p className="text-xs text-muted-foreground">After RF/EC × 90% — this is the number shown in the results panel</p>
                  </div>
                </div>
              </div>
            </div>

            {/* Worked example */}
            <SubHeading>Worked Example</SubHeading>
            <p className="mb-3 text-sm text-muted-foreground">
              9 nodes · 12 drives/node · 16 TB drives · EC Distributed 3DC (5+4):
            </p>
            <div className="overflow-x-auto rounded-xl border">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/40 text-xs text-muted-foreground">
                    <th className="px-4 py-2.5 text-left font-medium">Step</th>
                    <th className="px-4 py-2.5 text-left font-medium">Operation</th>
                    <th className="px-4 py-2.5 text-right font-mono font-medium">Result</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  <tr>
                    <td className="px-4 py-2.5 font-medium">Raw</td>
                    <td className="px-4 py-2.5 text-muted-foreground">9 × 12 × 16 TB → TiB</td>
                    <td className="px-4 py-2.5 text-right font-mono">1,571.6 TiB</td>
                  </tr>
                  <tr>
                    <td className="px-4 py-2.5 font-medium">After filesystem</td>
                    <td className="px-4 py-2.5 text-muted-foreground">× (1 − 3.13%)</td>
                    <td className="px-4 py-2.5 text-right font-mono">1,522.4 TiB</td>
                  </tr>
                  <tr>
                    <td className="px-4 py-2.5 font-medium">After EC (5+4)</td>
                    <td className="px-4 py-2.5 text-muted-foreground">× 5/9 = 55.6% efficiency</td>
                    <td className="px-4 py-2.5 text-right font-mono">845.8 TiB</td>
                  </tr>
                  <tr className="font-semibold">
                    <td className="px-4 py-2.5">Net usable</td>
                    <td className="px-4 py-2.5 text-muted-foreground">× 90% stop-write</td>
                    <td className="px-4 py-2.5 text-right font-mono text-brand">761.2 TiB</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          {/* ── Protection Policies ── */}
          <section id="policies">
            <SectionHeading>Protection Policies</SectionHeading>
            <p className="mb-5 text-sm text-muted-foreground leading-relaxed">
              Cloudian HyperStore supports five protection policies across one to three
              data centers. Policies are filtered automatically to only show options
              compatible with your selected DC count and node count.
            </p>

            <div className="space-y-4">

              {/* RF 1DC */}
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="flex items-center gap-2 text-base">
                    Replication — 1 Data Center
                    <Badge variant="secondary">1 DC</Badge>
                    <Badge variant="outline">Min 3 nodes (RF3)</Badge>
                  </CardTitle>
                </CardHeader>
                <CardContent className="text-sm text-muted-foreground space-y-2">
                  <p>
                    HyperStore stores <strong className="text-foreground">N full copies</strong> of
                    every object, spread across N different nodes within a single data center.
                  </p>
                  <div className="grid grid-cols-2 gap-3 rounded-lg bg-muted/30 p-3 text-xs sm:grid-cols-3">
                    <div>
                      <p className="text-muted-foreground">Efficiency</p>
                      <p className="font-medium text-foreground">1/N (e.g. 33% for RF3)</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Fault tolerance</p>
                      <p className="font-medium text-foreground">Up to N−1 node failures</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Best for</p>
                      <p className="font-medium text-foreground">Simplicity, low-latency reads</p>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* RF 2DC */}
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="flex items-center gap-2 text-base">
                    Replication — 2 Data Centers
                    <Badge variant="secondary">2 DCs</Badge>
                    <Badge variant="outline">Min 3 nodes (RF3)</Badge>
                  </CardTitle>
                </CardHeader>
                <CardContent className="text-sm text-muted-foreground space-y-2">
                  <p>
                    Copies are split across two sites. You specify how many copies
                    go in DC1 and how many in DC2. The cluster can survive the complete
                    loss of either site as long as copies remain in the other.
                  </p>
                  <div className="grid grid-cols-2 gap-3 rounded-lg bg-muted/30 p-3 text-xs sm:grid-cols-3">
                    <div>
                      <p className="text-muted-foreground">Efficiency</p>
                      <p className="font-medium text-foreground">1/(DC1 + DC2 copies)</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Fault tolerance</p>
                      <p className="font-medium text-foreground">Full DC loss (if ≥1 copy in other DC)</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Best for</p>
                      <p className="font-medium text-foreground">Simple DR, 2-site setups</p>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* EC 1DC */}
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="flex items-center gap-2 text-base">
                    Erasure Coding — 1 Data Center
                    <Badge variant="secondary">1 DC</Badge>
                    <Badge variant="outline">Min k+m nodes</Badge>
                  </CardTitle>
                </CardHeader>
                <CardContent className="text-sm text-muted-foreground space-y-2">
                  <p>
                    An object is split into <strong className="text-foreground">k data fragments</strong> plus{" "}
                    <strong className="text-foreground">m parity fragments</strong>, stored across
                    k+m different nodes. Any k fragments can reconstruct the full object.
                    More efficient than replication for large datasets.
                  </p>
                  <div className="grid grid-cols-2 gap-3 rounded-lg bg-muted/30 p-3 text-xs sm:grid-cols-3">
                    <div>
                      <p className="text-muted-foreground">Efficiency</p>
                      <p className="font-medium text-foreground">k/(k+m) — e.g. 67% for 4+2</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Fault tolerance</p>
                      <p className="font-medium text-foreground">Any m node failures</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Best for</p>
                      <p className="font-medium text-foreground">Large capacity, single site</p>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* EC Replicated 2DC */}
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="flex items-center gap-2 flex-wrap text-base">
                    EC Replicated — 2 Data Centers
                    <Badge variant="secondary">2 DCs</Badge>
                    <Badge variant="outline">Min 2×(k+m) nodes</Badge>
                  </CardTitle>
                </CardHeader>
                <CardContent className="text-sm text-muted-foreground space-y-2">
                  <p>
                    A <strong className="text-foreground">complete k+m stripe</strong> is independently
                    maintained in <em>each</em> data center — the full EC scheme runs
                    in DC1, and an identical copy runs in DC2. This gives full DC-level
                    redundancy at the cost of doubling the storage overhead compared to
                    single-site EC.
                  </p>
                  <div className="grid grid-cols-2 gap-3 rounded-lg bg-muted/30 p-3 text-xs sm:grid-cols-3">
                    <div>
                      <p className="text-muted-foreground">Efficiency</p>
                      <p className="font-medium text-foreground">k / (2×(k+m))</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Fault tolerance</p>
                      <p className="font-medium text-foreground">Full DC loss + m node failures</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Best for</p>
                      <p className="font-medium text-foreground">Mission-critical, 2-site EC</p>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* EC Distributed 3DC */}
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="flex items-center gap-2 flex-wrap text-base">
                    EC Distributed — 3 Data Centers
                    <Badge variant="secondary">3 DCs</Badge>
                    <Badge variant="outline">Min 6 nodes</Badge>
                  </CardTitle>
                </CardHeader>
                <CardContent className="text-sm text-muted-foreground space-y-2">
                  <p>
                    The k+m fragments are <strong className="text-foreground">spread evenly across three sites</strong> —
                    no duplication. Losing an entire DC means losing roughly ⅓ of fragments,
                    which stays below the parity count m, so data remains readable.
                    This gives the same efficiency as single-site EC while tolerating a
                    full DC outage.
                  </p>
                  <div className="grid grid-cols-2 gap-3 rounded-lg bg-muted/30 p-3 text-xs sm:grid-cols-3">
                    <div>
                      <p className="text-muted-foreground">Efficiency</p>
                      <p className="font-medium text-foreground">k/(k+m) — same as 1DC EC</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Fault tolerance</p>
                      <p className="font-medium text-foreground">Full DC loss</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Best for</p>
                      <p className="font-medium text-foreground">Geo-distributed, efficient DR</p>
                    </div>
                  </div>
                  <WarnBox>
                    Only the <strong>5+4</strong> and <strong>7+5</strong> schemes are
                    supported for EC Distributed 3DC. These are the only standard
                    Cloudian presets where (k+m) is divisible by 3 and losing one DC's
                    share of fragments does not exceed the parity count.
                  </WarnBox>
                </CardContent>
              </Card>
            </div>

            {/* Quick comparison table */}
            <SubHeading>Quick Comparison</SubHeading>
            <div className="overflow-x-auto rounded-xl border">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/40 text-xs text-muted-foreground">
                    <th className="px-3 py-2.5 text-left font-medium">Policy</th>
                    <th className="px-3 py-2.5 text-center font-medium">DCs</th>
                    <th className="px-3 py-2.5 text-left font-medium">Efficiency</th>
                    <th className="px-3 py-2.5 text-left font-medium">Tolerates</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  <tr>
                    <td className="px-3 py-2.5 font-medium">Replication</td>
                    <td className="px-3 py-2.5 text-center text-muted-foreground">1</td>
                    <td className="px-3 py-2.5 font-mono text-muted-foreground">1/N</td>
                    <td className="px-3 py-2.5 text-muted-foreground">N−1 node failures</td>
                  </tr>
                  <tr>
                    <td className="px-3 py-2.5 font-medium">Replication</td>
                    <td className="px-3 py-2.5 text-center text-muted-foreground">2</td>
                    <td className="px-3 py-2.5 font-mono text-muted-foreground">1/(c₁+c₂)</td>
                    <td className="px-3 py-2.5 text-muted-foreground">Full DC loss</td>
                  </tr>
                  <tr>
                    <td className="px-3 py-2.5 font-medium">EC</td>
                    <td className="px-3 py-2.5 text-center text-muted-foreground">1</td>
                    <td className="px-3 py-2.5 font-mono text-muted-foreground">k/(k+m)</td>
                    <td className="px-3 py-2.5 text-muted-foreground">Any m node failures</td>
                  </tr>
                  <tr>
                    <td className="px-3 py-2.5 font-medium">EC Replicated</td>
                    <td className="px-3 py-2.5 text-center text-muted-foreground">2</td>
                    <td className="px-3 py-2.5 font-mono text-muted-foreground">k/(2(k+m))</td>
                    <td className="px-3 py-2.5 text-muted-foreground">Full DC + m node failures</td>
                  </tr>
                  <tr>
                    <td className="px-3 py-2.5 font-medium">EC Distributed</td>
                    <td className="px-3 py-2.5 text-center text-muted-foreground">3</td>
                    <td className="px-3 py-2.5 font-mono text-muted-foreground">k/(k+m)</td>
                    <td className="px-3 py-2.5 text-muted-foreground">Full DC loss</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          {/* ── EC Schemes ── */}
          <section id="ec-schemes">
            <SectionHeading>Erasure Coding Schemes</SectionHeading>
            <p className="mb-4 text-sm text-muted-foreground leading-relaxed">
              An EC scheme is written as <strong className="text-foreground">k+m</strong>, where:
            </p>
            <ul className="mb-4 ml-4 list-disc space-y-1.5 text-sm text-muted-foreground">
              <li>
                <strong className="text-foreground">k</strong> = number of data fragments
                (the object is split into k pieces)
              </li>
              <li>
                <strong className="text-foreground">m</strong> = number of parity fragments
                (m extra pieces computed from the data for redundancy)
              </li>
              <li>
                Together k+m fragments are stored, one per node. Any k of them are
                sufficient to reconstruct the full object.
              </li>
              <li>
                Storage efficiency = <strong className="text-foreground">k / (k+m)</strong>. Higher
                k relative to m means better efficiency but less fault tolerance.
              </li>
            </ul>
            <InfoBox>
              Cloudian HyperStore requires a minimum of <strong>k ≥ 3</strong> and{" "}
              <strong>m ≥ 2</strong>. The smallest supported scheme is <strong>3+2</strong>{" "}
              (60% efficiency, tolerates 2 node failures).
            </InfoBox>

            <SubHeading>Preset Schemes</SubHeading>
            <div className="overflow-x-auto rounded-xl border">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/40 text-xs text-muted-foreground">
                    <th className="px-4 py-2.5 text-left font-medium">Scheme</th>
                    <th className="px-4 py-2.5 text-right font-medium">Efficiency</th>
                    <th className="px-4 py-2.5 text-right font-medium">Min nodes</th>
                    <th className="px-4 py-2.5 text-right font-medium">Fault tolerance</th>
                    <th className="px-4 py-2.5 text-right font-medium">3DC distributed</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {[
                    { scheme: "3+2", k: 3, m: 2 },
                    { scheme: "4+2", k: 4, m: 2 },
                    { scheme: "5+2", k: 5, m: 2 },
                    { scheme: "5+4", k: 5, m: 4 },
                    { scheme: "6+2", k: 6, m: 2 },
                    { scheme: "6+3", k: 6, m: 3 },
                    { scheme: "7+5", k: 7, m: 5 },
                    { scheme: "8+2", k: 8, m: 2 },
                    { scheme: "8+4", k: 8, m: 4 },
                    { scheme: "9+3", k: 9, m: 3 },
                    { scheme: "10+2", k: 10, m: 2 },
                    { scheme: "10+4", k: 10, m: 4 },
                    { scheme: "12+4", k: 12, m: 4 },
                  ].map(({ scheme, k, m }) => {
                    const isDistributed =
                      (k + m) % 3 === 0 && k < 2 * m;
                    return (
                      <tr key={scheme} className={isDistributed ? "bg-brand/5" : ""}>
                        <td className="px-4 py-2.5 font-mono font-medium">{scheme}</td>
                        <td className="px-4 py-2.5 text-right text-muted-foreground">
                          {Math.round((k / (k + m)) * 100)}%
                        </td>
                        <td className="px-4 py-2.5 text-right text-muted-foreground">
                          {k + m}
                        </td>
                        <td className="px-4 py-2.5 text-right text-muted-foreground">
                          {m} node{m !== 1 ? "s" : ""}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          {isDistributed ? (
                            <span className="text-brand font-medium">✓ Yes</span>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              Rows highlighted in green are valid for EC Distributed 3DC. Custom k+m values
              can be entered in the calculator for advanced use cases.
            </p>
          </section>

          {/* ── Save & Share ── */}
          <section id="save-share">
            <SectionHeading>Saving &amp; Sharing</SectionHeading>
            <p className="mb-4 text-sm text-muted-foreground leading-relaxed">
              Saving a configuration generates a permanent link plus two 6-digit codes.
              These codes are shown <strong className="text-foreground">once only</strong> — copy
              them before closing the dialog.
            </p>

            <div className="grid gap-4 sm:grid-cols-3">
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="flex items-center gap-2 text-sm">
                    <Link2Icon className="size-4 text-muted-foreground" />
                    Shareable Link
                  </CardTitle>
                </CardHeader>
                <CardContent className="text-xs text-muted-foreground">
                  A unique URL for this configuration. Opening it asks for a 6-digit
                  code — share this URL with anyone you want to give access to.
                </CardContent>
              </Card>
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="flex items-center gap-2 text-sm">
                    <LockIcon className="size-4 text-muted-foreground" />
                    Share Code (view)
                  </CardTitle>
                </CardHeader>
                <CardContent className="text-xs text-muted-foreground">
                  A 6-digit read-only code. Recipients who enter this code can view
                  the configuration and results, but cannot edit it.
                </CardContent>
              </Card>
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="flex items-center gap-2 text-sm">
                    <PencilIcon className="size-4 text-muted-foreground" />
                    Edit Code (private)
                  </CardTitle>
                </CardHeader>
                <CardContent className="text-xs text-muted-foreground">
                  A 6-digit edit code. Keep this private — anyone with this code can
                  update the configuration in place at the same URL.
                </CardContent>
              </Card>
            </div>

            <WarnBox>
              <strong>Save your codes.</strong> Once you close the dialog, the share
              code and edit code cannot be retrieved. If you lose the edit code, you
              will need to create a new configuration.
            </WarnBox>

            <SubHeading>Accessing a Saved Configuration</SubHeading>
            <p className="text-sm text-muted-foreground leading-relaxed">
              Anyone who opens the link is prompted for a 6-digit code. Entering the{" "}
              <strong className="text-foreground">share code</strong> shows a read-only view.
              Entering the <strong className="text-foreground">edit code</strong> opens the full
              form pre-filled with the saved values — changes save in place to the same
              link.
            </p>
          </section>

          {/* ── TB vs TiB ── */}
          <section id="units">
            <SectionHeading>TB vs TiB</SectionHeading>
            <p className="mb-4 text-sm text-muted-foreground leading-relaxed">
              Drive manufacturers rate capacity in <strong className="text-foreground">TB (terabytes)</strong>,
              while operating systems often report capacity in{" "}
              <strong className="text-foreground">TiB (tebibytes)</strong>. They are not the same:
            </p>
            <div className="overflow-x-auto rounded-xl border">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/40 text-xs text-muted-foreground">
                    <th className="px-4 py-2.5 text-left font-medium">Unit</th>
                    <th className="px-4 py-2.5 text-left font-medium">Definition</th>
                    <th className="px-4 py-2.5 text-right font-medium">Bytes</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  <tr>
                    <td className="px-4 py-2.5 font-medium">1 TB</td>
                    <td className="px-4 py-2.5 text-muted-foreground">
                      10<sup>12</sup> — decimal, as labeled by drive vendors
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-muted-foreground">
                      1,000,000,000,000
                    </td>
                  </tr>
                  <tr>
                    <td className="px-4 py-2.5 font-medium">1 TiB</td>
                    <td className="px-4 py-2.5 text-muted-foreground">
                      2<sup>40</sup> — binary, as reported by most OSes
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-muted-foreground">
                      1,099,511,627,776
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-sm text-muted-foreground">
              1 TB ≈ 0.909 TiB. A &quot;16 TB&quot; drive actually holds about 14.55 TiB as
              reported by Linux or Windows.
            </p>
            <InfoBox>
              In Quick Sizer, the <strong>Drive size</strong> unit selector sets how
              your input is interpreted. The <strong>TB / TiB toggle</strong> in the
              results panel independently controls how the output numbers are
              displayed — you can enter drives in TB and view results in TiB, or
              vice versa.
            </InfoBox>
          </section>

          {/* Bottom CTA */}
          <div className="flex justify-center pb-4">
            <Link href="/" className={buttonVariants({ size: "lg" })}>Open Quick Sizer</Link>
          </div>

        </div>
      </div>
    </main>
  );
}
