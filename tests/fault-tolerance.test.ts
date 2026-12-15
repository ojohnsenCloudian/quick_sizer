import { test } from "node:test";
import assert from "node:assert/strict";

import { survives } from "@/lib/fault-tolerance";

const base = { nodes: 12, drivesPerNode: 12, driveSize: 16, driveSizeUnit: "TB" as const };

test("replication in one site survives copies minus one", () => {
  assert.deepEqual(survives({ ...base, policyType: "RF_1DC", rfCopies: 3 }), { main: "Any 2 nodes" });
  assert.deepEqual(survives({ ...base, policyType: "RF_1DC", rfCopies: 2 }), { main: "Any 1 node" });
});

test("replication across two sites survives a site", () => {
  assert.deepEqual(survives({ ...base, policyType: "RF_2DC", rfCopiesDc1: 2, rfCopiesDc2: 1 }), { main: "A full site", sub: "or any 2 nodes" });
});

test("erasure coding survives m nodes", () => {
  assert.deepEqual(survives({ ...base, policyType: "EC_1DC", ecK: 4, ecM: 2 }), { main: "Any 2 nodes" });
  assert.deepEqual(survives({ ...base, policyType: "EC_REPLICATED_2DC", ecK: 4, ecM: 2 }), { main: "A full site", sub: "plus 2 nodes at the other site" });
});

test("distributed EC survives a site only when one site's share stays within m", () => {
  assert.deepEqual(survives({ ...base, policyType: "EC_DISTRIBUTED_3DC", ecK: 5, ecM: 4 }), { main: "A full site", sub: "or any 4 nodes" });
  assert.deepEqual(survives({ ...base, policyType: "EC_DISTRIBUTED_4DC", ecK: 8, ecM: 4 }), { main: "A full site", sub: "or any 4 nodes" });
  // 6+3 over 3 sites puts 3 fragments in each site: still within m=3.
  assert.deepEqual(survives({ ...base, policyType: "EC_DISTRIBUTED_3DC", ecK: 6, ecM: 3 }), { main: "A full site", sub: "or any 3 nodes" });
  // 8+2 over 3 sites puts up to 4 fragments in one site, more than m=2.
  assert.deepEqual(survives({ ...base, policyType: "EC_DISTRIBUTED_3DC", ecK: 8, ecM: 2 }), { main: "Any 2 nodes" });
});
