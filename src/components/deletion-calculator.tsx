"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronDownIcon, RotateCcwIcon, TriangleAlertIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { NumberField, PlainSummary } from "@/components/sizer-ui";
import { Term } from "@/components/term";
import {
  chunksPerObject,
  countWords,
  dailyDeletes,
  DATA_BYTES,
  DEFAULT_DELETION_QUERY,
  deletesPerSecond,
  deletionQueryToSearch,
  fragmentsPerObject,
  HW_SHARE_AT_FULL,
  minNodesFor,
  nodesNeeded,
  objectsDeletable,
  objectsToDelete,
  pct,
  piecesPerChunk,
  PRIORITIES,
  protectionLabel,
  shapeOf,
  type DataUnit,
  type DeletionMode,
  type DeletionQuery,
  type ObjectUnit,
} from "@/lib/deletion";

const OBJECT_PRESETS: { label: string; size: number; unit: ObjectUnit; hint: string }[] = [
  { label: "Backups", size: 64, unit: "MB", hint: "Backup software usually writes large objects, often 4–64 MB or more" },
  { label: "Documents", size: 512, unit: "KB", hint: "Office files, PDFs and similar" },
  { label: "Media", size: 1, unit: "GB", hint: "Video and other large media files" },
  { label: "Small objects", size: 64, unit: "KB", hint: "Logs, thumbnails, IoT readings" },
];

const EC_SCHEMES: [number, number][] = [
  [4, 2],
  [6, 3],
  [8, 3],
  [9, 3],
  [12, 4],
];

/** Decimal or binary units, whichever reads best. */
function fmtData(bytes: number, binary: boolean): string {
  if (!Number.isFinite(bytes)) return "∞";
  const units: DataUnit[] = binary ? ["TiB", "PiB"] : ["TB", "PB"];
  const [small, big] = units;
  if (bytes >= DATA_BYTES[big]) return `${trim(bytes / DATA_BYTES[big])} ${big}`;
  if (bytes >= DATA_BYTES[small] * 0.1) return `${trim(bytes / DATA_BYTES[small])} ${small}`;
  const g = binary ? 1024 ** 3 : 1e9;
  return `${trim(bytes / g)} ${binary ? "GiB" : "GB"}`;
}

function trim(v: number): string {
  if (v >= 100) return Math.round(v).toLocaleString("en-US");
  return v.toFixed(v >= 10 ? 1 : 2).replace(/\.?0+$/, "");
}

/** "about 2,898 pieces a second", or "under one piece a second" for tiny workloads. */
function perSecond(v: number, capital = false): string {
  const text = !Number.isFinite(v) ? "an unlimited number of pieces a second" : v < 1 ? "under one piece a second" : `about ${countWords(Math.ceil(v))} ${Math.ceil(v) === 1 ? "piece" : "pieces"} a second`;
  return capital ? text[0].toUpperCase() + text.slice(1) : text;
}

function chip(on: boolean, dark = false) {
  return dark
    ? cn(
        "h-7 whitespace-nowrap rounded-full border px-3 text-xs font-semibold transition-colors",
        on ? "border-brand bg-brand/20 text-white" : "border-white/20 text-white/75 hover:border-brand hover:text-white"
      )
    : cn(
        "h-8 whitespace-nowrap rounded-[9px] border-[1.5px] px-2.5 text-xs font-semibold tabular-nums transition-colors",
        on ? "border-primary bg-primary/[0.06] text-foreground" : "border-border bg-card text-muted-foreground hover:border-primary/40"
      );
}

function PriorityPicker({ value, onChange, dark, label }: { value: number; onChange: (p: number) => void; dark?: boolean; label: string }) {
  return (
    <div className="flex flex-wrap gap-1" role="group" aria-label={label}>
      {PRIORITIES.map((p) => (
        <button key={p} type="button" aria-pressed={value === p} onClick={() => onChange(p)} className={chip(value === p, dark)}>
          {pct(p)}
        </button>
      ))}
    </div>
  );
}

const darkSmall =
  "h-9 rounded-[9px] border-white/[0.18] bg-white/[0.08] px-3 text-base font-semibold text-white shadow-none placeholder:text-white/35 focus:border-brand focus:ring-brand/30";
const heroField =
  "h-[60px] w-[120px] rounded-[14px] border-white/[0.18] bg-white/[0.08] px-4 text-[32px] font-semibold tracking-[-0.03em] text-white shadow-none placeholder:text-white/30 focus:border-brand focus:ring-brand/30 sm:w-[140px]";

function DarkUnits<T extends string>({ options, value, onChange, label }: { options: readonly T[]; value: T; onChange: (v: T) => void; label: string }) {
  return (
    <div className="flex gap-0.5 rounded-[9px] border border-white/[0.12] bg-white/[0.08] p-0.5" role="group" aria-label={label}>
      {options.map((u) => (
        <button
          key={u}
          type="button"
          aria-pressed={value === u}
          onClick={() => onChange(u)}
          className={cn("h-7 rounded-[7px] px-2.5 text-xs font-semibold transition-colors", value === u ? "bg-brand text-brand-foreground" : "text-white/75 hover:text-white")}
        >
          {u}
        </button>
      ))}
    </div>
  );
}

export function DeletionCalculator({ initial }: { initial: DeletionQuery }) {
  const [q, setQ] = useState<DeletionQuery>(initial);
  const [advanced, setAdvanced] = useState(initial.chunkMB !== DEFAULT_DELETION_QUERY.chunkMB || initial.rate !== DEFAULT_DELETION_QUERY.rate);
  const update = (patch: Partial<DeletionQuery>) => setQ((prev) => ({ ...prev, ...patch }));

  useEffect(() => {
    const search = deletionQueryToSearch(q);
    window.history.replaceState(null, "", search ? `/deletion?${search}` : "/deletion");
  }, [q]);

  const shape = useMemo(() => shapeOf(q), [q]);
  const binary = q.dataUnit === "TiB" || q.dataUnit === "PiB";
  const chunks = chunksPerObject(shape.objBytes, q.chunkMB);
  const pieces = piecesPerChunk(shape.protection);
  const frags = fragmentsPerObject(shape.objBytes, shape.protection, q.chunkMB);
  const objLabel = `${trim(q.objSize)} ${q.objUnit}`;
  const protWords = protectionLabel(shape.protection);
  const invalid = q.objSize <= 0 || (q.protection === "ec" ? q.k < 1 || q.m < 1 : q.copies < 1);

  // ── what N nodes can delete per day ──
  const hoursTotal = q.quietHours + q.busyHours;
  const day = useMemo(
    () =>
      dailyDeletes(shape, q.nodes, [
        { hours: q.quietHours, priority: q.quietPriority },
        { hours: q.busyHours, priority: q.busyPriority },
      ]),
    [shape, q.nodes, q.quietHours, q.quietPriority, q.busyHours, q.busyPriority]
  );
  const belowMin = q.nodes > 0 && q.nodes < minNodesFor(shape.protection);

  // ── nodes needed for an amount ──
  const objects = objectsToDelete(q);
  const need = useMemo(() => PRIORITIES.map((p) => nodesNeeded(shape, objects, q.window, p)), [shape, objects, q.window]);
  const chosen = need.find((n) => n.priority === q.priority) ?? need[1];
  const opsPerSec = deletesPerSecond(shape, objects, q.window);
  const objBytesTotal = objects * shape.objBytes;

  const pieceWord = q.protection === "ec" ? "fragments" : "replicas";
  const chunkText =
    chunks > 1 ? `each object is ${chunks} chunks of ${pieces} ${pieceWord}, so ${frags} pieces to delete` : `each object has ${frags} ${pieceWord} to delete`;

  const summary = invalid
    ? ""
    : q.mode === "rate"
      ? `With ${q.nodes} servers storing ${objLabel} objects with ${protWords}, ${chunkText}. Running deletes at ${pct(q.quietPriority)} priority for ${trim(q.quietHours)} hours outside the backup window and ${pct(q.busyPriority)} for ${trim(q.busyHours)} hours during it, the cluster can delete about ${countWords(day.objects)} objects a day, roughly ${fmtData(day.bytes, binary)} of data. That is an estimate, not a guarantee; confirm it with a proof of concept before committing.`
      : `You want to delete ${q.amountKind === "data" ? `${trim(q.data)} ${q.dataUnit} of ${objLabel} objects (about ${countWords(objects)} objects)` : `${countWords(objects)} objects of ${objLabel} (about ${fmtData(objBytesTotal, binary)})`} within ${trim(q.window)} hours, protected with ${protWords}. ${chunkText[0].toUpperCase()}${chunkText.slice(1)}, so the cluster must remove ${perSecond(opsPerSec)}. At ${pct(chosen.priority)} delete priority that takes about ${chosen.nodes} servers${chosen.nodes > chosen.forSpeed ? ` (the speed alone needs ${chosen.forSpeed}, but ${protWords} needs at least ${chosen.minNodes})` : ""}; at 100% priority, ${need[3].nodes}. That is an estimate, not a guarantee; confirm it with a proof of concept before committing.`;

  const modes: [DeletionMode, string][] = [
    ["rate", "What can my cluster delete?"],
    ["nodes", "How many servers do I need?"],
  ];

  return (
    <div className="flex flex-col gap-6">
      <section className="relative overflow-hidden rounded-[22px] bg-hero px-5 py-[26px] text-white sm:px-[30px]">
        <div aria-hidden className="pointer-events-none absolute -right-[60px] -top-[90px] size-80 rounded-full bg-brand/[0.16] blur-[50px]" />
        <div className="relative flex flex-col gap-6">
          <div className="flex flex-wrap gap-1 self-start rounded-xl border border-white/[0.12] bg-white/[0.06] p-1" role="tablist" aria-label="Question">
            {modes.map(([m, label]) => (
              <button
                key={m}
                type="button"
                role="tab"
                aria-selected={q.mode === m}
                onClick={() => update({ mode: m })}
                className={cn(
                  "h-9 rounded-[9px] px-3.5 text-[13px] font-semibold transition-colors sm:text-sm",
                  q.mode === m ? "bg-brand text-brand-foreground" : "text-white/75 hover:text-white"
                )}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="grid items-center gap-6 lg:grid-cols-[minmax(0,1fr)_auto] lg:gap-10">
            <div className="flex min-w-0 flex-col gap-4">
              {q.mode === "rate" ? (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2.5">
                  <span className="text-[20px] font-semibold tracking-[-0.02em]">My cluster has</span>
                  <NumberField min={1} placeholder="20" value={q.nodes} onChange={(nodes) => update({ nodes: Math.max(0, Math.floor(nodes)) })} className={heroField} aria-label="Servers in the cluster" />
                  <span className="text-[20px] font-semibold tracking-[-0.02em]">servers</span>
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-2.5">
                    <span className="text-[20px] font-semibold tracking-[-0.02em]">I need to delete</span>
                    {q.amountKind === "data" ? (
                      <NumberField min={0} step="any" placeholder="100" value={q.data} onChange={(data) => update({ data: Math.max(0, data) })} className={heroField} aria-label="Amount of data to delete" />
                    ) : (
                      <NumberField min={0} placeholder="10000000" value={q.objects} onChange={(o) => update({ objects: Math.max(0, Math.floor(o)) })} className={cn(heroField, "w-[200px] sm:w-[230px]")} aria-label="Number of objects to delete" />
                    )}
                    {q.amountKind === "data" ? (
                      <DarkUnits options={["TB", "PB", "TiB", "PiB"] as DataUnit[]} value={q.dataUnit} onChange={(dataUnit) => update({ dataUnit })} label="Data unit" />
                    ) : (
                      <span className="text-[20px] font-semibold tracking-[-0.02em]">objects</span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-[13px]">
                    <span className="text-white/55">Count it in</span>
                    <DarkUnits
                      options={["data", "objects"] as const}
                      value={q.amountKind}
                      onChange={(amountKind) => update({ amountKind })}
                      label="Count deletes in data or objects"
                    />
                    <span className="text-white/55">within</span>
                    <NumberField min={0.1} step="any" placeholder="12" value={q.window} onChange={(w) => update({ window: Math.max(0, w) })} className={cn(darkSmall, "w-[80px]")} aria-label="Hours to finish the deletes" />
                    <span className="text-white/55">hours</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-[13px]">
                    <span className="flex items-center gap-1.5 text-white/55">
                      at <Term k="priority" tone="dark">priority</Term>
                    </span>
                    <PriorityPicker dark value={q.priority} onChange={(priority) => update({ priority })} label="Delete priority" />
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 text-[13px]">
                <span className="text-white/55">Objects are about</span>
                <NumberField min={0} step="any" placeholder="64" value={q.objSize} onChange={(objSize) => update({ objSize: Math.max(0, objSize) })} className={cn(darkSmall, "w-[90px]")} aria-label="Typical object size" />
                <DarkUnits options={["KB", "MB", "GB"] as ObjectUnit[]} value={q.objUnit} onChange={(objUnit) => update({ objUnit })} label="Object size unit" />
                <span className="text-white/55">each</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-white/55">Typical sizes</span>
                {OBJECT_PRESETS.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    title={p.hint}
                    onClick={() => update({ objSize: p.size, objUnit: p.unit })}
                    className={chip(q.objSize === p.size && q.objUnit === p.unit, true)}
                  >
                    {p.label} · {p.size} {p.unit}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex min-w-0 flex-col gap-1.5 lg:min-w-[250px] lg:items-end lg:text-right" aria-live="polite">
              {invalid ? (
                <div className="max-w-[260px] text-[13px] text-white/75">Enter an object size and a protection scheme to see the estimate.</div>
              ) : q.mode === "rate" ? (
                <>
                  <div className="text-xs text-white/65">Can delete per day · estimated</div>
                  <div className="text-[48px] font-semibold leading-[52px] tracking-[-0.035em] tabular-nums">{countWords(day.objects)}</div>
                  <div className="text-[15px] font-semibold text-brand">objects · about {fmtData(day.bytes, binary)}</div>
                  <div className="max-w-[260px] text-pretty text-xs text-white/55">
                    Over {trim(hoursTotal)} hours, with the schedule below. Estimate, not guaranteed.
                  </div>
                </>
              ) : (
                <>
                  <div className="text-xs text-white/65">Servers needed · estimated</div>
                  <div className="text-[56px] font-semibold leading-[58px] tracking-[-0.035em] tabular-nums">{Number.isFinite(chosen.nodes) ? chosen.nodes : "—"}</div>
                  <div className="text-[15px] font-semibold text-brand">at {pct(chosen.priority)} delete priority</div>
                  <div className="max-w-[260px] text-pretty text-xs text-white/55">
                    {perSecond(opsPerSec, true)} across the cluster. Estimate, not guaranteed.
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </section>

      <div className="grid items-start gap-6 lg:grid-cols-[280px_minmax(0,1fr)]">
        {/* settings */}
        <aside className="flex flex-col gap-[18px] rounded-2xl border border-border/80 bg-card px-[18px] pb-5 pt-[18px] lg:sticky lg:top-[84px]">
          <div className="flex items-baseline justify-between">
            <span className="font-semibold">Your data</span>
            <button
              type="button"
              onClick={() => setQ({ ...DEFAULT_DELETION_QUERY, mode: q.mode })}
              className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground underline underline-offset-2 hover:text-foreground"
            >
              <RotateCcwIcon className="size-3" /> Reset
            </button>
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-1.5 text-[13px] font-medium">
              Protection <Term k={q.protection === "ec" ? "ec" : "rf"} />
            </div>
            <div className="flex gap-0.5 rounded-[9px] bg-muted p-[3px]">
              {(["ec", "rf"] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  aria-pressed={q.protection === p}
                  onClick={() => update({ protection: p })}
                  className={cn(
                    "h-8 flex-1 whitespace-nowrap rounded-[7px] text-xs font-semibold transition-colors",
                    q.protection === p ? "bg-card text-foreground shadow-[0_1px_2px_rgb(0_0_0/0.08)]" : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {p === "ec" ? "Erasure coding" : "Replication"}
                </button>
              ))}
            </div>
            {q.protection === "ec" ? (
              <>
                <div className="flex flex-wrap gap-1">
                  {EC_SCHEMES.map(([k, m]) => (
                    <button key={`${k}+${m}`} type="button" aria-pressed={q.k === k && q.m === m} onClick={() => update({ k, m })} className={chip(q.k === k && q.m === m)}>
                      {k}+{m}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-2 text-[13px] text-muted-foreground">
                  <NumberField min={1} value={q.k} onChange={(k) => update({ k: Math.max(0, Math.floor(k)) })} className="h-9 w-[64px] text-base" aria-label="Data fragments, k" />
                  +
                  <NumberField min={1} value={q.m} onChange={(m) => update({ m: Math.max(0, Math.floor(m)) })} className="h-9 w-[64px] text-base" aria-label="Parity fragments, m" />
                  <span>k + m</span>
                </div>
              </>
            ) : (
              <div className="flex flex-wrap gap-1">
                {[2, 3, 4].map((c) => (
                  <button key={c} type="button" aria-pressed={q.copies === c} onClick={() => update({ copies: c })} className={chip(q.copies === c)}>
                    {c} copies
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-col gap-1.5 rounded-xl bg-muted px-3.5 py-3 text-[13px] leading-[18px]">
            <div className="flex items-center gap-1.5 font-medium">
              <Term k="fragment">Pieces per object</Term>
            </div>
            <div className="text-[22px] font-semibold tracking-[-0.02em] tabular-nums">{invalid ? "—" : frags}</div>
            <div className="text-xs text-muted-foreground">
              {chunks} <Term k="chunk">{chunks === 1 ? "chunk" : "chunks"}</Term> × {pieces} {q.protection === "ec" ? "fragments" : "replicas"}
            </div>
          </div>

          <div className="flex flex-col gap-2 border-t border-border/70 pt-3">
            <button
              type="button"
              aria-expanded={advanced}
              onClick={() => setAdvanced(!advanced)}
              className="flex items-center justify-between text-[13px] font-medium text-muted-foreground hover:text-foreground"
            >
              Advanced
              <ChevronDownIcon className={cn("size-4 transition-transform", advanced && "rotate-180")} />
            </button>
            {advanced && (
              <div className="flex flex-col gap-3 animate-in fade-in slide-in-from-top-1 duration-150">
                <label className="flex flex-col gap-1 text-xs text-muted-foreground">
                  <span className="flex items-center gap-1.5">
                    HyperStore chunk size (MB) <Term k="chunk" />
                  </span>
                  <NumberField min={0.1} step="any" value={q.chunkMB} onChange={(chunkMB) => update({ chunkMB: Math.max(0, chunkMB) })} className="h-9 text-base" aria-label="HyperStore chunk size in MB" />
                </label>
                <label className="flex flex-col gap-1 text-xs text-muted-foreground">
                  <span className="flex items-center gap-1.5">
                    Fragment deletes per second per server at 100% <Term k="deleteRate" />
                  </span>
                  <NumberField min={1} value={q.rate} onChange={(rate) => update({ rate: Math.max(0, rate) })} className="h-9 text-base" aria-label="Fragment deletes per second per server" />
                </label>
              </div>
            )}
          </div>
        </aside>

        <div className="flex min-w-0 flex-col gap-5">
          {q.mode === "rate" ? (
            <>
              <section className="flex flex-col gap-4 rounded-2xl border border-border/80 bg-card px-5 py-5">
                <div>
                  <h2 className="font-semibold">Daily schedule</h2>
                  <p className="text-[13px] text-muted-foreground">
                    Run deletes hard when the cluster is quiet and gently while backups run.{" "}
                    <Term k="priority">What is priority?</Term>
                  </p>
                </div>
                {(
                  [
                    ["Outside the backup window", "quietHours", "quietPriority", day.windows[0]],
                    ["During the backup window", "busyHours", "busyPriority", day.windows[1]],
                  ] as const
                ).map(([label, hKey, pKey, row]) => (
                  <div key={label} className="grid items-center gap-3 rounded-xl border border-border/70 px-4 py-3 md:grid-cols-[minmax(0,1fr)_auto]">
                    <div className="flex flex-col gap-2">
                      <div className="text-[13px] font-semibold">{label}</div>
                      <div className="flex flex-wrap items-center gap-2 text-[13px] text-muted-foreground">
                        <NumberField min={0} step="any" value={q[hKey]} onChange={(h) => update({ [hKey]: Math.min(24, Math.max(0, h)) })} className="h-8 w-[64px] text-sm" aria-label={`${label}, hours`} />
                        hours at
                        <PriorityPicker value={q[pKey]} onChange={(p) => update({ [pKey]: p })} label={`${label}, priority`} />
                      </div>
                    </div>
                    <div className="tabular-nums md:text-right">
                      <div className="text-lg font-semibold">{countWords(row.objects)} objects</div>
                      <div className="text-xs text-muted-foreground">about {fmtData(row.bytes, binary)}</div>
                    </div>
                  </div>
                ))}
                {hoursTotal > 24 && (
                  <p className="flex gap-2 text-[13px] text-amber-700 dark:text-amber-300">
                    <TriangleAlertIcon className="mt-0.5 size-3.5 shrink-0" /> The two windows add up to {trim(hoursTotal)} hours, more than a day.
                  </p>
                )}
                {belowMin && (
                  <p className="flex gap-2 text-[13px] text-amber-700 dark:text-amber-300">
                    <TriangleAlertIcon className="mt-0.5 size-3.5 shrink-0" /> {protWords[0].toUpperCase() + protWords.slice(1)} needs at least {minNodesFor(shape.protection)} servers; {q.nodes} is too few to store the data.
                  </p>
                )}
              </section>

              <section className="flex flex-col gap-3 rounded-2xl border border-border/80 bg-card px-5 py-5">
                <h2 className="font-semibold">Per hour, at each priority</h2>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[420px] text-[13px] tabular-nums">
                    <thead>
                      <tr className="border-b border-border text-left text-xs text-muted-foreground">
                        <th className="py-2 pr-3 font-medium">Priority</th>
                        <th className="py-2 pr-3 text-right font-medium">Objects / hour</th>
                        <th className="py-2 pr-3 text-right font-medium">Data / hour</th>
                        <th className="py-2 text-right font-medium">Objects / 24 h</th>
                      </tr>
                    </thead>
                    <tbody>
                      {PRIORITIES.map((p) => {
                        const perHour = Math.floor(objectsDeletable(shape, q.nodes, 1, p));
                        return (
                          <tr key={p} className="border-b border-border/60 last:border-0">
                            <td className="py-2 pr-3 font-semibold">
                              {pct(p)}
                              {p === 1 && <span className="ml-1.5 font-normal text-muted-foreground">· up to ~{pct(HW_SHARE_AT_FULL)} of hardware</span>}
                            </td>
                            <td className="py-2 pr-3 text-right">{countWords(perHour)}</td>
                            <td className="py-2 pr-3 text-right">{fmtData(perHour * shape.objBytes, binary)}</td>
                            <td className="py-2 text-right">{countWords(Math.floor(objectsDeletable(shape, q.nodes, 24, p)))}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          ) : (
            <section className="flex flex-col gap-3 rounded-2xl border border-border/80 bg-card px-5 py-5">
              <div>
                <h2 className="font-semibold">Servers needed at each priority</h2>
                <p className="text-[13px] text-muted-foreground">
                  {countWords(objects)} objects × {frags} pieces = {countWords(objects * frags)} fragment deletes in {trim(q.window)} hours.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {need.map((n) => (
                  <button
                    key={n.priority}
                    type="button"
                    aria-pressed={q.priority === n.priority}
                    onClick={() => update({ priority: n.priority })}
                    className={cn(
                      "flex flex-col items-start gap-0.5 rounded-xl border-[1.5px] px-3.5 py-3 text-left transition-colors",
                      q.priority === n.priority ? "border-primary bg-primary/[0.05]" : "border-border hover:border-primary/40"
                    )}
                  >
                    <span className="text-xs font-semibold text-muted-foreground">{pct(n.priority)} priority</span>
                    <span className="text-[26px] font-semibold leading-8 tracking-[-0.02em] tabular-nums">{Number.isFinite(n.nodes) ? n.nodes : "—"}</span>
                    <span className="text-xs text-muted-foreground">
                      {n.nodes > n.forSpeed ? `min. for ${q.protection === "ec" ? `${q.k}+${q.m}` : `${q.copies} copies`}` : "servers"}
                    </span>
                  </button>
                ))}
              </div>
              <p className="text-xs leading-[17px] text-muted-foreground">
                Lower priority leaves more of each server for reads and writes, so it needs more servers. At 100% deletes use up to about {pct(HW_SHARE_AT_FULL)} of the hardware.
                Size the cluster for capacity too: it needs whichever is larger.
              </p>
            </section>
          )}

          {summary && <PlainSummary text={summary} />}

          <p
            role="note"
            className="flex gap-2 rounded-lg border border-[oklch(0.85_0.08_85)] bg-[oklch(0.97_0.03_85)] px-3 py-2 text-xs leading-[17px] text-[oklch(0.35_0.06_70)] dark:border-amber-400/30 dark:bg-amber-400/[0.08] dark:text-amber-100"
          >
            <TriangleAlertIcon className="mt-px size-3.5 shrink-0" aria-hidden />
            <span>
              <strong className="font-semibold">Estimates, not guaranteed.</strong> Based on about {q.rate} fragment deletes per second per server at 100% priority.
              Real delete rates depend on the hardware, drives, object layout and everything else the cluster is doing. Confirm with a proof of concept before committing.
            </span>
          </p>
        </div>
      </div>
    </div>
  );
}
