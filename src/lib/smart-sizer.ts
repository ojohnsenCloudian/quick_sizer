// Smart Sizer: reads a sizing request written in plain English and answers it with the same engines as the
// rest of the app (calculate, the capacity and throughput planners, the expansion maths). No AI and no network:
// a small vocabulary of patterns (numbers with units, protection schemes, sites, hardware words, intent words)
// turns the sentence into inputs, and anything it can't place is reported back rather than guessed.

import {
  availablePolicies,
  calculate,
  isEcPolicy,
  policyShortName,
  DC_POLICIES,
  EC_MIN_K,
  EC_MIN_M,
  POLICY_MIN_NODES,
  type CalculationResult,
  type CalculatorInput,
  type DcCount,
  type DriveSizeUnit,
  type PolicyType,
} from "./calculator";
import { HARDWARE_MODELS, type DriveMedia, type FormFactor, type HardwareModel } from "./hardware";
import {
  highlights,
  planOptions,
  protectionsFor,
  queryToSearch,
  targetBytes,
  gcd,
  MAX_NODES,
  SPARE_NODES_PER_DC,
  type Highlight,
  type PlanOption,
  type PlannerQuery,
  type PolicyFamily,
  type SchemeChoice,
  type TargetUnit,
} from "./planner";
import { throughputOptions, tpHighlights, tpQueryToSearch, type ThroughputOption, type ThroughputQuery, type TpPickKey } from "./throughput-planner";
import { computeExpansion, expansionPerformance, planToSearch, type ExpansionPlan } from "./expansion";
import { estimatePerformance, mediaForDriveSize, type PerfMode, type PerfTransport, type PerformanceEstimate } from "./performance";

// ── parsing ──────────────────────────────────────────────────────────────────

interface Tok<T> {
  at: number;
  v: T;
}

export interface Capacity {
  value: number;
  unit: TargetUnit;
  raw: boolean;
  /** "add" = on top of what exists ("add 500 TB"); "total" = the end state ("grow to 2 PB"). */
  rel: "add" | "total" | null;
}

export interface Layout {
  drives?: number;
  size?: number;
  unit: DriveSizeUnit;
}

export interface ParsedPrompt {
  capacities: Tok<Capacity>[];
  read?: number;
  write?: number;
  /** A GB/s figure with no read or write next to it. */
  plainGbs?: number;
  layouts: Tok<Layout>[];
  nodes: Tok<{ count: number; added: boolean; existing: boolean; perSite: boolean }>[];
  schemes: Tok<SchemeChoice & { change: boolean }>[];
  family?: Exclude<PolicyFamily, "any">;
  dc?: DcCount;
  dcAsked?: number;
  media: Tok<DriveMedia>[];
  formFactors: Tok<FormFactor>[];
  transport?: PerfTransport;
  headroom?: number;
  /** Where the first "add / expand / grow" word is, or -1. */
  addAt: number;
  existing: boolean;
  wantsSpecs: boolean;
  gbpsWord: boolean;
  /** Words that weren't used, for "Didn't use: …". */
  unused: string[];
}

const SMALL: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
};
const TENS: Record<string, number> = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };

/** Lower-case, digits for number words, one spelling per unit. Keeps everything else so leftovers can be reported. */
export function normalize(input: string): string {
  let t = ` ${input.toLowerCase()} `;
  t = t
    .replace(/[×✕✖*]/g, " x ")
    .replace(/[–—]/g, "-")
    .replace(/[’`]/g, "'")
    .replace(/[,;!?()"]/g, (c) => (c === "," ? " , " : " "))
    .replace(/(\d) , (\d{3})(?!\d)/g, "$1$2") // 1,000 → 1000
    .replace(/(\d) , (\d)/g, "$1.$2"); // 1,5 PB (comma decimal) → 1.5
  // Number words: "twenty four" → 24, "a dozen" → 12, "half a" → 0.5.
  const tens = Object.keys(TENS).join("|");
  const small = Object.keys(SMALL).join("|");
  t = t.replace(new RegExp(`\\b(${tens})[\\s-]+(${small})\\b`, "g"), (_, a, b) => String(TENS[a] + SMALL[b]));
  t = t.replace(new RegExp(`\\b(${tens})\\b`, "g"), (_, a) => String(TENS[a]));
  t = t.replace(new RegExp(`\\b(${small})\\b`, "g"), (_, a) => String(SMALL[a]));
  t = t
    .replace(/\b(?:a|one)\s+(?:and\s+)?a\s+half\b/g, "1.5")
    .replace(/\b(\d+)\s+and\s+a\s+half\b/g, (_, n) => String(Number(n) + 0.5))
    .replace(/\bhalf\s+an?\b/g, "0.5")
    .replace(/\b(?:a\s+)?dozen\b/g, "12")
    .replace(/\b(?:a\s+)?couple(?:\s+of)?\b/g, "2")
    .replace(/\b(\d+)\s+hundred\b/g, (_, n) => String(Number(n) * 100))
    .replace(/\ba\s+hundred\b/g, "100")
    .replace(/\b(\d+(?:\.\d+)?)\s*k\s+(tb|tib)\b/g, (_, n, u) => `${Number(n) * 1000} ${u}`);
  // Units.
  t = t
    .replace(/\b(\d+(?:\.\d+)?)\s*(?:gb|gib|gbytes?|gigabytes?)\s*(?:\/\s*s(?:ec(?:ond)?)?|ps|per\s+sec(?:ond)?|a\s+second|each\s+second)\b/g, "$1 gbs")
    .replace(/\b(\d+(?:\.\d+)?)\s*(?:mb|mib|megabytes?)\s*(?:\/\s*s(?:ec(?:ond)?)?|ps|per\s+sec(?:ond)?)\b/g, (_, n) => `${Number(n) / 1000} gbs`)
    .replace(/\b(\d+(?:\.\d+)?)\s*(?:tb|terabytes?)\s*(?:\/\s*s(?:ec(?:ond)?)?|ps|per\s+sec(?:ond)?)\b/g, (_, n) => `${Number(n) * 1000} gbs`)
    .replace(/\b(\d+(?:\.\d+)?)\s*(?:pib|pebibytes?)\b/g, "$1 pib")
    .replace(/\b(\d+(?:\.\d+)?)\s*(?:pb|pbs|petabytes?|peta\s*bytes?|petas?|p)\b/g, "$1 pb")
    .replace(/\b(\d+(?:\.\d+)?)\s*(?:tib|tebibytes?)\b/g, "$1 tib")
    .replace(/\b(\d+(?:\.\d+)?)\s*(?:tb|tbs|terabytes?|tera\s*bytes?|t)\b/g, "$1 tb")
    .replace(/\b(?:an?|one)\s+(petabytes?|pb)\b/g, "1 pb")
    .replace(/\b(?:an?|one)\s+(terabytes?|tb)\b/g, "1 tb");
  return t.replace(/\s+/g, " ");
}

type Rule = [RegExp, (m: RegExpExecArray) => boolean | void];

const MEDIA_WORD = "(?:nl-?sas|sas|sata|hdd|hard\\s+disk|nvme|ssd|flash|qlc|tlc|data)";
const DRIVE_WORD = "(?:drives?|disks?|hdds?|ssds?|nvmes?|spindles?)";
const NUM = "(\\d+(?:\\.\\d+)?)";
const INT = "(\\d{1,4})";

export function parsePrompt(input: string): ParsedPrompt {
  const text = normalize(input);
  let work = text;
  const consume = (at: number, len: number) => {
    work = work.slice(0, at) + " ".repeat(len) + work.slice(at + len);
  };
  const run = (rules: Rule[]) => {
    for (const [re, fn] of rules) {
      const g = new RegExp(re.source, "g");
      let m: RegExpExecArray | null;
      const matches: RegExpExecArray[] = [];
      while ((m = g.exec(work))) {
        matches.push(m);
        if (m[0].length === 0) g.lastIndex++;
      }
      for (const mm of matches) if (fn(mm) !== false) consume(mm.index, mm[0].length);
    }
  };
  const before = (at: number, n = 32) => text.slice(Math.max(0, at - n), at);
  const after = (at: number, len: number, n = 24) => text.slice(at + len, at + len + n);

  const p: ParsedPrompt = {
    capacities: [],
    layouts: [],
    nodes: [],
    schemes: [],
    media: [],
    formFactors: [],
    addAt: -1,
    existing: false,
    wantsSpecs: false,
    gbpsWord: /\bgbps\b/.test(input.toLowerCase()),
    unused: [],
  };

  // ── throughput ──
  const readW = "(?:reads?|reading|gets?|downloads?|retrieval|restores?)";
  const writeW = "(?:writes?|writing|puts?|uploads?|ingest(?:ion)?|backups?)";
  const hasGbs = /\bgbs\b/.test(work);
  run([
    [new RegExp(`${NUM}\\s*\\/\\s*${NUM}\\s*gbs\\s*(?:of\\s+)?(?:${readW}\\s*(?:\\/|and|&)\\s*${writeW}|r\\s*\\/\\s*w)`), (m) => {
      p.read = Number(m[1]);
      p.write = Number(m[2]);
    }],
    [new RegExp(`${NUM}\\s*gbs\\s*(?:of\\s+)?(?:for\\s+)?(?:both\\s+)?${readW}\\s*(?:and|&|\\/|or)\\s*${writeW}`), (m) => {
      p.read = p.write = Number(m[1]);
    }],
    [new RegExp(`\\b(${readW}|${writeW})\\s*(?:throughput|speed|bandwidth|performance|rate)?\\s*(?:of|at|:|=|is|to|around|about|~|needs?\\s+to\\s+be|should\\s+be|must\\s+be)?\\s*(?:at\\s+least\\s+|>\\s*|~\\s*)?${NUM}\\s*(gbs)?`), (m) => {
      if (!m[3] && !hasGbs) return false;
      const isRead = new RegExp(`^${readW}$`).test(m[1]);
      if (isRead) p.read = Number(m[2]);
      else p.write = Number(m[2]);
    }],
    [new RegExp(`${NUM}\\s*gbs\\s*(?:of\\s+)?(?:aggregate\\s+|sustained\\s+|total\\s+|client\\s+|s3\\s+)?(?:throughput\\s+|bandwidth\\s+)?(?:for\\s+)?(${readW}|${writeW})?`), (m) => {
      const v = Number(m[1]);
      if (m[2]) {
        if (new RegExp(`^${readW}$`).test(m[2])) p.read = v;
        else p.write = v;
        return;
      }
      // "read" or "write" just before the number: "read throughput 20 GB/s" is handled above; here look back a little.
      const back = before(m.index, 20);
      if (new RegExp(`${writeW}\\W*$`).test(back)) p.write = v;
      else if (new RegExp(`${readW}\\W*$`).test(back)) p.read = v;
      else p.plainGbs = v;
    }],
  ]);

  // ── drive layouts: "12 x 16 TB", "12 16TB drives", "45 drives of 20 TB", "20 TB drives", "24 drives" ──
  const unitOf = (u: string): DriveSizeUnit => (u === "tib" ? "TiB" : "TB");
  run([
    [new RegExp(`\\b${INT}\\s*x\\s*${NUM}\\s*(tb|tib)\\b(?:\\s+${MEDIA_WORD})?(?:\\s+${DRIVE_WORD})?`), (m) => {
      p.layouts.push({ at: m.index, v: { drives: Number(m[1]), size: Number(m[2]), unit: unitOf(m[3]) } });
    }],
    [new RegExp(`\\b${INT}\\s+${NUM}\\s*(tb|tib)\\s+(?:${MEDIA_WORD}\\s+)?${DRIVE_WORD}`), (m) => {
      p.layouts.push({ at: m.index, v: { drives: Number(m[1]), size: Number(m[2]), unit: unitOf(m[3]) } });
    }],
    [new RegExp(`\\b${INT}\\s+(?:x\\s+)?(?:${MEDIA_WORD}\\s+)?${DRIVE_WORD}\\s*(?:per\\s+node\\s+|each\\s+)?(?:of|at|with|@|sized)?\\s*${NUM}\\s*(tb|tib)\\b(?:\\s+each)?`), (m) => {
      p.layouts.push({ at: m.index, v: { drives: Number(m[1]), size: Number(m[2]), unit: unitOf(m[3]) } });
    }],
    [new RegExp(`\\b${NUM}\\s*(tb|tib)\\s+(?:${MEDIA_WORD}\\s+)?${DRIVE_WORD}`), (m) => {
      p.layouts.push({ at: m.index, v: { size: Number(m[1]), unit: unitOf(m[2]) } });
    }],
    [new RegExp(`\\b(?:drive|disk)\\s*(?:size|capacity)s?\\s*(?:of|:|=|is)?\\s*${NUM}\\s*(tb|tib)\\b`), (m) => {
      p.layouts.push({ at: m.index, v: { size: Number(m[1]), unit: unitOf(m[2]) } });
    }],
    [new RegExp(`\\b${INT}\\s*(?:-\\s*)?(?:${MEDIA_WORD}\\s+)?(?:${DRIVE_WORD}|bays?|drive\\s+bays?)(?:\\s+(?:per|in\\s+each|each|a)\\s+(?:node|server|box))?`), (m) => {
      p.layouts.push({ at: m.index, v: { drives: Number(m[1]), unit: "TB" } });
    }],
  ]);

  // ── sites (before nodes, so "4 sites with 6 nodes" reads right) ──
  const siteW = "(?:dcs?|data\\s*cent(?:er|re)s?|datacent(?:er|re)s?|sites?|locations?|regions?|zones?|azs?|availability\\s+zones?)";
  const setDc = (n: number) => {
    p.dcAsked = n;
    if (n >= 1 && n <= 4) p.dc = n as DcCount;
  };
  run([
    [new RegExp(`\\b(\\d)\\s*(?:-\\s*)?(?:separate\\s+|different\\s+|geo(?:graphic)?\\s+)?${siteW}\\b`), (m) => setDc(Number(m[1]))],
    [new RegExp(`\\b(?:single|a)\\s*-?\\s*${siteW}\\b`), () => setDc(1)],
    [new RegExp(`\\b${siteW}\\s*(?:count)?\\s*(?:of|:|=)\\s*(\\d)\\b`), (m) => setDc(Number(m[1]))],
  ]);

  // ── node counts ──
  const nodeW = "(?:nodes?|servers?|appliances?|machines?|boxes)";
  const addMods = /\b(more|new|additional|extra|another)\b/;
  const curMods = /\b(existing|current|old|today's)\b/;
  run([
    [new RegExp(`\\b${INT}\\s+((?:(?:[a-z][a-z'-]*|[124]u)\\s+){0,4}?)${nodeW}\\b`), (m) => {
      const mods = m[2] ?? "";
      // "6 PB of nodes" etc. never get here (units were consumed); skip "per node" style phrases.
      if (/\b(per|each|a)\s*$/.test(mods)) return false;
      const perSite = /^\s*(?:per|in\s+each|at\s+each|each|in\s+every|a)\s+(?:site|dc|data\s*cent\w+|datacent\w+|location|region)/.test(after(m.index, m[0].length, 30));
      p.nodes.push({ at: m.index, v: { count: Number(m[1]), added: addMods.test(mods), existing: curMods.test(mods), perSite } });
      // Hardware words inside "6 hdd 4u nodes" still count.
      const mm = mods.match(/\b([124])u\b/);
      if (mm) p.formFactors.push({ at: m.index, v: `${mm[1]}u` as FormFactor });
      if (/\b(flash|nvme|ssd|all-flash)\b/.test(mods)) p.media.push({ at: m.index, v: "flash" });
      else if (/\b(hdd|disk|sas|nl-sas|sata)\b/.test(mods)) p.media.push({ at: m.index, v: "hdd" });
    }],
    [new RegExp(`\\b(?:node\\s+count|number\\s+of\\s+nodes|nodes)\\s*(?:of|:|=|is)\\s*${INT}\\b`), (m) => {
      p.nodes.push({ at: m.index, v: { count: Number(m[1]), added: false, existing: false, perSite: false } });
    }],
  ]);

  // ── protection ──
  const changeBefore = (at: number) => /\b(to|change|changing|move|moving|switch|switching|convert|converting|migrate|migrating|re-?encode|into)\s*(?:the\s+)?(?:scheme\s+)?(?:to\s+)?(?:ec\s+|erasure\s+coding\s+)?$/.test(before(at, 28));
  const pushScheme = (at: number, s: SchemeChoice) => {
    p.schemes.push({ at, v: { ...s, change: changeBefore(at) } });
  };
  run([
    [/\b(?:rf|replication(?:\s+factor)?|replicas?|copies)\s*[:=]?\s*(\d)\s*\+\s*(\d)\b/, (m) => pushScheme(m.index, { kind: "rf2", c1: Number(m[1]), c2: Number(m[2]) })],
    [/\b(\d)\s*\+\s*(\d)\s*(?:replication|replicas|copies|rf)\b/, (m) => pushScheme(m.index, { kind: "rf2", c1: Number(m[1]), c2: Number(m[2]) })],
    [/\b(?:ec|erasure[\s-]*cod(?:ing|ed|e)?)\s*(?:scheme\s*)?(?:of\s*)?[:=]?\s*(\d{1,2})\s*(?:\+|-|:|\/|and)\s*(\d{1,2})\b/, (m) => pushScheme(m.index, { kind: "ec", k: Number(m[1]), m: Number(m[2]) })],
    [/\b(\d{1,2})\s*\+\s*(\d{1,2})\s*(?:ec|erasure[\s-]*cod\w*)?/, (m) => {
      const k = Number(m[1]);
      const mm = Number(m[2]);
      if (k < 2 || mm < 1) return false;
      pushScheme(m.index, { kind: "ec", k, m: mm });
    }],
    [/\b(\d{1,2})\s*data\s*(?:fragments?\s*|chunks?\s*)?(?:\+|and|,|with|plus)?\s*(\d{1,2})\s*(?:parity|coding)\b/, (m) => pushScheme(m.index, { kind: "ec", k: Number(m[1]), m: Number(m[2]) })],
    [/\bk\s*=\s*(\d{1,2})\s*,?\s*(?:and\s+)?m\s*=\s*(\d{1,2})\b/, (m) => pushScheme(m.index, { kind: "ec", k: Number(m[1]), m: Number(m[2]) })],
    [/\b(?:rf|replication\s+factor(?:\s+of)?)\s*[:=]?\s*(\d)\b/, (m) => pushScheme(m.index, { kind: "rf", copies: Number(m[1]) })],
    [/\b(\d)\s*(?:-\s*)?(?:x\s*)?(?:way\s+)?(?:replicas?|copies|replication|mirror(?:s|ing)?)\b/, (m) => pushScheme(m.index, { kind: "rf", copies: Number(m[1]) })],
    [/\b(\d)\s*-?\s*way\b/, (m) => pushScheme(m.index, { kind: "rf", copies: Number(m[1]) })],
    [/\btriple\s+(?:replication|replicas?|copies|mirror\w*)\b/, (m) => pushScheme(m.index, { kind: "rf", copies: 3 })],
    [/\bdouble\s+(?:replication|replicas?|copies|mirror\w*)\b/, (m) => pushScheme(m.index, { kind: "rf", copies: 2 })],
  ]);
  if (/\b(erasure[\s-]*cod\w*|ec)\b/.test(work)) p.family = "ec";
  else if (/\b(replication|replicated|replicas?|mirror\w*|copies)\b/.test(work)) p.family = "rf";
  work = work.replace(/\b(erasure[\s-]*cod\w*|ec|replication|replicated|replicas?|mirror\w*|copies|distributed|protection|policy|scheme)\b/g, (w) => " ".repeat(w.length));

  // ── capacities ──
  run([
    [/\b(\d+(?:\.\d+)?)\s*(pb|tb|pib|tib)\b/, (m) => {
      const unit = ({ pb: "PB", tb: "TB", pib: "PiB", tib: "TiB" } as const)[m[2] as "pb"];
      const back = before(m.index, 30);
      const ahead = after(m.index, m[0].length, 22);
      const raw = /\braw\b/.test(ahead.slice(0, 12)) || /\braw\s*(?:capacity\s*)?(?:of\s*)?$/.test(back);
      let rel: Capacity["rel"] = null;
      if (/(?:\badd|\badding|\banother|\bextra|\badditional|\bmore|\bby|\+)\s*(?:an?\s+)?(?:extra\s+|additional\s+|another\s+)?(?:of\s+)?$/.test(back) || /^\s*(?:more|extra|additional)\b/.test(ahead))
        rel = "add";
      else if (/\b(?:to|reach|reaching|total(?:\s+of)?|get\s+to|up\s+to|end\s+up\s+(?:with|at)|at\s+least|need)\s*(?:of\s+)?(?:about\s+|around\s+|roughly\s+)?$/.test(back)) rel = "total";
      p.capacities.push({ at: m.index, v: { value: Number(m[1]), unit, raw, rel } });
    }],
  ]);

  // ── hardware words ──
  run([
    [/\b(all[\s-]?flash|flash|nvme|ssds?|qlc|tlc)\b/, (m) => void p.media.push({ at: m.index, v: "flash" })],
    [/\b(hdds?|hard\s*(?:disk|drive)s?|spinning(?:\s+(?:disk|drive)s?)?|spinners|nl-?sas|sata|disk[\s-]based)\b/, (m) => void p.media.push({ at: m.index, v: "hdd" })],
    [/\b([124])\s*-?\s*(?:u|ru|rack\s*units?)\b/, (m) => void p.formFactors.push({ at: m.index, v: `${m[1]}u` as FormFactor })],
    [/\b(?:s3\s+(?:over\s+)?)?(rdma|roce(?:\s*v2)?|infiniband)\b/, () => void (p.transport = "rdma")],
    [/\b(?:s3\s+(?:over\s+)?)?tcp(?:\/ip)?\b/, () => void (p.transport = p.transport ?? "tcp")],
    [/\b(\d+)\s*%\s*(?:of\s+)?(?:more\s+)?(?:headroom|growth|buffer|extra|margin|spare|reserve|on\s+top|overhead|safety)/, (m) => void (p.headroom = Number(m[1]) / 100)],
    [/\b(?:headroom|growth|buffer|margin|reserve)\s*(?:of)?\s*(\d+)\s*%/, (m) => void (p.headroom = Number(m[1]) / 100)],
    [/\+\s*(\d+)\s*%/, (m) => void (p.headroom = Number(m[1]) / 100)],
  ]);

  // ── intent ──
  const addRe = /\b(add|adding|added|expand|expanding|expansion|extend|extending|grow|growing|scale[\s-]?out|scaling[\s-]?out|upgrade|upgrading)\b|\b(?:more|additional|extra|new)\s+(?:\w+\s+){0,2}nodes?\b/;
  const am = addRe.exec(text);
  p.addAt = am ? am.index : -1;
  p.existing = /\b(?:our|my)\s+(?:[\w-]+\s+){0,3}(?:cluster|system|setup|install\w*)\b|\b(existing|current(?:ly)?|already\s+(?:have|run|own|got)|today|in\s+production|our\s+cluster|my\s+cluster|we\s+(?:have|run|own|got)|i\s+(?:have|run|own|got)|have\s+got)\b/.test(text);
  p.wantsSpecs = /\b(specs?|specifications?|cpus?|processors?|memory|ram|cores?|nics?|networking|power\s+suppl\w*|psus?|datasheet|data\s+sheet|tell\s+me\s+about|hardware\s+guide|bandwidth|boot\s+drives?|metadata\s+drives?)\b/.test(text);
  work = work.replace(addRe, (w) => " ".repeat(w.length));

  p.unused = [...new Set((work.match(/[a-z][a-z'-]{2,}/g) ?? []).filter((w) => !STOP.has(w)))].slice(0, 6);
  return p;
}

const STOP = new Set(
  `the and for with need needs needed want wants would like looking look solution solutions cluster clusters storage capacity usable
  net raw how many much what which who where when why is are was were be been do does did can could should will shall must may might
  please give show find tell size sizing sizer sized design build plan planning plans calculate calculation estimate work out figure
  me my our us we you your they them it its this that these those there here have has had having got get getting just only also
  about around roughly approximately approx least most total each per all any some both either other same using use used via into onto
  from than then over under across between within out off up down new more add expand grow nodes node servers server enough
  hyperstore cloudian object store s3 data space disks drives disk drive hdd flash able support supports supported option options
  recommend recommendation recommended best good better cheap cheapest fast fastest require requires required requirement
  requirements target goal minimum maximum min max at least of on in to a an i be if so as by or no not yes ok okay hi hello
  thanks thank help can't cannot don't let's let what's how's site sites dc dcs center centers centre centres data datacenter
  datacenters setup set config configuration customer client project system deployment deploy environment usable writable
  throughput performance speed read write reads writes reach reaching running runs run another change changing move switch
  convert existing current currently our needs specs spec specification specifications details has with into look looks like node nodes today currently`.split(/\s+/)
);

// ── answers ──────────────────────────────────────────────────────────────────

export interface Chip {
  label: string;
  /** "assumed": filled in because the prompt didn't say. */
  kind: "read" | "assumed";
}

export type SmartAnswer =
  | { kind: "capacity"; query: PlannerQuery; need: number; best: Highlight[]; total: number; fixedNodes?: number; plannerHref: string; empty?: string }
  | { kind: "throughput"; query: ThroughputQuery; best: { option: ThroughputOption; keys: TpPickKey[] }[]; total: number; href: string; empty?: string }
  | { kind: "fixed"; options: FixedOption[]; picked: boolean; target?: number; empty?: string }
  | {
      kind: "expand";
      plan: ExpansionPlan;
      x: ReturnType<typeof computeExpansion>;
      perf: ReturnType<typeof expansionPerformance>;
      href: string;
      target?: number;
      reached?: boolean;
      already?: boolean;
    }
  | { kind: "hardware"; models: HardwareModel[]; nodes?: number; size?: number; drives?: number }
  | { kind: "clarify"; message: string; examples: string[] };

export interface FixedOption {
  input: CalculatorInput;
  result: CalculationResult;
  perf: PerformanceEstimate | null;
  model?: HardwareModel;
  tolerates: number;
  siteLoss: boolean;
  /** Nodes one stripe or copy set needs per site. */
  perDc: number;
  scheme: string;
  href: string;
}

export interface SmartResult {
  chips: Chip[];
  notes: string[];
  unused: string[];
  answer: SmartAnswer;
}

const fmtCap = (c: Capacity) => `${c.value.toLocaleString("en-US")} ${c.unit}`;
const SITE = (n: number) => `${n} site${n === 1 ? "" : "s"}`;

export function schemeLabel(s: SchemeChoice): string {
  if (s.kind === "ec") return `EC ${s.k}+${s.m}`;
  if (s.kind === "rf") return `RF${s.copies}`;
  return `RF ${s.c1}+${s.c2}`;
}

/** The catalog model that fits what was said, if exactly one does. */
function matchModels(media?: DriveMedia, ff?: FormFactor, drives?: number, size?: number): HardwareModel[] {
  return HARDWARE_MODELS.filter(
    (m) =>
      (!media || m.media === media) &&
      (!ff || m.formFactor === ff) &&
      (!drives || m.driveCounts.includes(drives)) &&
      (!size || m.sizeOptions.includes(size))
  );
}

/** Why a scheme can't be used across these sites, or null when it can. */
function schemeProblem(s: SchemeChoice, dc: DcCount): string | null {
  if (s.kind === "ec") {
    if (s.k < EC_MIN_K || s.m < EC_MIN_M) return `EC ${s.k}+${s.m} is below the smallest supported scheme, ${EC_MIN_K}+${EC_MIN_M}.`;
    if (dc === 3 && !((s.k === 5 && s.m === 4) || (s.k === 7 && s.m === 5)))
      return `EC ${s.k}+${s.m} can't be spread across 3 sites. Distributed EC across 3 sites supports 5+4 or 7+5.`;
    if (dc === 4 && !((s.k === 8 && s.m === 4) || (s.k === 7 && s.m === 5)))
      return `EC ${s.k}+${s.m} can't be spread across 4 sites. Distributed EC across 4 sites supports 8+4 or 7+5.`;
    return null;
  }
  if (dc > 2) return `Replication spans 1 or 2 sites. Across ${dc} sites HyperStore uses distributed erasure coding (${dc === 3 ? "5+4 or 7+5" : "8+4 or 7+5"}).`;
  if (s.kind === "rf" && (s.copies < 1 || s.copies > 6)) return `RF${s.copies} isn't supported; replication uses 1 to 6 copies.`;
  if (s.kind === "rf2" && dc === 1) return null;
  return null;
}

function sizerLink(i: CalculatorInput): string {
  const p = new URLSearchParams({ nodes: String(i.nodes), drives: String(i.drivesPerNode), size: String(i.driveSize), policy: i.policyType });
  if (i.driveSizeUnit === "TiB") p.set("unit", "TiB");
  if (isEcPolicy(i.policyType)) {
    p.set("k", String(i.ecK));
    p.set("m", String(i.ecM));
  } else if (i.policyType === "RF_1DC") p.set("rf", String(i.rfCopies ?? 3));
  else {
    p.set("c1", String(i.rfCopiesDc1));
    p.set("c2", String(i.rfCopiesDc2));
  }
  return `/new?${p}`;
}

const EXAMPLES = {
  capacity: "I need 1 PB usable with EC 4+2 in 1 DC",
  fixed: "What do 6 nodes with 12 x 16TB drives give me with EC 4+2?",
  expand: "We have 6 nodes with 12x16TB on EC 4+2, add 3 nodes with 20TB drives",
  throughput: "20 GB/s read and 10 GB/s write on flash over RDMA",
  hardware: "Show me the specs of the HDD 4U node",
};
export const SMART_EXAMPLES = [
  EXAMPLES.capacity,
  "2 PB across 2 sites on all-flash",
  EXAMPLES.fixed,
  EXAMPLES.expand,
  "Our 9 node cluster has 24 x 20TB drives with EC 4+2. How many nodes to add to reach 5 PB?",
  EXAMPLES.throughput,
  EXAMPLES.hardware,
  "500 TB with RF3 and 20% headroom on 1U HDD nodes",
];

export function smartSize(input: string, mode: PerfMode): SmartResult | null {
  if (!input.trim()) return null;
  const p = parsePrompt(input);
  const chips: Chip[] = [];
  const notes: string[] = [];
  const read = (label: string) => chips.push({ label, kind: "read" });
  const assume = (label: string) => chips.push({ label, kind: "assumed" });
  const done = (answer: SmartAnswer): SmartResult => ({ chips, notes, unused: p.unused, answer });
  const clarify = (message: string, examples: string[]) => done({ kind: "clarify", message, examples });

  // "12 nodes per site" counts every site.
  for (const n of p.nodes) if (n.v.perSite && p.dc) n.v.count *= p.dc;

  // Shared bits.
  const scheme = p.schemes.find((s) => !s.v.change)?.v ?? p.schemes[0]?.v;
  const newScheme = p.schemes.find((s) => s.v.change && s.v !== scheme)?.v;
  if (p.dcAsked && !p.dc) return clarify(`HyperStore clusters span 1 to 4 sites; ${p.dcAsked} sites isn't an option.`, [EXAMPLES.capacity]);
  let dc: DcCount = p.dc ?? 1;
  if (!p.dc && scheme?.kind === "rf2") dc = 2;
  const dcChip = () => (p.dc ? read(SITE(dc)) : scheme?.kind === "rf2" ? read(`${SITE(2)} (from RF ${scheme.c1}+${scheme.c2})`) : assume("1 site"));
  const family: PolicyFamily = scheme ? (scheme.kind === "ec" ? "ec" : "rf") : p.family ?? "any";
  const fam = DC_POLICIES[dc].some((x) => !isEcPolicy(x)) ? family : family === "rf" ? "rf" : "ec";
  const schemeChip = () => {
    if (scheme) read(schemeLabel(scheme));
    else if (p.family) read(p.family === "ec" ? "Erasure coding" : "Replication");
  };
  const media = p.media[0]?.v;
  const ff = p.formFactors[0]?.v;
  const headroom = p.headroom ?? 0;
  if (scheme) {
    const problem = schemeProblem(scheme, dc);
    if (problem) return (schemeChip(), dcChip(), clarify(problem, [EXAMPLES.capacity]));
  }
  if (family === "rf" && dc > 2) return (dcChip(), clarify(schemeProblem({ kind: "rf", copies: 3 }, dc)!, [EXAMPLES.capacity]));

  // ── throughput ──
  if (p.read || p.write || p.plainGbs) {
    let readNeed = p.read ?? 0;
    const writeNeed = p.write ?? 0;
    if (!readNeed && !writeNeed && p.plainGbs) {
      readNeed = p.plainGbs;
      notes.push(`Read ${p.plainGbs} GB/s as a read target. Add "write" with a figure to size for writes as well.`);
    }
    if (p.gbpsWord) notes.push("Gbps and GB/s were both read as gigabytes per second.");
    if (readNeed) read(`${readNeed} GB/s read`);
    if (writeNeed) read(`${writeNeed} GB/s write`);
    if (headroom) read(`+${Math.round(headroom * 100)}% headroom`);
    const cap = p.capacities[0]?.v;
    if (cap) read(`at least ${fmtCap(cap)} usable`);
    dcChip();
    schemeChip();
    if (media) read(media === "flash" ? "Flash" : "HDD");
    else assume("HDD or flash");
    if (ff) read(ff.toUpperCase());
    const transport = p.transport ?? "tcp";
    if (p.transport) read(transport === "rdma" ? "S3 over RDMA" : "S3 over TCP");
    else assume("S3 over TCP");
    const size = p.layouts.find((l) => l.v.size)?.v.size ?? 0;
    const query: ThroughputQuery = {
      read: Math.round(readNeed * (1 + headroom) * 100) / 100,
      write: Math.round(writeNeed * (1 + headroom) * 100) / 100,
      capacity: cap ? cap.value : 0,
      capUnit: cap ? cap.unit : "PB",
      headroom: 0,
      dc,
      media: media ?? "any",
      formFactor: ff ?? "any",
      driveSize: size,
      family: fam,
      scheme,
      transport,
    };
    const all = throughputOptions(query, mode);
    return done({
      kind: "throughput",
      query,
      best: tpHighlights(all, query.media),
      total: all.length,
      href: `/throughput?${tpQueryToSearch(query)}`,
      empty: all.length ? undefined : `No catalog cluster up to ${MAX_NODES} nodes is estimated to reach that with these limits. Try fewer limits, another protection or flash.`,
    });
  }

  // ── expansion ──
  // Today's cluster comes first and the new nodes after the add word ("…, add 3 nodes"), unless the
  // counts say otherwise ("3 more nodes", "the existing 6 nodes").
  const addNodes =
    p.nodes.find((n) => n.v.added) ?? (p.addAt >= 0 ? p.nodes.find((n, i) => i > 0 && n.at > p.addAt && !n.v.existing) : undefined);
  const curNodes = p.nodes.find((n) => n !== addNodes && !n.v.added);
  const addWords = [...normalize(input).matchAll(/\b(add|adding|expand|expanding|extend|extending|grow|growing|upgrade|upgrading|scale[\s-]?out|with|plus|and)\b/g)].map((m) => m.index!);
  const boundary = addNodes
    ? Math.max(...addWords.filter((i) => i > (curNodes?.at ?? -1) && i < addNodes.at), addNodes.at - 1)
    : p.addAt > (curNodes?.at ?? -1)
      ? p.addAt
      : addWords.find((i) => i > (curNodes?.at ?? -1) && /\b(add|adding|grow|growing|expand|expanding|extend|extending)\b/.test(normalize(input).slice(i, i + 10))) ?? Infinity;
  const before = (at: number) => at < boundary;
  const wantsExpand = (p.addAt >= 0 || !!addNodes) && !!curNodes && (!!addNodes || p.capacities.length > 0 || p.existing);
  if (wantsExpand) {
    const curLayouts = p.layouts.filter((l) => before(l.at)).map((l) => l.v);
    const addLayouts = p.layouts.filter((l) => !before(l.at)).map((l) => l.v);
    const curMedia = p.media.find((t) => before(t.at))?.v;
    const curFf = p.formFactors.find((t) => before(t.at))?.v;
    const addFf = p.formFactors.find((t) => !before(t.at))?.v;
    const addMedia = p.media.find((t) => !before(t.at))?.v;
    if (!curNodes) {
      return clarify("To plan an expansion, say what the cluster has today: the node count, drives per node and drive size.", [EXAMPLES.expand]);
    }
    const curModel = matchModels(curMedia, curFf, curLayouts.find((l) => l.drives)?.drives);
    const cDrives = curLayouts.find((l) => l.drives)?.drives ?? (curFf && curModel.length ? Math.max(...curModel[0].driveCounts) : 0);
    const cSize = curLayouts.find((l) => l.size)?.size ?? 0;
    const unit = curLayouts.find((l) => l.size)?.unit ?? "TB";
    read(`Today: ${curNodes.v.count} nodes`);
    if (cDrives && cSize) read(`${cDrives} × ${cSize} ${unit} per node`);
    if (!cDrives || !cSize) {
      return clarify(
        `How are today's ${curNodes.v.count} nodes built? Add the drives per node and the drive size, e.g. "12 x 16TB".`,
        [EXAMPLES.expand]
      );
    }
    if (!curLayouts.find((l) => l.drives) && curFf) notes.push(`Took ${cDrives} drives per node from the ${curModel[0].label} node.`);
    dcChip();
    let curScheme: SchemeChoice | undefined = scheme && scheme !== newScheme ? scheme : undefined;
    if (!curScheme) {
      // The usual choice for the size: EC 4+2 from 6 nodes per site, replication below that, distributed EC for 3–4 sites.
      const perSite = curNodes.v.count / dc;
      curScheme =
        dc === 3 ? { kind: "ec", k: 5, m: 4 }
        : dc === 4 ? { kind: "ec", k: 8, m: 4 }
        : perSite >= 6 ? { kind: "ec", k: 4, m: 2 }
        : dc === 2 ? { kind: "rf2", c1: 2, c2: 1 }
        : { kind: "rf", copies: 3 };
      assume(`${schemeLabel(curScheme)} today`);
    } else read(`${schemeLabel(curScheme)} today`);
    const policy = policyFor(curScheme, dc);
    const plan: ExpansionPlan = {
      cNodes: curNodes.v.count,
      cDrives,
      cSize,
      unit,
      dc,
      policy,
      ecK: curScheme.kind === "ec" ? curScheme.k : 4,
      ecM: curScheme.kind === "ec" ? curScheme.m : 2,
      rfCopies: curScheme.kind === "rf" ? curScheme.copies : 3,
      rfDc1: curScheme.kind === "rf2" ? curScheme.c1 : curScheme.kind === "rf" ? Math.ceil(curScheme.copies / 2) : 2,
      rfDc2: curScheme.kind === "rf2" ? curScheme.c2 : curScheme.kind === "rf" ? Math.floor(curScheme.copies / 2) : 1,
      aNodes: 0,
      aDrives: addLayouts.find((l) => l.drives)?.drives ?? 0,
      aSize: addLayouts.find((l) => l.size)?.size ?? 0,
      changeScheme: false,
      nEcK: null,
      nEcM: null,
    };
    if (!availablePolicies(dc, plan.cNodes).includes(policy)) {
      return clarify(
        `${plan.cNodes} nodes across ${SITE(dc)} can't run ${schemeLabel(curScheme)}${plan.cNodes < POLICY_MIN_NODES[policy] ? `; it needs at least ${POLICY_MIN_NODES[policy]} nodes` : ""}. Check today's node count, sites and protection.`,
        [EXAMPLES.expand]
      );
    }
    // New nodes: what was said, else a catalog node of the type named, else the same as today.
    if (!plan.aDrives && (addFf || addMedia)) {
      const m = matchModels(addMedia, addFf, undefined, plan.aSize || undefined)[0];
      if (m) plan.aDrives = Math.max(...m.driveCounts);
    }
    if (!plan.aDrives && !plan.aSize) {
      plan.aDrives = cDrives;
      plan.aSize = cSize;
      assume("New nodes like today's");
    } else {
      if (!plan.aDrives) plan.aDrives = cDrives;
      if (!plan.aSize) plan.aSize = cSize;
      read(`New: ${plan.aDrives} × ${plan.aSize} ${unit} per node`);
    }
    if (newScheme) {
      if (newScheme.kind !== "ec" || !isEcPolicy(policy)) notes.push(`Changing to ${schemeLabel(newScheme)} wasn't applied: only an EC scheme can be changed to another EC scheme.`);
      else {
        plan.changeScheme = true;
        plan.nEcK = newScheme.k;
        plan.nEcM = newScheme.m;
        read(`Change to ${schemeLabel(newScheme)}`);
      }
    }
    // Either nodes to add, or a capacity to reach.
    const cap = p.capacities.find((c) => !c.v.raw)?.v ?? p.capacities[0]?.v;
    let target: number | undefined;
    let reached: boolean | undefined;
    let already = false;
    if (addNodes) {
      plan.aNodes = addNodes.v.count;
      read(`Add ${plan.aNodes} nodes`);
    } else if (cap) {
      const start = computeExpansion({ ...plan, aNodes: 0 });
      const now = start.before?.netUsableBytes ?? 0;
      const capBytes = targetBytes(cap.value, cap.unit);
      target = (cap.rel === "add" ? now + capBytes : capBytes) * (1 + headroom);
      read(cap.rel === "add" ? `Add ${fmtCap(cap)} usable` : `Reach ${fmtCap(cap)} usable`);
      if (headroom) read(`+${Math.round(headroom * 100)}% headroom`);
      if (target <= now) {
        already = true;
        plan.aNodes = 0;
      } else {
        const chassis = matchModels(undefined, addFf, plan.aDrives, plan.aSize)[0]?.nodesPerChassis ?? 1;
        const step = (dc * chassis) / gcd(dc, chassis);
        let a = step;
        while ((plan.cNodes + a) % dc !== 0) a += step;
        for (; a <= MAX_NODES; a += step) {
          const x = computeExpansion({ ...plan, aNodes: a });
          if (x.after && x.after.net >= target) break;
        }
        reached = a <= MAX_NODES;
        plan.aNodes = reached ? a : 0;
      }
      if (cap.raw) notes.push("Smart Sizer plans to net usable capacity, so the raw figure was treated as usable.");
    } else {
      return clarify("How many nodes do you want to add, or what capacity should the cluster reach?", [
        EXAMPLES.expand,
        "We have 9 nodes with 24 x 20TB and EC 4+2, grow to 5 PB",
      ]);
    }
    const x = computeExpansion(plan);
    return done({
      kind: "expand",
      plan,
      x,
      perf: expansionPerformance(plan, x, mode),
      href: `/expansion?${planToSearch(plan)}`,
      target,
      reached,
      already,
    });
  }
  const onlyAddCount = p.addAt >= 0 && p.nodes.length === 1 && p.nodes[0].at > p.addAt && !p.existing;
  if (onlyAddCount || (p.addAt >= 0 && /\b(expand|expanding|expansion|extend|extending)\b/.test(normalize(input)) && !p.capacities.length)) {
    return clarify("To plan an expansion, say what the cluster has today and what you want to add.", [EXAMPLES.expand]);
  }

  // ── fixed hardware: "what do 6 nodes with 12 x 16TB give me" ──
  const nodeTok = p.nodes[0];
  const cap = p.capacities[0]?.v;
  if (nodeTok && (!cap || p.layouts.some((l) => l.v.drives && l.v.size))) {
    const nodes = nodeTok.v.count;
    const lay = { drives: p.layouts.find((l) => l.v.drives)?.v.drives, size: p.layouts.find((l) => l.v.size)?.v.size, unit: p.layouts.find((l) => l.v.size)?.v.unit ?? ("TB" as DriveSizeUnit) };
    const models = matchModels(media ?? (lay.size ? mediaForDriveSize(lay.size, lay.unit) : undefined), ff, lay.drives, undefined);
    const model = models.length === 1 ? models[0] : ff ? models[0] : undefined;
    read(`${nodes} nodes`);
    let drives = lay.drives;
    if (!drives && model) {
      drives = Math.max(...model.driveCounts);
      read(`${model.label} · ${drives} drives`);
    }
    if (!drives) {
      return clarify(`How many drives does each of the ${nodes} nodes hold, and what size? For example "12 x 16TB", or name the node, e.g. "HDD 4U".`, [EXAMPLES.fixed]);
    }
    let size = lay.size;
    if (!size) {
      const m = model ?? matchModels(media, ff, drives)[0];
      size = m ? (m.media === "flash" ? 15.36 : 20) : 20;
      if (lay.drives) read(`${drives} drives per node`);
      assume(`${size} TB drives`);
    } else if (lay.drives) read(`${drives} × ${size} ${lay.unit}`);
    else read(`${size} ${lay.unit} drives`);
    dcChip();
    const perfMedia = media ?? model?.media ?? mediaForDriveSize(size, lay.unit);
    const prots = scheme ? protectionsFor(dc, fam, scheme) : protectionsFor(dc, fam);
    if (scheme) read(schemeLabel(scheme));
    else if (p.family) read(p.family === "ec" ? "Erasure coding" : "Replication");
    const opts: FixedOption[] = [];
    for (const pr of prots) {
      const input: CalculatorInput = { nodes, drivesPerNode: drives, driveSize: size, driveSizeUnit: lay.unit, ...pr.input };
      const result = calculate(input);
      if (scheme ? false : result.warnings.length > 0) continue;
      opts.push({
        input,
        result,
        perf: estimatePerformance(nodes, drives, pr.input, mode, perfMedia, p.transport ?? "tcp"),
        model,
        tolerates: pr.tolerates,
        siteLoss: pr.siteLoss,
        perDc: pr.perDc,
        scheme: policyShortName(input),
        href: sizerLink(input),
      });
    }
    // With no protection named, recommend: most usable among schemes that keep a spare node per site.
    let ranked = opts;
    if (!scheme) {
      const withSpare = opts.filter((o) => o.result.nodesPerDcFloor >= o.perDc + SPARE_NODES_PER_DC && o.tolerates >= 2);
      ranked = (withSpare.length ? withSpare : opts).sort((a, b) => b.result.netUsableBytes - a.result.netUsableBytes || b.tolerates - a.tolerates).slice(0, 3);
      if (ranked.length) notes.push("No protection was named, so these are the schemes that give the most usable capacity while keeping a spare node per site.");
    }
    const target = cap ? targetBytes(cap.value, cap.unit) : undefined;
    if (cap) read(`Target ${fmtCap(cap)}`);
    return done({
      kind: "fixed",
      options: ranked,
      picked: !!scheme,
      target,
      empty: ranked.length
        ? undefined
        : `${nodes} nodes across ${SITE(dc)} can't run ${scheme ? schemeLabel(scheme) : "any protection"}. ${dc > 1 && nodes % dc ? `Every site needs the same number of nodes.` : `Erasure coding needs at least 5 nodes and replication at least 3.`}`,
    });
  }

  // ── capacity target ──
  if (cap) {
    const need = targetBytes(cap.value, cap.unit) * (1 + headroom);
    read(`${fmtCap(cap)} ${cap.raw ? "(read as usable)" : "usable"}`);
    if (cap.raw) notes.push("Smart Sizer plans to net usable capacity, so the raw figure was treated as usable.");
    if (headroom) read(`+${Math.round(headroom * 100)}% headroom`);
    dcChip();
    schemeChip();
    const layout = p.layouts.find((l) => l.v.size)?.v;
    const mediaPick = media ?? (layout?.size ? mediaForDriveSize(layout.size, layout.unit) : undefined);
    if (mediaPick) read(mediaPick === "flash" ? "Flash" : "HDD");
    else assume("HDD");
    if (ff) read(ff.toUpperCase());
    if (layout?.size) read(`${layout.size} TB drives`);
    const query: PlannerQuery = {
      target: Math.round((need / targetBytes(1, cap.unit)) * 1000) / 1000,
      unit: cap.unit,
      dc,
      media: mediaPick ?? "hdd",
      formFactor: ff && HARDWARE_MODELS.some((m) => m.media === (mediaPick ?? "hdd") && m.formFactor === ff) ? ff : "any",
      driveSize: layout?.size ?? 0,
      family: fam,
      scheme,
    };
    if (ff && query.formFactor === "any") notes.push(`There is no ${(mediaPick ?? "hdd") === "flash" ? "flash" : "HDD"} ${ff.toUpperCase()} node, so every chassis was considered.`);
    let all = planOptions(query);
    let fixedNodes: number | undefined;
    if (p.nodes[0]) {
      fixedNodes = p.nodes[0].v.count;
      read(`${fixedNodes} nodes`);
      all = all
        .filter((o) => o.input.nodes <= fixedNodes!)
        .map((o) => {
          const input = { ...o.input, nodes: fixedNodes! };
          const result = calculate(input);
          return { ...o, input, result, overshoot: result.netUsableBytes / need - 1 };
        })
        .filter((o) => o.result.warnings.length === 0 && o.result.netUsableBytes >= need);
    }
    const best = highlights(all);
    return done({
      kind: "capacity",
      query,
      need,
      best,
      total: all.length,
      fixedNodes,
      plannerHref: `/new?${queryToSearch(query)}`,
      empty: all.length
        ? undefined
        : fixedNodes
          ? `No catalog layout reaches ${fmtCap(cap)} with ${fixedNodes} nodes${scheme ? ` on ${schemeLabel(scheme)}` : ""}. Try more nodes, bigger drives or another protection.`
          : `Nothing in the catalog reaches that within ${MAX_NODES} nodes with these limits.`,
    });
  }

  // ── hardware guide ──
  if (media || ff || p.wantsSpecs) {
    const lay = p.layouts[0]?.v;
    const models = matchModels(media, ff, lay?.drives, lay?.size);
    if (media) read(media === "flash" ? "Flash" : "HDD");
    if (ff) read(ff.toUpperCase());
    if (models.length) return done({ kind: "hardware", models, nodes: nodeTok?.v.count, size: lay?.size, drives: lay?.drives });
    return clarify("There's no catalog node like that. HDD comes in 1U, 2U and 4U, flash in 1U and 2U.", [EXAMPLES.hardware]);
  }

  return clarify("Tell me what you need: a capacity, the hardware you have, an expansion, or a throughput target.", [
    EXAMPLES.capacity,
    EXAMPLES.fixed,
    EXAMPLES.expand,
    EXAMPLES.throughput,
  ]);
}

function policyFor(s: SchemeChoice, dc: DcCount): PolicyType {
  if (s.kind === "ec") return dc === 1 ? "EC_1DC" : dc === 2 ? "EC_REPLICATED_2DC" : dc === 3 ? "EC_DISTRIBUTED_3DC" : "EC_DISTRIBUTED_4DC";
  return dc === 1 ? "RF_1DC" : "RF_2DC";
}

export type { PlanOption, Highlight };
