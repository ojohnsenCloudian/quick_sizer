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
  EC_DISTRIBUTED_4DC_PRESETS,
  EC_DISTRIBUTED_PRESETS,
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

// ── vocabulary ───────────────────────────────────────────────────────────────

/**
 * Every word the reader knows, grouped by meaning. The patterns below are built from these lists, and spelling
 * fixes aim at them, so teaching it a new word ("spindles", "geo sites") means adding it here.
 * A space or hyphen in an entry matches a space, a hyphen or nothing ("data center", "data-center", "datacenter").
 */
export const WORDS = {
  site: ["data center", "data centers", "data centre", "data centres", "dc", "dcs", "site", "sites", "location", "locations",
    "region", "regions", "zone", "zones", "az", "azs", "availability zone", "availability zones"],
  node: ["node", "nodes", "server", "servers", "appliance", "appliances", "machine", "machines", "box", "boxes"],
  drive: ["drive", "drives", "disk", "disks", "hdds", "ssds", "nvmes", "spindle", "spindles"],
  flash: ["all-flash", "flash", "nvme", "ssd", "ssds", "qlc", "tlc"],
  hdd: ["hard disk", "hard disks", "hard drive", "hard drives", "spinning disk", "spinning disks", "spinning drive", "spinning drives",
    "spinning", "spinners", "hdd", "hdds", "nl-sas", "sas", "sata", "disk-based"],
  rdma: ["rdma", "roce v2", "roce", "infiniband"],
  tcp: ["tcp/ip", "tcp"],
  ec: ["erasure coding", "erasure coded", "erasure code", "ec"],
  rf: ["replication", "replicated", "replicas", "replica", "mirrored", "mirroring", "mirrors", "mirror", "copies"],
  read: ["reads", "read", "reading", "gets", "get", "downloads", "download", "retrieval", "restores", "restore"],
  write: ["writes", "write", "writing", "puts", "put", "uploads", "upload", "ingestion", "ingest", "backups", "backup"],
  add: ["add", "adding", "added", "expand", "expanding", "expansion", "extend", "extending", "grow", "growing",
    "scale-out", "scaling-out", "upgrade", "upgrading"],
  more: ["more", "new", "additional", "extra", "another"],
  existing: ["existing", "current", "old", "today's"],
  not: ["no", "not", "without", "avoid", "avoiding", "exclude", "excluding", "except", "never", "non", "don't want", "don't use",
    "don't need", "do not want", "do not use", "do not need", "rather than", "instead of", "other than"],
  atMost: ["at most", "up to", "no more than", "not more than", "a maximum of", "maximum of", "maximum", "max"],
  below: ["fewer than", "less than", "under", "below"],
  atLeast: ["at least", "no fewer than", "no less than", "a minimum of", "minimum of", "minimum", "min"],
  above: ["more than", "over", "above"],
} as const;

const esc = (w: string) => w.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
/** A non-capturing alternation of the words, longest first so "hard drives" wins over "hard". */
const alt = (words: readonly string[]) =>
  `(?:${[...words].sort((a, b) => b.length - a.length).map((w) => esc(w).replace(/[ -]/g, "[\\s-]*")).join("|")})`;

const SMALL: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
};
const TENS: Record<string, number> = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };

// ── spelling ─────────────────────────────────────────────────────────────────

/** Words a misspelling can be corrected to: the single words above plus the unit and protection words. */
const TARGETS = new Set([
  ...Object.values(WORDS).flat().filter((w) => /^[a-z]{4,}$/.test(w)),
  ...Object.keys(SMALL), ...Object.keys(TENS),
  "petabyte", "petabytes", "terabyte", "terabytes", "pebibyte", "pebibytes", "tebibyte", "tebibytes", "gigabytes",
  "erasure", "coding", "parity", "headroom", "throughput", "bandwidth", "capacity", "usable", "cluster", "distributed",
  "specs", "specifications", "triple", "double", "single", "across", "center", "centre", "centers", "centres", "datacenter",
  "datacenters", "data", "separate", "replicate", "terabyte", "petabytes",
].filter((w) => w.length >= 4));

/** Ordinary words that sit one letter away from a sizing word and must be left as they are. */
const COMMON = new Set(
  `sizes sized sides side notes note modes mode codes code coded nose noses nods rides ride wire wires wrote written writer
  reader ready really real rear head heads road roads reed reads copy cope coping copied drove driven driver drivers dives diver
  dries risk risks disc discs desk desks dusk flush flesh fresh flask clash slash cash crash hard card cards yard sits cites bites
  rites suite suites spite books rack racks shelf units unit cost costs price budget speed fast slow large small plus minus times
  then than them they there their these those this that what when where while white serve served serves nerves sever never
  cookies regions religion tones bones cones ones done none gone tone lone phase phases party purity replay minor expend expert
  glow grew extent extended exiting exciting exists currency simple singles singer tripe date dates spanning santa lead dead bread
  later back coming going doing being make made takes take taken drawn draw ready ahead bead mead write's wired fire fires hire
  hires tire tires mire wise rise rises side's nice mice node's needed needs mixed mix fixed fix ideas idea rate rates gate gates
  cluster's sale sales sole soles save saves safe some same came come home hope rope pope zone's own owns town towns down`.split(/\s+/)
);

/** Damerau–Levenshtein distance, capped: anything above `max` returns max + 1. */
function distance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    let rowMin = Infinity;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      rowMin = Math.min(rowMin, d[i][j]);
    }
    if (rowMin > max) return max + 1;
  }
  return d[a.length][b.length];
}

const SHORT_DOMAIN = new Set(["pb", "tb", "pib", "tib", "gb", "ec", "rf", "dc", "dcs", "hdd", "ssd", "u", "x", "gbs"]);

/**
 * Corrects near-miss spellings of sizing words ("petabye", "erasure codng"). Only a word next to a number or another
 * sizing word is touched, and never a known English word, so "notes on drive sizes" stays as written.
 */
export function fixSpelling(lower: string): { text: string; fixes: { from: string; to: string }[] } {
  const toks = [...lower.matchAll(/[a-z][a-z']*|\d[\d.+:x]*/g)];
  const known = (w: string) => TARGETS.has(w) || STOP.has(w) || COMMON.has(w);
  const domain = (w: string) => /^\d/.test(w) || TARGETS.has(w) || SHORT_DOMAIN.has(w) || /^\d*(pb|tb|u)$/.test(w);
  const fixes: { from: string; to: string; at: number }[] = [];
  toks.forEach((t, i) => {
    const w = t[0];
    if (w.length < 4 || /[\d']/.test(w) || known(w)) return;
    const near = [toks[i - 1], toks[i + 1]].some((n) => n && domain(n[0]));
    if (!near) return;
    const max = w.length >= 7 ? 2 : 1;
    let best: string | undefined;
    let bestD = max + 1;
    for (const target of TARGETS) {
      const dd = distance(w, target, max);
      if (dd < bestD) {
        bestD = dd;
        best = target;
      }
    }
    if (best) fixes.push({ from: w, to: best, at: t.index! });
  });
  let text = lower;
  for (const f of [...fixes].reverse()) text = text.slice(0, f.at) + f.to + text.slice(f.at + f.from.length);
  return { text, fixes: fixes.map(({ from, to }) => ({ from, to })) };
}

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
  /** "at least 10 nodes", "no more than 8 nodes". */
  minNodes?: number;
  maxNodes?: number;
  schemes: Tok<SchemeChoice & { change: boolean }>[];
  family?: Exclude<PolicyFamily, "any">;
  dc?: DcCount;
  dcAsked?: number;
  media: Tok<DriveMedia>[];
  formFactors: Tok<FormFactor>[];
  transport?: PerfTransport;
  /** What was ruled out: "no flash", "not 4U", "without replication". */
  not: { media?: DriveMedia; ff: FormFactor[]; transport?: PerfTransport; family?: Exclude<PolicyFamily, "any"> };
  headroom?: number;
  /** Where the first "add / expand / grow" word is, or -1. */
  addAt: number;
  existing: boolean;
  wantsSpecs: boolean;
  gbpsWord: boolean;
  /** Spelling corrections made before reading. */
  fixes: { from: string; to: string }[];
  /** Words that weren't used, for "Didn't use: …". */
  unused: string[];
}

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
    .replace(/\b(\d+(?:\.\d+)?)\s*k\s+(tb|tib)\b/g, (_, n, u) => `${Number(n) * 1000} ${u}`)
    // "6-node", "3-site", "2-way": the count and the word, apart.
    .replace(/(\d)-([a-z])/g, "$1 $2");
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

const MEDIA_WORD = `(?:${alt(WORDS.flash)}|${alt(WORDS.hdd)}|data)`;
const DRIVE_WORD = alt(WORDS.drive);
const NODE_WORD = alt(WORDS.node);
const SITE_WORD = alt(WORDS.site);
const READ_WORD = alt(WORDS.read);
const WRITE_WORD = alt(WORDS.write);
const NUM = "(\\d+(?:\\.\\d+)?)";
const INT = "(\\d{1,4})";
/** Up to three describing words between a count and "nodes": "6 new hdd 4u nodes". */
const NODE_MODS = "((?:(?:[a-z][a-z'-]*|[124]u)\\s+){0,4}?)";
const FF_RE = "([124])\\s*-?\\s*(?:u|ru|rack\\s*units?)\\b";

export function parsePrompt(input: string): ParsedPrompt {
  const spelled = fixSpelling(input.toLowerCase());
  const text = normalize(spelled.text);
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
  const is = (words: readonly string[], w: string) => new RegExp(`^${alt(words)}$`).test(w);

  const p: ParsedPrompt = {
    capacities: [],
    layouts: [],
    nodes: [],
    schemes: [],
    media: [],
    formFactors: [],
    not: { ff: [] },
    addAt: -1,
    existing: false,
    wantsSpecs: false,
    gbpsWord: /\bgbps\b/.test(input.toLowerCase()),
    fixes: spelled.fixes,
    unused: [],
  };

  /** Hardware words inside a node phrase ("6 hdd 4u nodes") still count. */
  const nodeHardware = (mods: string, at: number) => {
    const ff = mods.match(/\b([124])u\b/);
    if (ff) p.formFactors.push({ at, v: `${ff[1]}u` as FormFactor });
    if (new RegExp(`\\b${alt(WORDS.flash)}\\b`).test(mods)) p.media.push({ at, v: "flash" });
    else if (new RegExp(`\\b${alt(WORDS.hdd)}\\b`).test(mods)) p.media.push({ at, v: "hdd" });
  };

  // ── ruled out: "no flash", "without replication", "not 4U", "no RDMA" ──
  run([
    [
      new RegExp(
        `\\b${alt(WORDS.not)}[\\s-]+(?:(?:any|the|a|an|to|use|using|of|on|with|need|want|for)\\s+){0,3}` +
          `(?:(${alt(WORDS.flash)})|(${alt(WORDS.hdd)})|${FF_RE}|(${alt(WORDS.rdma)})|(${alt(WORDS.tcp)})|(${alt(WORDS.ec)})|(${alt(WORDS.rf)}))(?![a-z])`
      ),
      (m) => {
        if (m[1]) p.not.media = "flash";
        else if (m[2]) p.not.media = "hdd";
        else if (m[3]) p.not.ff.push(`${m[3]}u` as FormFactor);
        else if (m[4]) p.not.transport = "rdma";
        else if (m[5]) p.not.transport = "tcp";
        else if (m[6]) p.not.family = "ec";
        else if (m[7]) p.not.family = "rf";
      },
    ],
  ]);

  // ── throughput ──
  const hasGbs = /\bgbs\b/.test(work);
  run([
    [new RegExp(`${NUM}\\s*\\/\\s*${NUM}\\s*gbs\\s*(?:of\\s+)?(?:${READ_WORD}\\s*(?:\\/|and|&)\\s*${WRITE_WORD}|r\\s*\\/\\s*w)`), (m) => {
      p.read = Number(m[1]);
      p.write = Number(m[2]);
    }],
    [new RegExp(`${NUM}\\s*gbs\\s*(?:of\\s+)?(?:for\\s+)?(?:both\\s+)?${READ_WORD}\\s*(?:and|&|\\/|or)\\s*${WRITE_WORD}`), (m) => {
      p.read = p.write = Number(m[1]);
    }],
    [new RegExp(`\\b(${READ_WORD}|${WRITE_WORD})\\s*(?:throughput|speed|bandwidth|performance|rate)?\\s*(?:of|at|:|=|is|to|around|about|~|needs?\\s+to\\s+be|should\\s+be|must\\s+be)?\\s*(?:at\\s+least\\s+|>\\s*|~\\s*)?${NUM}\\s*(gbs)?`), (m) => {
      if (!m[3] && !hasGbs) return false;
      // "20 GB/s read 10 GB/s write": this "read" belongs to the 20 before it, not the 10 after.
      if (new RegExp(`${NUM}\\s*gbs\\s*(?:of\\s+)?$`).test(before(m.index, 24))) return false;
      if (is(WORDS.read, m[1])) p.read = Number(m[2]);
      else p.write = Number(m[2]);
    }],
    [new RegExp(`${NUM}\\s*gbs\\s*(?:of\\s+)?(?:aggregate\\s+|sustained\\s+|total\\s+|client\\s+|s3\\s+)?(?:throughput\\s+|bandwidth\\s+)?(?:for\\s+)?(${READ_WORD}|${WRITE_WORD})?`), (m) => {
      const v = Number(m[1]);
      if (m[2]) {
        if (is(WORDS.read, m[2])) p.read = v;
        else p.write = v;
        return;
      }
      // "read" or "write" just before the number: look back a little.
      const back = before(m.index, 20);
      if (new RegExp(`${WRITE_WORD}\\W*$`).test(back)) p.write = v;
      else if (new RegExp(`${READ_WORD}\\W*$`).test(back)) p.read = v;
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
  const setDc = (n: number) => {
    p.dcAsked = n;
    if (n >= 1 && n <= 4) p.dc = n as DcCount;
  };
  run([
    [new RegExp(`\\b(\\d)\\s*(?:-\\s*)?(?:separate\\s+|different\\s+|geo(?:graphic)?\\s+)?${SITE_WORD}\\b`), (m) => setDc(Number(m[1]))],
    [new RegExp(`\\b(?:single|a)\\s*-?\\s*${SITE_WORD}\\b`), () => setDc(1)],
    [new RegExp(`\\b${SITE_WORD}\\s*(?:count)?\\s*(?:of|:|=)\\s*(\\d)\\b`), (m) => setDc(Number(m[1]))],
  ]);

  // ── node-count limits: "at most 8 nodes", "at least 10 servers", "8 nodes or fewer" ──
  run([
    [new RegExp(`\\b(?:(${alt(WORDS.atMost)})|(${alt(WORDS.below)})|(${alt(WORDS.atLeast)})|(${alt(WORDS.above)}))\\s+${INT}\\s+${NODE_MODS}${NODE_WORD}\\b`), (m) => {
      const n = Number(m[5]);
      if (m[1]) p.maxNodes = n;
      else if (m[2]) p.maxNodes = n - 1;
      else if (m[3]) p.minNodes = n;
      else p.minNodes = n + 1;
      nodeHardware(m[6] ?? "", m.index);
    }],
    [new RegExp(`\\b${INT}\\s+${NODE_MODS}${NODE_WORD}\\s+(?:(at\\s+most|max(?:imum)?|or\\s+(?:fewer|less))|(at\\s+least|min(?:imum)?|or\\s+more))\\b`), (m) => {
      if (m[3]) p.maxNodes = Number(m[1]);
      else p.minNodes = Number(m[1]);
      nodeHardware(m[2] ?? "", m.index);
    }],
  ]);

  // ── node counts ──
  const addMods = new RegExp(`\\b${alt(WORDS.more)}\\b`);
  const curMods = new RegExp(`\\b${alt(WORDS.existing)}\\b`);
  run([
    [new RegExp(`\\b${INT}\\s+${NODE_MODS}${NODE_WORD}\\b`), (m) => {
      const mods = m[2] ?? "";
      // Skip "per node" style phrases.
      if (/\b(per|each|a)\s*$/.test(mods)) return false;
      const ahead = after(m.index, m[0].length, 30);
      const back = before(m.index, 24);
      const perSite = /^\s*(?:per|in\s+each|at\s+each|each|in\s+every|a)\s+(?:site|dc|data\s*cent\w+|datacent\w+|location|region)/.test(ahead);
      // "add 3 nodes" adds them; "my 6-node cluster", "the existing 6 nodes" are today's.
      const added = addMods.test(mods) || /\b(?:add|adding|added|plus|another)\s*$/.test(back);
      const existing = curMods.test(mods) || /\b(?:my|our|the\s+existing|the\s+current|today's)\s*$/.test(back) || /^\s*(?:cluster|system|setup|deployment)\b/.test(ahead);
      p.nodes.push({ at: m.index, v: { count: Number(m[1]), added, existing, perSite } });
      nodeHardware(mods, m.index);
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
    // "2 copies in each site", "2 replicas per DC": that many copies at every site.
    [/\b(\d)\s*(?:x\s*)?(?:-?\s*way\s+)?(?:copies|replicas)\s+(?:(?:in|at|on)\s+)?(?:each|every|both|per)\b/, (m) => {
      const n = Number(m[1]);
      pushScheme(m.index, { kind: "rf2", c1: n, c2: n });
    }],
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
  if (new RegExp(`\\b${alt(WORDS.ec)}\\b`).test(work)) p.family = "ec";
  else if (new RegExp(`\\b${alt(WORDS.rf)}\\b`).test(work)) p.family = "rf";
  work = work.replace(new RegExp(`\\b(?:${alt(WORDS.ec)}|${alt(WORDS.rf)}|distributed|protection|policy|scheme)\\b`, "g"), (w) => " ".repeat(w.length));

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
    [new RegExp(`\\b${alt(WORDS.flash)}\\b`), (m) => void p.media.push({ at: m.index, v: "flash" })],
    [new RegExp(`\\b${alt(WORDS.hdd)}\\b`), (m) => void p.media.push({ at: m.index, v: "hdd" })],
    [new RegExp(`\\b${FF_RE}`), (m) => void p.formFactors.push({ at: m.index, v: `${m[1]}u` as FormFactor })],
    [new RegExp(`\\b(?:s3\\s+(?:over\\s+)?)?${alt(WORDS.rdma)}\\b`), () => void (p.transport = "rdma")],
    [new RegExp(`\\b(?:s3\\s+(?:over\\s+)?)?${alt(WORDS.tcp)}\\b`), () => void (p.transport = p.transport ?? "tcp")],
    [/\b(\d+)\s*%\s*(?:of\s+)?(?:more\s+)?(?:headroom|growth|buffer|extra|margin|spare|reserve|on\s+top|overhead|safety)/, (m) => void (p.headroom = Number(m[1]) / 100)],
    [/\b(?:headroom|growth|buffer|margin|reserve)\s*(?:of)?\s*(\d+)\s*%/, (m) => void (p.headroom = Number(m[1]) / 100)],
    [/\+\s*(\d+)\s*%/, (m) => void (p.headroom = Number(m[1]) / 100)],
  ]);
  // What was ruled out decides what's left: "no flash" is HDD, "no RDMA" is TCP, "no replication" is EC.
  if (!p.media.length && p.not.media) p.media.push({ at: -1, v: p.not.media === "flash" ? "hdd" : "flash" });
  p.media = p.media.filter((t) => t.v !== p.not.media);
  if (p.not.transport && (!p.transport || p.transport === p.not.transport)) p.transport = p.not.transport === "rdma" ? "tcp" : "rdma";
  if (p.not.family && !p.family) p.family = p.not.family === "ec" ? "rf" : "ec";
  p.formFactors = p.formFactors.filter((t) => !p.not.ff.includes(t.v));

  // ── intent ──
  const addRe = new RegExp(`\\b${alt(WORDS.add)}\\b|\\b(?:more|additional|extra|new)\\s+(?:\\w+\\s+){0,2}nodes?\\b`);
  const am = addRe.exec(text);
  p.addAt = am ? am.index : -1;
  p.existing = /\b(?:our|my)\s+(?:[\w-]+\s+){0,3}(?:cluster|system|setup|install\w*)\b|\b(existing|current(?:ly)?|already\s+(?:have|run|own|got)|today|in\s+production|our\s+cluster|my\s+cluster|we\s+(?:have|run|own|got)|i\s+(?:have|run|own|got)|have\s+got)\b/.test(text);
  p.wantsSpecs = /\b(specs?|specifications?|cpus?|processors?|memory|ram|cores?|nics?|networking|power\s+suppl\w*|psus?|datasheet|data\s+sheet|tell\s+me\s+about|hardware\s+guide|bandwidth|boot\s+drives?|metadata\s+drives?|look\s+like)\b/.test(text);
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
  convert existing current currently our needs specs spec specification specifications details has with into look looks like node
  nodes today currently fewer less more instead rather prefer preferred maybe about want wanted`.split(/\s+/)
);

// ── answers ──────────────────────────────────────────────────────────────────

/** What a chip changes when it's clicked. */
export type ChipField = "dc" | "prot" | "media" | "ff" | "tr" | "ds";

export interface Chip {
  label: string;
  /** "assumed": filled in because the prompt didn't say. "set": changed with the chip's menu. */
  kind: "read" | "assumed" | "set";
  field?: ChipField;
}

/** Corrections made with the chips' menus; they win over what the prompt says. Kept in the page link. */
export interface SmartOverrides {
  dc?: DcCount;
  /** "any", or a scheme key such as "ec:4+2", "rf:3", "rf2:2+1" (see protKey). */
  prot?: string;
  media?: DriveMedia | "any";
  ff?: FormFactor | "any";
  tr?: PerfTransport;
  /** Drive size in TB; 0 = any. */
  ds?: number;
}

/** The values the answer used, for the chips' menus. */
export interface SmartCurrent {
  dc: DcCount;
  prot: string;
  media: DriveMedia | "any";
  ff: FormFactor | "any";
  tr: PerfTransport;
  ds: number;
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
  current: SmartCurrent;
}

const fmtCap = (c: Capacity) => `${c.value.toLocaleString("en-US")} ${c.unit}`;
const SITE = (n: number) => `${n} site${n === 1 ? "" : "s"}`;

export function schemeLabel(s: SchemeChoice): string {
  if (s.kind === "ec") return `EC ${s.k}+${s.m}`;
  if (s.kind === "rf") return `RF${s.copies}`;
  return `RF ${s.c1}+${s.c2}`;
}

/** "ec:4+2", "rf:3", "rf2:2+1", or "any" with no scheme. */
export function protKey(s?: SchemeChoice): string {
  if (!s) return "any";
  if (s.kind === "ec") return `ec:${s.k}+${s.m}`;
  if (s.kind === "rf") return `rf:${s.copies}`;
  return `rf2:${s.c1}+${s.c2}`;
}

export function parseProtKey(key: string): SchemeChoice | undefined {
  const m = /^(ec|rf|rf2):(\d{1,2})(?:\+(\d{1,2}))?$/.exec(key);
  if (!m) return undefined;
  const a = Number(m[2]);
  const b = Number(m[3]);
  if (m[1] === "rf") return { kind: "rf", copies: a };
  if (!m[3]) return undefined;
  return m[1] === "ec" ? { kind: "ec", k: a, m: b } : { kind: "rf2", c1: a, c2: b };
}

/** The choices a chip's menu offers, given what the answer used. */
export function chipChoices(field: ChipField, r: SmartResult): { value: string; label: string }[] {
  const cur = r.current;
  const kind = r.answer.kind;
  const any = kind !== "fixed" && kind !== "expand";
  switch (field) {
    case "dc":
      return ([1, 2, 3, 4] as const).map((n) => ({ value: String(n), label: SITE(n) }));
    case "prot": {
      const ec: SchemeChoice[] =
        cur.dc === 3 ? EC_DISTRIBUTED_PRESETS.map((e) => ({ kind: "ec", k: e.k, m: e.m }))
        : cur.dc === 4 ? EC_DISTRIBUTED_4DC_PRESETS.map((e) => ({ kind: "ec", k: e.k, m: e.m }))
        : [[4, 2], [5, 2], [6, 3], [8, 2], [8, 3], [8, 4], [10, 4], [12, 4]].map(([k, m]) => ({ kind: "ec", k, m }));
      const rf: SchemeChoice[] =
        cur.dc === 1 ? [{ kind: "rf", copies: 2 }, { kind: "rf", copies: 3 }]
        : cur.dc === 2 ? [{ kind: "rf2", c1: 1, c2: 1 }, { kind: "rf2", c1: 2, c2: 1 }, { kind: "rf2", c1: 2, c2: 2 }]
        : [];
      const list = [...ec, ...rf].map((s) => ({ value: protKey(s), label: schemeLabel(s) }));
      const now = parseProtKey(cur.prot);
      if (now && !list.some((c) => c.value === cur.prot)) list.unshift({ value: cur.prot, label: schemeLabel(now) });
      return [{ value: "any", label: kind === "expand" ? "Usual for the size" : "Best fit" }, ...list];
    }
    case "media":
      return [
        ...(kind === "throughput" ? [{ value: "any", label: "HDD or flash" }] : []),
        { value: "hdd", label: "HDD" },
        { value: "flash", label: "Flash" },
      ];
    case "ff": {
      const ffs = [...new Set(HARDWARE_MODELS.filter((m) => cur.media === "any" || m.media === cur.media).map((m) => m.formFactor))];
      return [{ value: "any", label: "Any chassis" }, ...ffs.map((f) => ({ value: f, label: f.toUpperCase() }))];
    }
    case "tr":
      return [
        { value: "tcp", label: "S3 over TCP" },
        { value: "rdma", label: "S3 over RDMA" },
      ];
    case "ds": {
      const sizes = [
        ...new Set(
          HARDWARE_MODELS.filter((m) => (cur.media === "any" || m.media === cur.media) && (cur.ff === "any" || m.formFactor === cur.ff)).flatMap((m) => m.sizeOptions)
        ),
      ].sort((a, b) => a - b);
      return [...(any ? [{ value: "0", label: "Any drive size" }] : []), ...sizes.map((n) => ({ value: String(n), label: `${n} TB drives` }))];
    }
  }
}

/** Whether the answer's value for a field still works with the others (EC 4+2 doesn't after moving to 3 sites). */
export function stillValid(field: ChipField, r: SmartResult): boolean {
  const cur = r.current;
  if (field === "prot") {
    const s = parseProtKey(cur.prot);
    return !s || !schemeProblem(s, cur.dc);
  }
  if (field === "ff" || field === "ds") return chipChoices(field, r).some((c) => c.value === String(cur[field]));
  return true;
}

/** Parses chip edits from the page link, dropping anything that isn't a valid value. */
export function overridesFromParams(get: (k: string) => string | null | undefined): SmartOverrides {
  const o: SmartOverrides = {};
  const dc = Number(get("dc"));
  if ([1, 2, 3, 4].includes(dc)) o.dc = dc as DcCount;
  const prot = get("prot");
  if (prot && (prot === "any" || parseProtKey(prot))) o.prot = prot;
  const media = get("media");
  if (media === "hdd" || media === "flash" || media === "any") o.media = media;
  const ff = get("ff");
  if (ff === "1u" || ff === "2u" || ff === "4u" || ff === "any") o.ff = ff;
  const tr = get("tr");
  if (tr === "tcp" || tr === "rdma") o.tr = tr;
  const ds = get("ds");
  if (ds && /^\d+(\.\d+)?$/.test(ds) && Number(ds) <= 100) o.ds = Number(ds);
  return o;
}

export const OVERRIDE_KEYS: ChipField[] = ["dc", "prot", "media", "ff", "tr", "ds"];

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

const lcm = (a: number, b: number) => (a * b) / gcd(a, b);

export function smartSize(input: string, mode: PerfMode, overrides: SmartOverrides = {}): SmartResult | null {
  if (!input.trim()) return null;
  const p = parsePrompt(input);
  const ov = overrides;
  const chips: Chip[] = [];
  const notes: string[] = [];
  const chip = (label: string, kind: "read" | "assumed", field?: ChipField) =>
    chips.push({ label, kind: field && ov[field] !== undefined ? "set" : kind, field });
  const read = (label: string, field?: ChipField) => chip(label, "read", field);
  const assume = (label: string, field?: ChipField) => chip(label, "assumed", field);

  // ── chip edits win over the prompt ──
  if (ov.dc) {
    p.dc = ov.dc;
    p.dcAsked = ov.dc;
  }
  if (ov.prot) {
    const keep = p.schemes.filter((s) => s.v.change);
    const s = parseProtKey(ov.prot);
    p.schemes = s ? [{ at: -1, v: { ...s, change: false } }, ...keep] : keep;
    if (!s) p.family = undefined;
  }
  if (ov.media) p.media = ov.media === "any" ? [] : [{ at: -1, v: ov.media }];
  if (ov.ff) {
    p.formFactors = ov.ff === "any" ? [] : [{ at: -1, v: ov.ff }];
    p.not.ff = [];
  }
  if (ov.tr) p.transport = ov.tr;
  if (ov.ds !== undefined) {
    const sized = p.layouts.filter((l) => l.v.size);
    if (!ov.ds) for (const l of sized) l.v = { ...l.v, size: undefined };
    else if (sized.length) for (const l of sized) l.v = { ...l.v, size: ov.ds, unit: "TB" };
    else p.layouts.push({ at: -1, v: { size: ov.ds, unit: "TB" } });
    p.layouts = p.layouts.filter((l) => l.v.size || l.v.drives);
  }

  if (p.fixes.length)
    notes.push(`Read ${p.fixes.map((f) => `“${f.from}” as “${f.to}”`).join(", ")}.`);

  // "12 nodes per site" counts every site.
  for (const n of p.nodes) if (n.v.perSite && p.dc) n.v.count *= p.dc;

  // Shared bits.
  const scheme = p.schemes.find((s) => !s.v.change)?.v ?? p.schemes[0]?.v;
  const newScheme = p.schemes.find((s) => s.v.change && s.v !== scheme)?.v;
  let dc: DcCount = p.dc ?? 1;
  if (!p.dc && scheme?.kind === "rf2") dc = 2;
  const current: SmartCurrent = { dc, prot: protKey(scheme), media: "any", ff: p.formFactors[0]?.v ?? "any", tr: p.transport ?? "tcp", ds: 0 };
  const done = (answer: SmartAnswer): SmartResult => ({ chips, notes, unused: p.unused, answer, current: { ...current } });
  const clarify = (message: string, examples: string[]) => done({ kind: "clarify", message, examples });
  if (p.dcAsked && !p.dc) return clarify(`HyperStore clusters span 1 to 4 sites; ${p.dcAsked} sites isn't an option.`, [EXAMPLES.capacity]);

  const dcChip = () =>
    p.dc ? read(SITE(dc), "dc") : scheme?.kind === "rf2" ? read(`${SITE(2)} (from RF ${scheme.c1}+${scheme.c2})`, "dc") : assume("1 site", "dc");
  const family: PolicyFamily = scheme ? (scheme.kind === "ec" ? "ec" : "rf") : p.family ?? "any";
  const fam = DC_POLICIES[dc].some((x) => !isEcPolicy(x)) ? family : family === "rf" ? "rf" : "ec";
  const notFamily = p.not.family && !scheme ? ` (no ${p.not.family === "ec" ? "erasure coding" : "replication"})` : "";
  const schemeChip = (assumeAny = true) => {
    if (scheme) read(schemeLabel(scheme), "prot");
    else if (p.family) read((p.family === "ec" ? "Erasure coding" : "Replication") + notFamily, "prot");
    else if (assumeAny) assume("Best-fit protection", "prot");
  };
  const mediaLabel = (m: DriveMedia) => (m === "flash" ? "Flash" : "HDD") + (p.not.media && p.not.media !== m ? ` (no ${p.not.media === "flash" ? "flash" : "HDD"})` : "");
  const media = p.media[0]?.v;
  const ff = p.formFactors[0]?.v;
  const ffChip = () => {
    if (ff) read(ff.toUpperCase(), "ff");
    else if (p.not.ff.length) read(`Not ${p.not.ff.map((f) => f.toUpperCase()).join(" or ")}`, "ff");
    else assume("Any chassis", "ff");
  };
  const boundsChips = () => {
    if (p.minNodes) read(`At least ${p.minNodes} nodes`);
    if (p.maxNodes) read(`At most ${p.maxNodes} nodes`);
  };
  /** Keeps what the node limits and "not 4U" allow. */
  const allowed = (o: PlanOption) =>
    !p.not.ff.includes(o.model.formFactor) && (!p.maxNodes || o.input.nodes <= p.maxNodes) && (!p.minNodes || o.input.nodes >= p.minNodes);
  const headroom = p.headroom ?? 0;
  if (scheme) {
    const problem = schemeProblem(scheme, dc);
    if (problem) return (schemeChip(), dcChip(), clarify(problem, [EXAMPLES.capacity]));
  }
  if (family === "rf" && dc > 2) return (dcChip(), clarify(schemeProblem({ kind: "rf", copies: 3 }, dc)!, [EXAMPLES.capacity]));
  if (p.minNodes && p.maxNodes && p.minNodes > p.maxNodes)
    return (boundsChips(), clarify(`At least ${p.minNodes} and at most ${p.maxNodes} nodes can't both hold. Check the node limits.`, [EXAMPLES.capacity]));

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
    if (media) read(mediaLabel(media), "media");
    else assume("HDD or flash", "media");
    ffChip();
    boundsChips();
    const transport = p.transport ?? "tcp";
    const trLabel = transport === "rdma" ? "S3 over RDMA" : "S3 over TCP";
    if (p.transport) read(trLabel + (p.not.transport && p.not.transport !== transport ? ` (no ${p.not.transport.toUpperCase()})` : ""), "tr");
    else assume(trLabel, "tr");
    const size = p.layouts.find((l) => l.v.size)?.v.size ?? 0;
    if (size) read(`${size} TB drives`, "ds");
    else assume("Any drive size", "ds");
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
    Object.assign(current, { media: query.media, ff: query.formFactor, tr: transport, ds: size });
    const all = throughputOptions(query, mode).filter(allowed);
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
  // Today's cluster and the new nodes are told apart by the words around each count ("add 3 nodes",
  // "3 more nodes", "my 6-node cluster"), then by order: today's first, the new ones after the add word.
  const addNodes =
    p.nodes.find((n) => n.v.added) ??
    (p.addAt >= 0 ? p.nodes.find((n, i) => i > 0 && n.at > p.addAt && !n.v.existing && !p.nodes.slice(0, i).some((o) => o.v.added)) : undefined);
  const curNodes = p.nodes.find((n) => n !== addNodes && !n.v.added);
  const wantsExpand = (p.addAt >= 0 || !!addNodes) && !!curNodes && (!!addNodes || p.capacities.length > 0 || p.existing);
  if (wantsExpand && curNodes) {
    // Each detail belongs to the node count it follows; details before both go with the first.
    let isCur: (at: number) => boolean;
    if (addNodes) {
      const counts = [curNodes, addNodes].sort((a, b) => a.at - b.at);
      isCur = (at) => (at < 0 ? true : ([...counts].reverse().find((n) => n.at <= at) ?? counts[0]) === curNodes);
    } else {
      const norm = normalize(input);
      const addWords = [...norm.matchAll(/\b(add|adding|expand|expanding|extend|extending|grow|growing|upgrade|upgrading|scale[\s-]?out)\b/g)].map((m) => m.index!);
      const boundary = addWords.find((i) => i > curNodes.at) ?? Infinity;
      isCur = (at) => at < boundary;
    }
    const curLayouts = p.layouts.filter((l) => isCur(l.at)).map((l) => l.v);
    const addLayouts = p.layouts.filter((l) => !isCur(l.at)).map((l) => l.v);
    const curMedia = p.media.find((t) => isCur(t.at))?.v;
    const curFf = p.formFactors.find((t) => isCur(t.at))?.v;
    const addFf = p.formFactors.find((t) => !isCur(t.at))?.v;
    const addMedia = p.media.find((t) => !isCur(t.at))?.v;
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
      assume(`${schemeLabel(curScheme)} today`, "prot");
    } else read(`${schemeLabel(curScheme)} today`, "prot");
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
        const step = lcm(dc, chassis);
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
    current.prot = scheme && scheme !== newScheme ? protKey(scheme) : "any";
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
      assume(`${size} TB drives`, "ds");
    } else if (lay.drives) read(`${drives} × ${size} ${lay.unit}`, "ds");
    else read(`${size} ${lay.unit} drives`, "ds");
    dcChip();
    const perfMedia = media ?? model?.media ?? mediaForDriveSize(size, lay.unit);
    Object.assign(current, { media: perfMedia, ff: model?.formFactor ?? "any", ds: size });
    const prots = scheme ? protectionsFor(dc, fam, scheme) : protectionsFor(dc, fam);
    schemeChip();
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
    if (mediaPick) read(mediaLabel(mediaPick), "media");
    else assume("HDD", "media");
    ffChip();
    if (layout?.size) read(`${layout.size} TB drives`, "ds");
    else assume("Any drive size", "ds");
    boundsChips();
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
    // The chassis asked for, even when it doesn't come in this media, so a chip edit can see the clash.
    Object.assign(current, { media: query.media, ff: ff ?? "any", ds: query.driveSize });
    if (ff && query.formFactor === "any") notes.push(`There is no ${(mediaPick ?? "hdd") === "flash" ? "flash" : "HDD"} ${ff.toUpperCase()} node, so every chassis was considered.`);
    const refit = <T extends PlanOption>(o: T, nodes: number): T => {
      const input = { ...o.input, nodes };
      const result = calculate(input);
      return { ...o, input, result, overshoot: result.netUsableBytes / need - 1 };
    };
    const fits = (o: PlanOption) => o.result.warnings.length === 0 && o.result.netUsableBytes >= need;
    let all = planOptions(query).filter((o) => !p.not.ff.includes(o.model.formFactor));
    let fixedNodes: number | undefined;
    if (p.nodes[0]) {
      fixedNodes = p.nodes[0].v.count;
      read(`${fixedNodes} nodes`);
      all = all.filter((o) => o.input.nodes <= fixedNodes!).map((o) => refit(o, fixedNodes!)).filter(fits);
    } else if (p.minNodes) {
      // Smaller clusters are grown to the floor (in whole chassis and equal sites); larger ones stay as they are.
      all = all
        .map((o) => {
          if (o.input.nodes >= p.minNodes!) return o;
          const step = lcm(dc, o.model.nodesPerChassis);
          return refit(o, Math.ceil(p.minNodes! / step) * step);
        })
        .filter((o) => fits(o) && allowed(o));
    } else all = all.filter(allowed);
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
          : p.maxNodes
            ? `Nothing in the catalog reaches ${fmtCap(cap)} within ${p.maxNodes} nodes with these limits. Try more nodes, bigger drives or another protection.`
            : `Nothing in the catalog reaches that within ${MAX_NODES} nodes with these limits.`,
    });
  }

  // ── hardware guide ──
  if (media || ff || p.wantsSpecs) {
    const lay = p.layouts[0]?.v;
    const models = matchModels(media, ff, lay?.drives, lay?.size);
    if (media) read(mediaLabel(media));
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
