import { test } from "node:test";
import assert from "node:assert/strict";
import { grownCapacity, rateForWindow, roundRateUp, tidyUp } from "@/lib/helpers";
import { fixesFor } from "@/lib/fixes";
import { calculate, type CalculatorInput } from "@/lib/calculator";
import { expansionSummary, sizingSummary, survivesWords } from "@/lib/plain-summary";

const base: CalculatorInput = { nodes: 6, drivesPerNode: 30, driveSize: 22, driveSizeUnit: "TB", policyType: "EC_1DC", ecK: 3, ecM: 2 };

test("growth and tidy targets", () => {
  assert.equal(Math.round(grownCapacity(300, 30, 3) * 10) / 10, 659.1);
  assert.equal(grownCapacity(300, 0, 5), 300);
  assert.equal(grownCapacity(0, 30, 3), 0);
  assert.equal(tidyUp(659.1), 660);
  assert.equal(tidyUp(1234), 1240);
  assert.equal(tidyUp(2.001), 2.01);
  assert.equal(tidyUp(500), 500);
});

test("backup window to GB/s", () => {
  assert.equal(roundRateUp(rateForWindow(200, "TB", 8)), 7);
  assert.equal(Math.round(rateForWindow(200, "TB", 8) * 100) / 100, 6.94);
  assert.equal(rateForWindow(1, "PB", 0), 0);
  assert.equal(roundRateUp(5), 5);
});

test("no fixes when nothing is wrong", () => {
  assert.deepEqual(fixesFor(base), []);
});

test("fixes clear the warning they are for", () => {
  // Too few nodes for EC 8+4 on one site.
  const wide: CalculatorInput = { ...base, ecK: 8, ecM: 4 };
  const fixes = fixesFor(wide);
  assert.ok(fixes.length > 0);
  for (const f of fixes) assert.equal(calculate({ ...wide, ...f.patch }).warnings.length, 0, f.label);
  assert.ok(fixes.some((f) => f.label === "Use 12 nodes"));

  // Uneven across two sites.
  const uneven: CalculatorInput = { ...base, nodes: 13, policyType: "EC_REPLICATED_2DC", ecK: 4, ecM: 2 };
  const u = fixesFor(uneven);
  assert.ok(u.some((f) => f.patch.nodes === 12 || f.patch.nodes === 14));
  for (const f of u) assert.equal(calculate({ ...uneven, ...f.patch }).warnings.length, 0, f.label);

  // Unbalanced two-site replication.
  const rf: CalculatorInput = { ...base, nodes: 6, policyType: "RF_2DC", rfCopiesDc1: 2, rfCopiesDc2: 1 };
  const r = fixesFor(rf).map((f) => f.label);
  assert.deepEqual(r, ["Use RF 2+2", "Use RF 1+1"]);
});

test("plain summaries say what the numbers mean", () => {
  const r = calculate(base);
  const s = sizingSummary(base, r, "TB");
  assert.match(s, /6 servers, each with 30 drives of 22 TB, can store/);
  assert.match(s, /about 2\.14 PB of data/);
  assert.match(s, /any 3 rebuild it/);
  assert.match(s, /if any 2 servers fail/);
  assert.match(s, /You would license 1,944\.86 TiB\./);
  assert.doesNotMatch(s, /Estimated speed/);

  const withPerf = sizingSummary(base, r, "TB", { read: 8.84, write: 5.56, transport: "tcp", media: "hdd" } as never);
  assert.match(withPerf, /about 8\.84 GB\/s read and 5\.56 GB\/s write\. That is an estimate, not a guarantee/);

  assert.equal(survivesWords({ ...base, policyType: "EC_DISTRIBUTED_4DC", nodes: 24, ecK: 8, ecM: 2 }), "it keeps your data if any 2 servers fail, but not if a whole site is lost");

  const e = expansionSummary({
    todayNodes: 6, addNodes: 6, addDrives: 24, addSize: 24, driveUnit: "TB", unit: "TB",
    beforeNet: 1.73e15, afterNet: 4.15e15, gain: 2.42e15, survives: "it keeps your data if any 3 servers fail",
  });
  assert.match(e, /Adding 6 servers \(each with 24 drives of 24 TB\) to today's 6 takes usable space from 1\.73 PB to 4\.15 PB, a gain of 2\.42 PB \(\+140%\)/);
});
