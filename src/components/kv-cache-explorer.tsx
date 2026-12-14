"use client";

import { useEffect, useState } from "react";
import { CircleCheckIcon, RotateCcwIcon, TriangleAlertIcon } from "lucide-react";

import { cn } from "@/lib/utils";
import { PerfDisclaimer } from "@/components/sizer-ui";
import { KvOpsMix } from "@/components/charts/KvOpsMix";
import { KvOpsSweep } from "@/components/charts/KvOpsSweep";
import { KvThroughputSweep } from "@/components/charts/KvThroughputSweep";
import { KvRestoreSweep } from "@/components/charts/KvRestoreSweep";
import {
  BASELINE,
  GPU_PRESETS,
  MEASURED_MAX,
  MODELS,
  MODEL_NAMES,
  RANGE,
  REF_SCORE,
  SWEEPS,
  WARM_RESTORE,
  extrapolations,
  inputToSearch,
  kTok,
  kvWorkload,
  restoreSweep,
  sweep,
  type ChunkSize,
  type KvView,
  type KvInput,
  type ModelName,
  type SweepKey,
  type TensorParallel,
  type Transport,
} from "@/lib/kvcache";

// Colours match the Graphite charts: navy = read / GET, lime = write / PUT, grey = HEAD / recompute.
const C = { read: "var(--viz-navy)", write: "var(--viz-lime)", head: "var(--viz-slate)", recompute: "var(--viz-slate)" };

const nf = (v: number, d: number) => v.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
const gb = (v: number) => nf(v, v >= 100 ? 0 : v >= 10 ? 1 : 2);
const ops = gb;
const secs = (v: number) => `${nf(v, v >= 10 ? 1 : 2)} s`;

const SELECTED = "border-primary bg-primary/[0.06] text-foreground";
const UNSELECTED = "border-border bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground";

// ── small building blocks ──────────────────────────────────────────────────

function Slider({
  label,
  display,
  value,
  range,
  onChange,
  note,
  children,
}: {
  label: string;
  display: string;
  value: number;
  range: { min: number; max: number; step: number };
  onChange: (v: number) => void;
  note?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="flex items-baseline justify-between gap-3">
        <span className="text-[13px] font-medium">{label}</span>
        <span className="whitespace-nowrap text-[13px] font-semibold tabular-nums">{display}</span>
      </span>
      <input
        type="range"
        min={range.min}
        max={range.max}
        step={range.step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-5 w-full cursor-pointer accent-primary"
      />
      {children}
      {note && <span className="text-xs leading-[17px] text-muted-foreground">{note}</span>}
    </label>
  );
}

function Seg<T extends string>({ options, value, onChange, label }: { options: readonly T[]; value: T; onChange: (v: T) => void; label: (v: T) => string }) {
  return (
    <div className="flex gap-0.5 rounded-[9px] bg-muted p-[3px]">
      {options.map((o) => (
        <button
          key={o}
          type="button"
          aria-pressed={value === o}
          onClick={() => onChange(o)}
          className={cn(
            "h-[30px] flex-1 whitespace-nowrap rounded-[7px] px-2 text-[12.5px] font-semibold transition-colors",
            value === o ? "bg-card text-foreground shadow-[0_1px_2px_rgb(0_0_0/0.08)]" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {label(o)}
        </button>
      ))}
    </div>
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
  sub?: React.ReactNode;
  legend?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section
      className={cn("flex min-w-0 flex-col gap-3.5 rounded-2xl border border-border/80 bg-card px-5 pb-5 pt-4 shadow-[0_1px_2px_rgb(0_0_0/0.04)]", className)}
    >
      <div className="flex flex-col gap-0.5">
        <h3 className="text-[15px] font-semibold">{title}</h3>
        {sub && <p className="text-[13px] leading-[18px] text-muted-foreground">{sub}</p>}
      </div>
      {legend}
      {children}
    </section>
  );
}

function Legend({ items }: { items: { label: string; color: string; value?: string }[] }) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-[12.5px]">
      {items.map((l) => (
        <span key={l.label} className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-[3px]" style={{ background: l.color }} />
          <span className="font-medium">{l.label}</span>
          {l.value && <span className="tabular-nums text-muted-foreground">{l.value}</span>}
        </span>
      ))}
    </div>
  );
}

/** Horizontal bar with an optional reference mark (e.g. the highest rate measured). */
function HBars({ rows, max }: { rows: { name: string; value: number; text: string; color: string; mark?: number }[]; max: number }) {
  return (
    <div className="flex flex-col gap-3">
      {rows.map((r) => (
        <div key={r.name}>
          <div className="mb-1 flex justify-between gap-3 text-[13px]">
            <span className="font-medium">{r.name}</span>
            <span className="whitespace-nowrap tabular-nums text-muted-foreground">{r.text}</span>
          </div>
          <div className="relative h-3.5 rounded-full bg-muted">
            <div
              className="absolute inset-y-0 left-0 rounded-full transition-[width] duration-150"
              style={{ width: `${max ? Math.min(100, (100 * r.value) / max) : 0}%`, background: r.color, minWidth: r.value > 0 ? 3 : 0 }}
            />
            {r.mark != null && (
              <div
                className="absolute -inset-y-1 w-0.5 rounded-full bg-foreground transition-[left] duration-150"
                style={{ left: `${max ? Math.min(100, (100 * r.mark) / max) : 0}%` }}
                title="Highest rate measured"
              />
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

function Tile({ label, value, unit, sub, color }: { label: string; value: string; unit: string; sub: string; color?: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5 rounded-2xl border border-border/80 bg-card px-4 py-3.5 shadow-[0_1px_2px_rgb(0_0_0/0.04)]">
      <div className="flex items-center gap-1.5 truncate text-xs text-muted-foreground">
        {color && <span className="size-2.5 shrink-0 rounded-[3px]" style={{ background: color }} />}
        {label}
      </div>
      <div className="flex items-baseline gap-1.5">
        <span className="text-[24px] font-semibold leading-8 tracking-[-0.02em] tabular-nums">{value}</span>
        <span className="text-[13px] text-muted-foreground">{unit}</span>
      </div>
      <div className="truncate text-xs text-muted-foreground">{sub}</div>
    </div>
  );
}

const HERO_FIELD =
  "h-12 rounded-[11px] border border-white/[0.18] bg-white/[0.08] px-2 text-center text-[24px] font-semibold tracking-[-0.02em] text-white tabular-nums outline-none transition-[border-color,box-shadow] placeholder:text-white/30 focus:border-brand focus:ring-[3px] focus:ring-brand/30 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none";
const HERO_SELECT =
  "h-12 cursor-pointer rounded-[11px] border border-white/[0.18] bg-white/[0.08] pl-3 pr-8 text-[19px] font-semibold tracking-[-0.02em] text-white outline-none transition-[border-color,box-shadow] focus:border-brand focus:ring-[3px] focus:ring-brand/30 [&>option]:text-foreground appearance-none bg-[length:12px] bg-[right_12px_center] bg-no-repeat bg-[url('data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 12 12%22><path d=%22M2 4l4 4 4-4%22 fill=%22none%22 stroke=%22white%22 stroke-width=%221.6%22 stroke-linecap=%22round%22/></svg>')]";

/** Number input that allows any value while typing and clamps to its range on blur. */
function HeroNumber({
  value,
  range,
  onCommit,
  label,
  className,
}: {
  value: number;
  range: { min: number; max: number };
  onCommit: (v: number) => void;
  label: string;
  className?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      type="number"
      inputMode="numeric"
      aria-label={label}
      min={range.min}
      max={range.max}
      value={draft ?? String(value)}
      onChange={(e) => {
        setDraft(e.target.value);
        const n = Number(e.target.value);
        if (e.target.value !== "" && Number.isFinite(n) && n >= range.min && n <= range.max) onCommit(n);
      }}
      onBlur={() => {
        if (draft !== null) {
          const n = Number(draft);
          onCommit(Number.isFinite(n) && draft !== "" ? Math.min(range.max, Math.max(range.min, n)) : value);
        }
        setDraft(null);
      }}
      className={cn(HERO_FIELD, className)}
    />
  );
}

// ── page ────────────────────────────────────────────────────────────────────

const VIEWS: { key: KvView; label: string }[] = [
  { key: "load", label: "Load on HyperStore" },
  { key: "whatif", label: "What if…" },
  { key: "recompute", label: "Is caching worth it?" },
  { key: "figures", label: "All figures" },
];

/** A row of lime-when-selected chips on the dark hero. */
function HeroChips<T extends number>({
  label,
  options,
  value,
  onPick,
  format,
}: {
  label: string;
  options: readonly T[];
  value: number;
  onPick: (v: T) => void;
  format: (v: T) => string;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={label}>
      <span className="mr-0.5 w-[52px] whitespace-nowrap text-xs text-white/55">{label}</span>
      {options.map((o) => (
        <button
          key={o}
          type="button"
          aria-pressed={value === o}
          onClick={() => onPick(o)}
          className={cn(
            "h-7 whitespace-nowrap rounded-full border px-3 text-xs font-semibold transition-colors",
            value === o ? "border-brand bg-brand text-brand-foreground" : "border-white/20 text-white/80 hover:border-brand hover:text-white"
          )}
        >
          {format(o)}
        </button>
      ))}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <div className="truncate text-xs text-muted-foreground">{label}</div>
      <div className="mt-0.5 truncate text-[13px] font-semibold tabular-nums">{value}</div>
    </div>
  );
}

function Callout({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return (
    <div
      role="status"
      className={cn(
        "flex gap-2.5 rounded-xl border px-3.5 py-2.5 text-[13px] leading-[18px] text-ink-soft",
        ok ? "border-brand/50 bg-brand/[0.1]" : "border-amber-500/40 bg-amber-500/[0.08]"
      )}
    >
      {ok ? (
        <CircleCheckIcon className="mt-0.5 size-3.5 shrink-0 text-brand-ink" />
      ) : (
        <TriangleAlertIcon className="mt-0.5 size-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
      )}
      <span>{children}</span>
    </div>
  );
}

export function KvCacheExplorer({ initial, initialSweep, initialView }: { initial: KvInput; initialSweep: SweepKey; initialView: KvView }) {
  const [p, setP] = useState<KvInput>(initial);
  const [sweepKey, setSweepKey] = useState<SweepKey>(initialSweep);
  const [view, setView] = useState<KvView>(initialView);
  const [metric, setMetric] = useState<"gb" | "ops">("gb");
  const set = (patch: Partial<KvInput>) => setP((prev) => ({ ...prev, ...patch }));

  // Keep the settings in the URL so a link reopens this exact deployment and view.
  useEffect(() => {
    const search = inputToSearch(p, sweepKey, view);
    window.history.replaceState(null, "", search ? `/kvcache?${search}` : "/kvcache");
  }, [p, sweepKey, view]);

  const r = kvWorkload(p);
  const m = MODELS[p.model];
  const ext = extrapolations(p, r);
  const rc = kvWorkload({ ...p, R: p.rr }); // recompute comparison at the chosen restore rate
  const r0 = kvWorkload({ ...p, hit: 0, sync: false }); // every prompt recomputed
  const sw = sweep(p, sweepKey);
  const rs = restoreSweep(p);
  const cfg = SWEEPS[sweepKey];
  const gpu = GPU_PRESETS.find((g) => g.score === p.score);
  const ratio = r.tRec / rc.tRes;
  const rg = r.rd / p.gpus;
  const wg = r.wr / p.gpus;
  const isBaseline = inputToSearch(p, "hit", "load") === "";
  const breakEven = isFinite(r.rBreak)
    ? ` Break-even: HyperStore must deliver more than ${nf(r.rBreak, 2)} GB/s per GPU.`
    : " No restore rate is fast enough at these settings.";

  // ── hero: the deployment in one sentence, and what HyperStore has to handle ──
  const hero = (
    <section className="relative grid items-center gap-6 overflow-hidden rounded-[18px] bg-hero px-5 py-[22px] text-white sm:px-[30px] lg:grid-cols-[minmax(0,1fr)_auto] lg:gap-8">
      <div aria-hidden className="pointer-events-none absolute -right-[60px] -top-[90px] size-80 rounded-full bg-brand/[0.14] blur-[40px]" />
      <div className="relative flex min-w-0 flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2.5 text-xl font-semibold tracking-[-0.02em]">
          <span className="text-white/40">I run</span>
          <HeroNumber label="Number of GPUs" value={p.gpus} range={RANGE.gpus} onCommit={(v) => set({ gpus: Math.round(v) })} className="w-[76px]" />
          <select
            aria-label="GPU"
            value={gpu ? String(gpu.score) : "custom"}
            onChange={(e) => e.target.value !== "custom" && set({ score: Number(e.target.value) })}
            className={HERO_SELECT}
          >
            {GPU_PRESETS.map((g) => (
              <option key={g.name} value={g.score}>
                {g.name}
                {g.note === "estimate" ? " (estimate)" : ""}
              </option>
            ))}
            {!gpu && <option value="custom">Custom GPU ({nf(p.score, 0)})</option>}
          </select>
          <span>GPUs serving</span>
          <select
            aria-label="Model"
            value={p.model}
            onChange={(e) => set({ model: e.target.value as ModelName, tp: MODELS[e.target.value as ModelName].tp })}
            className={HERO_SELECT}
          >
            {MODEL_NAMES.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 text-xl font-semibold tracking-[-0.02em]">
          <span className="text-white/40">with</span>
          <HeroNumber label="Prompt length in tokens" value={p.L} range={RANGE.L} onCommit={(v) => set({ L: Math.round(v) })} className="w-[112px]" />
          <span>token prompts and</span>
          <HeroNumber label="Cache hit rate, percent" value={p.hit} range={RANGE.hit} onCommit={(v) => set({ hit: Math.round(v) })} className="w-[72px]" />
          <span>% cache hits</span>
        </div>
        <div className="flex flex-col gap-2 pt-0.5">
          <HeroChips label="Prompt" options={[8192, 16384, 32768, 65536, 131072] as const} value={p.L} onPick={(L) => set({ L })} format={kTok} />
          <HeroChips label="Hits" options={[0, 50, 80, 95] as const} value={p.hit} onPick={(hit) => set({ hit })} format={(v) => `${v}%`} />
        </div>
        <p className="text-xs leading-[17px] text-white/55">
          Cache hits: the share of each prompt already saved in HyperStore, so it is read back instead of computed again on the GPU.
        </p>
      </div>
      <div className="relative flex min-w-0 flex-col gap-1 lg:min-w-[250px] lg:items-end lg:text-right">
        <div className="text-xs text-white/65">HyperStore has to handle</div>
        <div className="whitespace-nowrap text-[40px] font-semibold leading-[48px] tracking-[-0.035em] tabular-nums sm:text-[44px]">
          {ops(r.tot)}
          <span className="ml-1.5 text-[18px] font-medium text-white/60">S3 requests/s</span>
        </div>
        <div className="flex flex-wrap gap-x-3 gap-y-1 text-[13px] font-semibold tabular-nums lg:justify-end">
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-white" />
            Read {gb(r.rd)} GB/s
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-brand" />
            Write {gb(r.wr)} GB/s
          </span>
        </div>
        <span
          className={cn(
            "mt-2 inline-flex h-7 w-fit items-center gap-1.5 rounded-full px-3 text-xs font-semibold",
            ext.length ? "bg-amber-400/20 text-amber-200" : "bg-brand/20 text-brand"
          )}
          title={ext.length ? `Not measured: ${ext.join("; ")}` : "Request rate was within 4% of measurement for most closed-loop settings like this one."}
        >
          {ext.length ? <TriangleAlertIcon className="size-3.5" /> : <CircleCheckIcon className="size-3.5" />}
          {ext.length ? "Extrapolated estimate" : "Within the tested range"}
        </span>
      </div>
    </section>
  );

  // ── settings: everything the sentence doesn't cover ──────────────────────
  const settings = (
    <aside className="flex flex-col gap-[18px] rounded-2xl border border-border/80 bg-card px-5 pb-5 pt-4 shadow-[0_1px_2px_rgb(0_0_0/0.04)] lg:sticky lg:top-[84px] lg:max-h-[calc(100vh-100px)] lg:overflow-y-auto">
      <div className="flex items-center justify-between">
        <h2 className="text-[15px] font-semibold">More options</h2>
        <button
          type="button"
          onClick={() => setP(BASELINE)}
          disabled={isBaseline}
          className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground disabled:pointer-events-none disabled:opacity-40"
          title="Reset every setting to the Boston baseline"
        >
          <RotateCcwIcon className="size-3" />
          Reset
        </button>
      </div>

      <p className="-mt-2 text-xs leading-[17px] text-muted-foreground">Optional. The defaults match the setup tested at the Boston lab.</p>
      <div className="flex flex-col gap-1.5">
        <span className="text-[13px] font-medium">Network to HyperStore</span>
        <Seg options={["RDMA", "TCP"] as const} value={p.tr} onChange={(tr: Transport) => set({ tr, rr: WARM_RESTORE[tr] })} label={(v) => `S3 over ${v}`} />
      </div>
      <Slider label="Output length" display={`${nf(p.out, 0)} tokens`} value={p.out} range={RANGE.out} onChange={(v) => set({ out: v })} note="Tokens generated per request." />
      <Slider
        label="Requests in flight per GPU"
        display={nf(p.n, 1)}
        value={p.n}
        range={RANGE.n}
        onChange={(v) => set({ n: v })}
        note={
          r.cap && r.nUsed < p.n
            ? `Held to ${nf(r.nUsed, 2)}: that is all the KV memory of the tested GPU fits at this prompt length.`
            : "How hard each GPU is driven. Gains flatten above 4."
        }
      />

      <details className="group border-t border-border pt-3.5">
        <summary className="flex cursor-pointer list-none items-center gap-1.5 text-[13px] font-semibold marker:hidden">
          <span className="inline-block transition-transform group-open:rotate-90">›</span>
          Advanced settings
        </summary>
        <div className="mt-3.5 flex flex-col gap-4">
          <Slider
            label="GPU benchmark score"
            display={`${nf(p.score, 0)} tok/s`}
            value={p.score}
            range={RANGE.score}
            onChange={(v) => set({ score: v })}
            note={`MLPerf Llama 2 70B Offline, tokens/s for one GPU: ${nf(r.g, 2)}× the RTX PRO 6000 tested at Boston. Drag for a GPU not in the list.`}
          />
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1.5">
              <span className="text-[13px] font-medium">GPUs per model copy</span>
              <select
                value={p.tp}
                onChange={(e) => set({ tp: Number(e.target.value) as TensorParallel })}
                className="h-9 rounded-[9px] border border-border bg-card px-2.5 text-[13px] outline-none focus:border-brand focus:ring-[3px] focus:ring-brand/30"
              >
                {[1, 2, 4, 8].map((v) => (
                  <option key={v} value={v}>
                    {v} (TP{v})
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-[13px] font-medium">Chunk size</span>
              <select
                value={p.chunk}
                onChange={(e) => set({ chunk: Number(e.target.value) as ChunkSize })}
                className="h-9 rounded-[9px] border border-border bg-card px-2.5 text-[13px] outline-none focus:border-brand focus:ring-[3px] focus:ring-brand/30"
              >
                {[64, 128, 256, 512, 1024].map((v) => (
                  <option key={v} value={v}>
                    {nf(v, 0)} tokens
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-[13px] font-medium">KV precision</span>
            <Seg
              options={["bf16", "fp8"] as const}
              value={p.fp8 ? "fp8" : "bf16"}
              onChange={(v) => set({ fp8: v === "fp8" })}
              label={(v) => (v === "fp8" ? "FP8 (half the bytes)" : "BF16")}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-[13px] font-medium">Writes to HyperStore</span>
            <Seg
              options={["async", "sync"] as const}
              value={p.sync ? "sync" : "async"}
              onChange={(v) => set({ sync: v === "sync" })}
              label={(v) => (v === "sync" ? "Synchronous" : "Asynchronous")}
            />
          </div>
          <Slider
            label="Restore rate from HyperStore"
            display={`${nf(p.rr, 2)} GB/s per GPU`}
            value={p.rr}
            range={RANGE.rr}
            onChange={(v) => set({ rr: v })}
            note={`Only changes "Cache vs recompute". Measured warm: ${nf(WARM_RESTORE[p.tr], 2)} over ${p.tr}; cold disk reads at Boston were about 0.6.`}
          />
        </div>
      </details>
    </aside>
  );

  // ── tab: HyperStore load ─────────────────────────────────────────────────
  const loadView = (
    <>
      <p className="px-0.5 text-[15px] leading-6">
        Your {p.gpus} {gpu ? gpu.name : "custom"} GPU{p.gpus === 1 ? "" : "s"} will send HyperStore about{" "}
        <strong className="font-semibold">{ops(r.tot)} S3 requests a second</strong>, reading{" "}
        <strong className="font-semibold">{gb(r.rd)} GB/s</strong> of saved prompts and writing{" "}
        <strong className="font-semibold">{gb(r.wr)} GB/s</strong> of new ones.
      </p>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Tile label="S3 requests per second" value={ops(r.tot)} unit="/s" sub={`${nf(r.tot / p.gpus, 1)} per GPU`} />
        <Tile label="Read from HyperStore" color={C.read} value={gb(r.rd)} unit="GB/s" sub={`${nf(rg, 2)} per GPU`} />
        <Tile label="Written to HyperStore" color={C.write} value={gb(r.wr)} unit="GB/s" sub={`${nf(wg, 2)} per GPU · peak ${gb(r.wpk)}`} />
        <Tile label="S3 requests open at once" value={nf(r.ifm, r.ifm >= 10 ? 0 : 1)} unit="mean" sub={`${nf(r.ifm / p.gpus, 1)} per GPU, max 16`} />
      </div>
      <div className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-2xl bg-muted/60 px-4 py-3 sm:grid-cols-4">
        <Stat label="Inference requests" value={`${nf(r.Q, r.Q >= 10 ? 1 : 2)} req/s`} />
        <Stat label="Object size" value={`${nf(r.obj, r.obj % 1 ? 2 : 0)} MiB`} />
        <Stat label="KV cache per request" value={`${nf(r.gbr, 1)} GB · ${nf(r.objs, 0)} objects`} />
        <Stat label="Read burst per server" value={r.burst ? `up to ${gb(r.burst)} GB/s` : "none"} />
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Panel title="S3 requests by operation" sub="The mix HyperStore sees, per second.">
          <KvOpsMix
            data={[
              { name: "GET", rate: r.get },
              { name: "PUT", rate: r.put },
              { name: "HEAD", rate: r.head },
            ]}
            formatValue={ops}
            style={{ "--gr-donut": "112px" } as React.CSSProperties}
          />
        </Panel>
        <Panel title="Throughput per GPU" sub="Against the highest per-GPU rate measured at Boston (the black mark).">
          <HBars
            max={Math.max(rg, wg, MEASURED_MAX.read) * 1.08}
            rows={[
              { name: "Read (GET)", value: rg, mark: MEASURED_MAX.read, color: C.read, text: `${nf(rg, 2)} GB/s · max measured 2.0` },
              { name: "Write (PUT)", value: wg, mark: MEASURED_MAX.write, color: C.write, text: `${nf(wg, 2)} GB/s · max measured 0.46` },
            ]}
          />
        </Panel>
      </div>
    </>
  );

  // ── tab: what if ─────────────────────────────────────────────────────────
  const whatIfView = (
    <Panel
      title={`What if the ${cfg.name} changes?`}
      sub={`Everything else stays as set. The dashed line is where you are now (${cfg.fmt(p[sweepKey])}).`}
      legend={
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap gap-1" role="group" aria-label="Input to change">
            {(Object.keys(SWEEPS) as SweepKey[]).map((k) => (
              <button
                key={k}
                type="button"
                aria-pressed={sweepKey === k}
                onClick={() => setSweepKey(k)}
                className={cn("h-8 whitespace-nowrap rounded-full border-[1.5px] px-3 text-[12.5px] font-semibold transition-colors", sweepKey === k ? SELECTED : UNSELECTED)}
              >
                {SWEEPS[k].label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            {metric === "gb" ? (
              <Legend
                items={[
                  { label: "Read", color: C.read, value: `${gb(r.rd)} GB/s` },
                  { label: "Write", color: C.write, value: `${gb(r.wr)} GB/s` },
                ]}
              />
            ) : (
              <Legend
                items={[
                  { label: "GET", color: C.read, value: `${ops(r.get)} /s` },
                  { label: "PUT", color: C.write, value: `${ops(r.put)} /s` },
                  { label: "HEAD", color: C.head, value: `${ops(r.head)} /s` },
                ]}
              />
            )}
            <div className="w-[220px]">
              <Seg options={["gb", "ops"] as const} value={metric} onChange={setMetric} label={(v) => (v === "gb" ? "Throughput" : "S3 requests")} />
            </div>
          </div>
        </div>
      }
    >
      {metric === "gb" ? (
        <KvThroughputSweep data={sw.points.map((pt) => ({ label: pt.label, Read: pt.r.rd, Write: pt.r.wr }))} marker={sw.marker} formatValue={gb} />
      ) : (
        <KvOpsSweep
          data={sw.points.map((pt) => ({ label: pt.label, GET: pt.r.get, PUT: pt.r.put, HEAD: pt.r.head }))}
          marker={sw.marker}
          formatValue={ops}
        />
      )}
    </Panel>
  );

  // ── tab: cache vs recompute ──────────────────────────────────────────────
  const recomputeView = (
    <>
      <Callout ok={ratio >= 1.5}>
        {ratio >= 1.5 ? (
          <>
            <strong className="font-semibold">Restoring from HyperStore is {nf(ratio, 1)}× faster</strong> than recomputing the prompt, and serves{" "}
            {nf(rc.Q / r0.Q, 2)}× the requests per second.
          </>
        ) : ratio >= 1 ? (
          <>
            <strong className="font-semibold">Close to break-even.</strong> Restore is only {nf(ratio, 2)}× faster than recompute.
          </>
        ) : (
          <>
            <strong className="font-semibold">Restore is slower than recompute</strong> at these settings ({nf(1 / ratio, 2)}× the time).
          </>
        )}
        {breakEven}
      </Callout>
      <div className="grid gap-4 md:grid-cols-2">
        <Panel title="Time to get one prompt ready" sub={`One model copy, ${nf(p.L, 0)}-token prompt, restore at ${nf(p.rr, 2)} GB/s per GPU.`}>
          <HBars
            max={Math.max(r.tRec, rc.tRes)}
            rows={[
              { name: "Recompute on the GPU", value: r.tRec, color: C.recompute, text: secs(r.tRec) },
              { name: "Restore from HyperStore", value: rc.tRes, color: C.read, text: secs(rc.tRes) },
            ]}
          />
        </Panel>
        <Panel title="Inference requests per second" sub="Same GPUs, with and without prompts reused from HyperStore.">
          <HBars
            max={Math.max(rc.Q, r0.Q)}
            rows={[
              { name: "Recomputing every prompt", value: r0.Q, color: C.recompute, text: `${nf(r0.Q, 2)} req/s` },
              { name: `With KV cache at ${p.hit}% hits`, value: rc.Q, color: C.read, text: `${nf(rc.Q, 2)} req/s` },
            ]}
          />
        </Panel>
      </div>
      <Panel
        title="Restore against recompute by prompt length"
        sub="Seconds for one model copy, without queueing; the dashed line is your prompt length. Measured time to first token at the Boston baseline, queueing included, was 1.3 to 1.9 s for a hit and 9.6 to 10.3 s for a miss."
        legend={
          <Legend
            items={[
              { label: "Recompute", color: C.recompute, value: secs(r.tRec) },
              { label: "Restore", color: C.read, value: secs(rc.tRes) },
            ]}
          />
        }
      >
        <KvRestoreSweep
          data={rs.points.map((pt) => ({ label: kTok(pt.L), Recompute: pt.tRec, Restore: pt.tRes }))}
          marker={rs.marker}
          formatValue={(v) => nf(v, 2)}
        />
      </Panel>
    </>
  );

  // ── tab: all figures ─────────────────────────────────────────────────────
  const tableRows: [string, string][] = [
    ["Inference requests per second", `${nf(r.Q, 2)} (${nf(r.q, 3)} per GPU)`],
    ["KV cache per request", `${nf(r.gbr, 2)} GB`],
    ["Object size", `${nf(r.obj, 2)} MiB`],
    ["Objects per request", nf(r.objs, 0)],
    ["GET requests per second", ops(r.get)],
    ["PUT requests per second", ops(r.put)],
    ["HEAD requests per second", ops(r.head)],
    ["S3 requests per second, all operations", `${ops(r.tot)} (${nf(r.tot / p.gpus, 1)} per GPU)`],
    ["Read throughput, mean", `${gb(r.rd)} GB/s (${nf(rg, 2)} per GPU)`],
    ["Write throughput, mean", `${gb(r.wr)} GB/s (${nf(wg, 2)} per GPU)`],
    ["Write throughput, one-second peak", `${gb(r.wpk)} GB/s`],
    ["Recompute a prompt on the GPU, one model copy", secs(r.tRec)],
    [`Restore a prompt from HyperStore, one model copy, at ${nf(p.rr, 2)} GB/s per GPU`, secs(rc.tRes)],
    ["Restore rate at which restore and recompute take the same time", isFinite(r.rBreak) ? `${nf(r.rBreak, 2)} GB/s per GPU` : "none"],
    ["Inference requests per second if every prompt is recomputed", nf(r0.Q, 2)],
    ["S3 requests in flight, mean", `${nf(r.ifm, 1)} (${nf(r.ifm / p.gpus, 1)} per GPU)`],
    ["S3 requests in flight, maximum", `${nf(r.if99, 0)} (16 per GPU)`],
    ["Read burst over one second, measured per GPU server, not per GPU", r.burst ? `up to ${gb(r.burst)} GB/s` : "none"],
  ];
  const figuresView = (
    <>
      <section className="rounded-2xl border border-border/80 bg-card px-5 py-2 shadow-[0_1px_2px_rgb(0_0_0/0.04)]">
        <dl className="divide-y divide-border/70 text-[13px]">
          {tableRows.map(([k, v]) => (
            <div key={k} className="grid gap-x-4 gap-y-0.5 py-2 sm:grid-cols-[minmax(0,1fr)_auto]">
              <dt className="text-muted-foreground">{k}</dt>
              <dd className="font-semibold tabular-nums sm:text-right">{v}</dd>
            </div>
          ))}
        </dl>
      </section>
      <div className="flex flex-col gap-2 px-0.5 text-xs leading-5 text-muted-foreground">
        <p>
          <strong className="font-semibold text-foreground">Where the numbers come from.</strong> The KV-cache sizer v2 model (13 Dec 2026), fitted to the
          W-programme runs at the Boston lab: one six-GPU server, HyperStore 8.2.6.6, LMCache 0.5.5. Within the tested range, the request rate was within 4% of
          measurement for most closed-loop settings. HyperStore node, capacity, page-cache and disk figures are left out on purpose.
        </p>
        <p>
          <strong className="font-semibold text-foreground">KV cache against recompute.</strong> Restore time uses the restore rate under Advanced, which
          starts at the warm rate measured at Boston. Lower it to see slower storage. Reads that came cold from disk at Boston were slower than recompute. The
          slider changes this comparison only: the load figures stay at what the GPUs would ask for.
        </p>
        <p>
          <strong className="font-semibold text-foreground">GPU benchmark score.</strong> MLPerf Inference, Llama 2 70B, Offline scenario, in tokens per second
          for one GPU (each published system result divided by its GPU count, which is not an official MLPerf metric). RTX PRO 6000 Blackwell Server Edition
          3,725 (v6.1, 8 GPUs, 29,797); B200 12,650 (v5.1, 8 GPUs, 101,246); B300 14,150 (v6.1, 8 GPUs, 113,101). Rubin has no Llama 2 70B result yet: 29,000
          is an estimate from its DeepSeek-R1 preview result, about twice a B300 per GPU.
        </p>
        <p>
          <strong className="font-semibold text-foreground">How the score is used.</strong> Every measurement here was taken on the RTX PRO 6000 (score{" "}
          {nf(REF_SCORE, 0)}). For another GPU, the GPU&apos;s own time for each request (prefill and decode) is divided by its score relative to that; the
          time spent fetching KV cache from HyperStore is left as measured. Bytes and objects per request do not depend on the GPU. The Offline score rewards
          large batches. Under latency limits the gap between the RTX PRO 6000 and the HGX-class GPUs is wider, so for B200, B300 and Rubin read the result as a
          lower bound. The limit on requests in flight at long prompts is that of the 96 GB tested card
          {m.kv ? "" : " (no limit is modelled for this model)"}.
        </p>
      </div>
    </>
  );

  return (
    <div className="flex flex-col gap-6">
      {hero}
      <PerfDisclaimer className="-mt-2" />

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_290px]">
        <div className="flex min-w-0 flex-col gap-4">
          {ext.length > 0 && (
            <Callout ok={false}>
              <strong className="font-semibold">Extrapolated.</strong> Not measured at Boston: {ext.join("; ")}. Treat the rates as estimates.
            </Callout>
          )}

          <div role="tablist" aria-label="Results" className="grid grid-cols-2 gap-0.5 rounded-xl bg-muted p-1 sm:flex">
            {VIEWS.map((v) => (
              <button
                key={v.key}
                type="button"
                role="tab"
                aria-selected={view === v.key}
                onClick={() => setView(v.key)}
                className={cn(
                  "h-9 flex-1 whitespace-nowrap rounded-[9px] px-3 text-[13px] font-semibold transition-colors",
                  view === v.key ? "bg-card text-foreground shadow-[0_1px_2px_rgb(0_0_0/0.08)]" : "text-muted-foreground hover:text-foreground"
                )}
              >
                {v.label}
              </button>
            ))}
          </div>

          <div role="tabpanel" className="flex min-w-0 flex-col gap-4">
            {view === "load" && loadView}
            {view === "whatif" && whatIfView}
            {view === "recompute" && recomputeView}
            {view === "figures" && figuresView}
          </div>
        </div>

        {settings}
      </div>
    </div>
  );
}
