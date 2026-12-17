import { test } from "node:test";
import assert from "node:assert/strict";
import {
  chunksPerObject,
  dailyDeletes,
  DEFAULT_DELETION_QUERY,
  deletesPerSecond,
  deletionQueryFromParams,
  deletionQueryToSearch,
  fragmentsPerObject,
  nodesNeeded,
  nodesNeededExact,
  objectBytes,
  objectsDeletable,
  objectsInData,
  type Shape,
} from "@/lib/deletion";

const close = (a: number, b: number, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${a} ≈ ${b}`);

// Objects at or below the 10 MB chunk size are one chunk, so these match the original spreadsheet exactly.
const small: Shape = { objBytes: objectBytes(512, "KB"), protection: { kind: "ec", k: 4, m: 2 } };

test("nodes needed match the spreadsheet for single-chunk objects", () => {
  // 100 million 512 KB objects on EC 4+2 in 12 hours: 55.6 nodes at 100%, 111 at 50%, 278 at 20%, 556 at 10%.
  close(nodesNeededExact(small, 100_000_000, 12, 1), 55.5555556);
  close(nodesNeededExact(small, 100_000_000, 12, 0.5), 111.111111);
  close(nodesNeededExact(small, 100_000_000, 12, 0.2), 277.777778);
  close(nodesNeededExact(small, 100_000_000, 12, 0.1), 555.555556);
  const n = nodesNeeded(small, 100_000_000, 12, 1);
  assert.equal(n.nodes, 56);
  close(deletesPerSecond(small, 100_000_000, 12), 13_888.8889);
});

test("objects per window match the spreadsheet when chunking is off", () => {
  // Calculator sheet: 20 nodes, 12 hours, EC 9+3 → 1.8M objects at 10%, 18M at 100%.
  const one: Shape = { objBytes: objectBytes(64000, "KB"), protection: { kind: "ec", k: 9, m: 3 }, chunkMB: 1e6 };
  close(objectsDeletable(one, 20, 12, 0.1), 1_800_000);
  close(objectsDeletable(one, 20, 12, 1), 18_000_000);
  const day = dailyDeletes(one, 20, [
    { hours: 12, priority: 1 },
    { hours: 12, priority: 0.2 },
  ]);
  assert.equal(day.objects, 21_600_000);
});

test("large objects count every 10 MB chunk", () => {
  assert.equal(chunksPerObject(objectBytes(64000, "KB")), 7); // 62.5 MB
  assert.equal(chunksPerObject(objectBytes(10, "MB")), 1);
  assert.equal(chunksPerObject(objectBytes(10.01, "MB")), 2);
  assert.equal(chunksPerObject(objectBytes(4, "KB")), 1);
  const big: Shape = { objBytes: objectBytes(64000, "KB"), protection: { kind: "ec", k: 9, m: 3 } };
  assert.equal(fragmentsPerObject(big.objBytes, big.protection), 84);
  close(objectsDeletable(big, 20, 12, 0.1), 1_800_000 / 7);
});

test("replication deletes one replica per copy and respects the node minimum", () => {
  const rf: Shape = { objBytes: objectBytes(1, "MB"), protection: { kind: "rf", copies: 3 } };
  assert.equal(fragmentsPerObject(rf.objBytes, rf.protection), 3);
  const tiny = nodesNeeded(rf, 1000, 12, 0.2);
  assert.equal(tiny.forSpeed, 1);
  assert.equal(tiny.nodes, 3); // three copies need three nodes
  const ec = nodesNeeded(small, 1000, 12, 0.2);
  assert.equal(ec.nodes, 6);
});

test("data amounts convert to objects in decimal and binary units", () => {
  assert.equal(objectsInData(1, "TB", objectBytes(1, "MB")), Math.ceil(1e12 / 1024 ** 2));
  assert.equal(objectsInData(1, "TiB", objectBytes(1, "MB")), 1024 * 1024);
  assert.equal(objectsInData(0, "PB", objectBytes(1, "MB")), 0);
});

test("the query round-trips through the URL and rejects bad values", () => {
  assert.equal(deletionQueryToSearch(DEFAULT_DELETION_QUERY), "");
  const q = { ...DEFAULT_DELETION_QUERY, mode: "nodes" as const, protection: "rf" as const, copies: 2, data: 3.5, dataUnit: "PB" as const, priority: 0.5 };
  const back = deletionQueryFromParams(Object.fromEntries(new URLSearchParams(deletionQueryToSearch(q))));
  assert.deepEqual(back, q);
  const bad = deletionQueryFromParams({ k: "0", n: "-3", pr: "7", ou: "XB", mode: "nope" });
  assert.deepEqual(bad, DEFAULT_DELETION_QUERY);
});
