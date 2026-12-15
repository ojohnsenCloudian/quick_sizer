// Smart Sizer: what each request must be read as. Run with `npm test`.
// Every phrasing that ever goes wrong belongs here, so it can't go wrong again.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { smartSize, parsePrompt, stillValid, overridesFromParams, type SmartOverrides, type SmartResult } from "../src/lib/smart-sizer";
import { calculate } from "../src/lib/calculator";

const PB = 1e15;
const TB = 1e12;

function ask(q: string, overrides?: SmartOverrides): SmartResult {
  const r = smartSize(q, "as-is", overrides);
  assert.ok(r, `no result for "${q}"`);
  return r;
}
const read = (r: SmartResult) => r.chips.filter((c) => c.kind === "read").map((c) => c.label);
const assumed = (r: SmartResult) => r.chips.filter((c) => c.kind === "assumed").map((c) => c.label);
function as<K extends SmartResult["answer"]["kind"]>(r: SmartResult, kind: K): Extract<SmartResult["answer"], { kind: K }> {
  assert.equal(r.answer.kind, kind, `expected ${kind}, got ${r.answer.kind}: ${JSON.stringify(r.answer).slice(0, 200)}`);
  return r.answer as Extract<SmartResult["answer"], { kind: K }>;
}

describe("capacity targets", () => {
  test("the original example", () => {
    const r = ask("i need a solution for 1PB with EC 4+2 in 1 DC.");
    const a = as(r, "capacity");
    assert.deepEqual(read(r).slice(0, 3), ["1 PB usable", "1 site", "EC 4+2"]);
    assert.ok(assumed(r).includes("HDD"));
    assert.equal(a.need, 1 * PB);
    const best = a.best[0].option;
    assert.equal(best.input.nodes, 7);
    assert.equal(best.model.id, "hdd-1u");
    assert.equal(best.scheme, "Erasure Coding 4+2");
  });

  test("terse and alternative spellings read the same", () => {
    for (const q of ["1PB EC4+2 1DC", "1 pb, ec 4:2, single site", "one petabyte usable, erasure coding 4+2, one data center"]) {
      const a = as(ask(q), "capacity");
      assert.equal(a.need, 1 * PB, q);
      assert.equal(a.best[0].option.scheme, "Erasure Coding 4+2", q);
      assert.equal(a.query.dc, 1, q);
    }
  });

  test("sites and media", () => {
    const a = as(ask("2 PB across 2 sites on all-flash"), "capacity");
    assert.equal(a.query.dc, 2);
    assert.ok(a.best.every((h) => h.option.model.media === "flash" && h.option.result.dcCount === 2));
  });

  test("number words and three data centers", () => {
    const a = as(ask("I need five petabytes of usable storage, three data centers"), "capacity");
    assert.equal(a.need, 5 * PB);
    assert.equal(a.query.dc, 3);
    assert.ok(a.best.every((h) => h.option.input.policyType === "EC_DISTRIBUTED_3DC"));
  });

  test("chassis, drive size and scheme", () => {
    const a = as(ask("need 3PB usable, ec 8+4, 4u nodes, 20tb disks"), "capacity");
    assert.ok(a.best.every((h) => h.option.model.id === "hdd-4u" && h.option.driveSize === 20 && h.option.scheme === "Erasure Coding 8+4"));
  });

  test("replication words", () => {
    assert.equal(as(ask("800 TB replicated across two data centers"), "capacity").query.family, "rf");
    const a = as(ask("can you size 1.5PB with 3 copies"), "capacity");
    assert.ok(a.best.every((h) => h.option.scheme === "RF3"));
  });

  test("headroom is added to the target", () => {
    const a = as(ask("500 TB with RF3 and 20% headroom on 1U HDD nodes"), "capacity");
    assert.equal(Math.round(a.need / TB), 600);
    assert.ok(a.best.every((h) => h.option.model.id === "hdd-1u"));
  });

  test("raw is called out", () => {
    const r = ask("1 PB raw with ec 6+3");
    as(r, "capacity");
    assert.ok(r.notes.some((n) => /raw/.test(n)));
  });

  test("binary units and a flash drive size", () => {
    const a = as(ask("I need 2 PiB usable on flash 2U with 15.36TB drives"), "capacity");
    assert.equal(a.query.unit, "PiB");
    assert.ok(a.best.every((h) => h.option.model.id === "flash-2u" && h.option.driveSize === 15.36));
  });

  test("a bare k+m is erasure coding", () => {
    const a = as(ask("how many nodes for 10PB with 8+4"), "capacity");
    assert.ok(a.best.every((h) => h.option.scheme === "Erasure Coding 8+4"));
  });
});

describe("negation and limits", () => {
  test("no flash means HDD", () => {
    const r = ask("size me a cluster for 800TB, no flash");
    const a = as(r, "capacity");
    assert.equal(a.query.media, "hdd");
    assert.ok(a.best.every((h) => h.option.model.media === "hdd"));
  });

  test("without HDD means flash", () => {
    assert.equal(as(ask("800 TB without HDD"), "capacity").query.media, "flash");
    assert.equal(as(ask("800 TB, we don't want spinning disks"), "capacity").query.media, "flash");
  });

  test("no replication means erasure coding", () => {
    const a = as(ask("1 PB with no replication"), "capacity");
    assert.ok(a.best.every((h) => h.option.input.policyType === "EC_1DC"));
  });

  test("not 4U leaves 4U out", () => {
    const a = as(ask("1 PB, not 4U"), "capacity");
    assert.ok(a.best.length > 0);
    assert.ok(a.best.every((h) => h.option.model.formFactor !== "4u"));
  });

  test("at most N nodes is an upper bound", () => {
    const a = as(ask("1PB EC 4+2 1DC with 16TB drives and at most 8 nodes"), "capacity");
    assert.ok(a.best.length > 0);
    for (const h of a.best) {
      assert.ok(h.option.input.nodes <= 8);
      assert.ok(h.option.result.netUsableBytes >= PB);
    }
    // The smallest cluster is not padded up to the bound.
    assert.equal(a.best[0].option.input.nodes, 7);
  });

  test("at least N nodes is a lower bound", () => {
    const a = as(ask("at least 10 nodes for 1 PB with EC 4+2"), "capacity");
    assert.ok(a.best.length > 0);
    assert.ok(a.best.every((h) => h.option.input.nodes >= 10));
  });

  test("RDMA can be ruled out", () => {
    assert.equal(as(ask("30 GB/s read on HDD, no RDMA"), "throughput").query.transport, "tcp");
  });
});

describe("protection phrasing", () => {
  test("copies in each site is per-site replication", () => {
    const a = as(ask("1PB usable, 2 copies in each of two sites"), "capacity");
    assert.equal(a.query.dc, 2);
    for (const h of a.best) {
      assert.equal(h.option.input.rfCopiesDc1, 2);
      assert.equal(h.option.input.rfCopiesDc2, 2);
    }
  });

  test("data and parity", () => {
    const a = as(ask("1 PB with 8 data and 3 parity"), "capacity");
    assert.ok(a.best.every((h) => h.option.scheme === "Erasure Coding 8+3"));
  });

  test("an invalid scheme for the sites is explained", () => {
    const a = as(ask("1 PB with EC 4+2 across 3 sites"), "clarify");
    assert.match(a.message, /5\+4 or 7\+5/);
    assert.match(as(ask("1 PB across 5 sites"), "clarify").message, /1 to 4 sites/);
  });
});

describe("spelling", () => {
  test("near misses are corrected and reported", () => {
    const r = ask("1 petabye with erasure codng 4+2");
    const a = as(r, "capacity");
    assert.equal(a.need, PB);
    assert.ok(a.best.every((h) => h.option.scheme === "Erasure Coding 4+2"));
    assert.ok(r.notes.some((n) => n.includes("petabye") && n.includes("petabyte")));
  });

  test("ordinary words are left alone", () => {
    const p = parsePrompt("we are coming back with notes on drive sizes later");
    assert.deepEqual(p.fixes, []);
  });
});

describe("hardware you have", () => {
  const net = (nodes: number, drives: number, size: number, k: number, m: number) =>
    calculate({ nodes, drivesPerNode: drives, driveSize: size, driveSizeUnit: "TB", policyType: "EC_1DC", ecK: k, ecM: m }).netUsableBytes;

  test("nodes, layout and scheme", () => {
    const a = as(ask("What do 6 nodes with 12 x 16TB drives give me with EC 4+2?"), "fixed");
    assert.equal(a.options[0].result.netUsableBytes, net(6, 12, 16, 4, 2));
  });

  test("servers and erasure coding words", () => {
    const a = as(ask("how much usable space do 12 servers with 45 x 22 TB give with erasure coding 8+3"), "fixed");
    assert.equal(a.options[0].result.netUsableBytes, net(12, 45, 22, 8, 3));
  });

  test("the chassis supplies the drive count", () => {
    const a = as(ask("what's the usable capacity of 6 x hdd 4u nodes with 20tb drives in ec 4+2"), "fixed");
    assert.equal(a.options[0].result.netUsableBytes, net(6, 45, 20, 4, 2));
  });

  test("nodes per site", () => {
    const a = as(ask("2 sites with 12 nodes per site, 24 x 20TB, EC 4+2"), "fixed");
    assert.equal(a.options[0].input.nodes, 24);
    assert.equal(a.options[0].input.policyType, "EC_REPLICATED_2DC");
  });

  test("no protection named: the best schemes, with the size assumed", () => {
    const r = ask("6 nodes 24 drives");
    const a = as(r, "fixed");
    assert.equal(a.picked, false);
    assert.ok(assumed(r).includes("20 TB drives"));
  });
});

describe("expansions", () => {
  test("add nodes with bigger drives", () => {
    const a = as(ask("We have 6 nodes with 12x16TB on EC 4+2, add 3 nodes with 20TB drives"), "expand");
    assert.deepEqual([a.plan.cNodes, a.plan.cDrives, a.plan.cSize, a.plan.aNodes, a.plan.aDrives, a.plan.aSize], [6, 12, 16, 3, 12, 20]);
  });

  test("hyphenated node count", () => {
    const a = as(ask("I want to add 3 nodes to my 6-node cluster with 12x16TB and EC 4+2"), "expand");
    assert.deepEqual([a.plan.cNodes, a.plan.aNodes, a.plan.cDrives, a.plan.cSize], [6, 3, 12, 16]);
  });

  test("nodes to reach a target", () => {
    const a = as(ask("Our 9 node cluster has 24 x 20TB drives with EC 4+2. How many nodes to add to reach 5 PB?"), "expand");
    assert.equal(a.plan.aNodes, 9);
    assert.equal(a.target, 5 * PB);
  });

  test("capacity to add", () => {
    const a = as(ask("we have 12 nodes of hdd 4u with 45 drives of 20tb running ec 8+4 and want to add another 500 TB"), "expand");
    assert.equal(a.plan.aNodes, 2);
  });

  test("change scheme while expanding", () => {
    const a = as(ask("expand our 6 node cluster (12x16TB, ec 4+2) with 6 more nodes and change to ec 8+4"), "expand");
    assert.deepEqual([a.plan.aNodes, a.plan.nEcK, a.plan.nEcM], [6, 8, 4]);
  });

  test("replication cluster grown to a target", () => {
    const a = as(ask("We currently run 8 nodes with 24x18TB in RF3. We want to grow to 1.2 PB"), "expand");
    assert.equal(a.plan.policy, "RF_1DC");
    assert.equal(a.plan.aNodes, 2);
  });

  test("more nodes for an existing cluster", () => {
    const a = as(ask("our existing 4 node cluster with 12 x 16TB needs 3 more nodes"), "expand");
    assert.deepEqual([a.plan.cNodes, a.plan.aNodes], [4, 3]);
  });
});

describe("throughput", () => {
  test("read, write, media and transport", () => {
    const a = as(ask("20 GB/s read and 10 GB/s write on flash over RDMA"), "throughput");
    assert.deepEqual([a.query.read, a.query.write, a.query.media, a.query.transport], [20, 10, "flash", "rdma"]);
  });

  test("both reads and writes, with a capacity floor", () => {
    const a = as(ask("I need 50 GB/s for both reads and writes and at least 2 PB"), "throughput");
    assert.deepEqual([a.query.read, a.query.write, a.query.capacity, a.query.capUnit], [50, 50, 2, "PB"]);
  });

  test("verb first, unit once", () => {
    const a = as(ask("write 5 GB/s, read 10"), "throughput");
    assert.deepEqual([a.query.read, a.query.write], [10, 5]);
  });

  test("capacity before throughput", () => {
    const a = as(ask("1 PB, and 20 GB/s read"), "throughput");
    assert.deepEqual([a.query.read, a.query.capacity], [20, 1]);
  });
});

describe("hardware guide", () => {
  test("specs of a node", () => {
    assert.deepEqual(as(ask("Show me the specs of the HDD 4U node"), "hardware").models.map((m) => m.id), ["hdd-4u"]);
    assert.deepEqual(as(ask("what does a flash 1U node look like"), "hardware").models.map((m) => m.id), ["flash-1u"]);
  });
});

describe("asking back", () => {
  test("nothing to go on", () => {
    as(ask("hello"), "clarify");
  });
  test("an add with no cluster", () => {
    assert.match(as(ask("add 4 nodes"), "clarify").message, /today/);
  });
  test("nodes with no drives", () => {
    assert.match(as(ask("4 nodes"), "clarify").message, /drives/);
  });
  test("unknown words are listed", () => {
    assert.ok(ask("1PB, painted blue please").unused.includes("painted"));
  });
});

describe("chip edits", () => {
  test("chips name the field they change", () => {
    const r = ask("1PB EC 4+2 1DC");
    assert.equal(r.chips.find((c) => c.label === "1 site")?.field, "dc");
    assert.equal(r.chips.find((c) => c.label === "EC 4+2")?.field, "prot");
    assert.equal(r.chips.find((c) => c.label === "HDD")?.field, "media");
  });

  test("sites", () => {
    const a = as(ask("1PB EC 4+2 1DC", { dc: 2 }), "capacity");
    assert.ok(a.best.every((h) => h.option.input.policyType === "EC_REPLICATED_2DC"));
  });

  test("media and protection", () => {
    const a = as(ask("1PB EC 4+2 1DC", { media: "flash", prot: "rf:3" }), "capacity");
    assert.ok(a.best.every((h) => h.option.model.media === "flash" && h.option.scheme === "RF3"));
  });

  test("chassis and transport", () => {
    assert.ok(as(ask("1PB", { ff: "2u" }), "capacity").best.every((h) => h.option.model.formFactor === "2u"));
    assert.equal(as(ask("20 GB/s read", { tr: "rdma" }), "throughput").query.transport, "rdma");
  });

  test("the current values are reported for the menus", () => {
    const r = ask("1PB EC 4+2 1DC", { media: "flash" });
    assert.deepEqual(r.current, { dc: 1, prot: "ec:4+2", media: "flash", ff: "any", tr: "tcp", ds: 0 });
  });
});

describe("chip edits that clash", () => {
  test("a scheme the new site count can't run is flagged", () => {
    const r = ask("1PB EC 4+2 1DC", { dc: 3 });
    assert.equal(stillValid("prot", r), false);
    assert.equal(stillValid("prot", ask("1PB EC 4+2 1DC", { dc: 2 })), true);
  });
  test("a chassis the new media doesn't come in is flagged", () => {
    assert.equal(stillValid("ff", ask("1PB on 4U", { media: "flash" })), false);
    assert.equal(stillValid("ff", ask("1PB on 2U", { media: "flash" })), true);
  });
  test("links only carry valid edits", () => {
    const params: Record<string, string> = { dc: "9", prot: "ec:4+2", media: "tape", ff: "2u", tr: "rdma", ds: "abc" };
    assert.deepEqual(overridesFromParams((k) => params[k]), { prot: "ec:4+2", ff: "2u", tr: "rdma" });
  });
});

test("read and write words pair with the right GB/s figure in either order", () => {
  const cases: [string, number, number][] = [
    ["20 GB/s read 10 GB/s write", 20, 10],
    ["20 GB/s read and 10 GB/s write", 20, 10],
    ["read 20 GB/s, write 10 GB/s", 20, 10],
    ["read 20 GB/s write 10 GB/s", 20, 10],
    ["10 GB/s write 20 GB/s read", 20, 10],
    ["write 10 GB/s read 20 GB/s", 20, 10],
  ];
  for (const [q, read, write] of cases) {
    const a = smartSize(q, "as-is")!.answer;
    assert.equal(a.kind, "throughput", q);
    if (a.kind !== "throughput") continue;
    assert.equal(a.query.read, read, `${q} → read`);
    assert.equal(a.query.write, write, `${q} → write`);
  }
});
