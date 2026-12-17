import { test } from "node:test";
import assert from "node:assert/strict";
import { BETA_TOOLS, betaKeyForPath, betaRowKey, DEFAULT_BETA, FEATURES, isPathBeta } from "@/lib/feature-list";

test("every calculator, Size included, can be marked beta", () => {
  assert.deepEqual(
    BETA_TOOLS.map((t) => t.key),
    ["size", ...FEATURES.map((f) => f.key)]
  );
  // Only the deletion calculator starts as beta.
  assert.deepEqual(
    Object.entries(DEFAULT_BETA).filter(([, on]) => on).map(([k]) => k),
    ["deletion"]
  );
  assert.equal(betaRowKey("size"), "beta_size");
});

test("links map to the right calculator's beta flag", () => {
  assert.equal(betaKeyForPath("/new"), "size");
  assert.equal(betaKeyForPath("/new?start=target"), "size");
  assert.equal(betaKeyForPath("/deletion?mode=nodes"), "deletion");
  assert.equal(betaKeyForPath("/throughput"), "throughput");
  assert.equal(betaKeyForPath("/help"), undefined);
  assert.equal(isPathBeta(DEFAULT_BETA, "/deletion"), true);
  assert.equal(isPathBeta(DEFAULT_BETA, "/new"), false);
  assert.equal(isPathBeta({ ...DEFAULT_BETA, size: true }, "/new?start=target"), true);
  assert.equal(isPathBeta(DEFAULT_BETA, "/help"), false);
});
