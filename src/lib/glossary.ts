// Plain-language explanations of the storage terms the sizers use, for "?" pop-ups. Client-safe.

export const GLOSSARY = {
  usable: {
    term: "Net usable capacity",
    text: "The space you can actually fill with data. It is the raw disk space, minus what the protection scheme uses, minus the 10% HyperStore keeps free.",
  },
  stopwrite: {
    term: "90% stop-write",
    text: "HyperStore stops accepting new data on a disk once it is 90% full, so there is always room to repair and rebalance. Only the space below that line counts as usable.",
  },
  raw: {
    term: "Raw capacity",
    text: "All the drives added together, before any protection or reserve. You can never store this much data.",
  },
  license: {
    term: "To license",
    text: "HyperStore licenses are sold in TiB of usable capacity. 1 TiB is about 1.1 TB, so the TiB figure looks about 9% smaller for the same space.",
  },
  tib: {
    term: "TB and TiB",
    text: "Two ways to count the same space. Drive makers use TB (1,000⁴ bytes); licenses and many systems use TiB (1,024⁴ bytes). 1 TiB is about 1.1 TB.",
  },
  ec: {
    term: "Erasure coding (EC)",
    text: "Each object is split into k data pieces plus m extra pieces, stored on different servers. Any k pieces rebuild it, so up to m servers can fail. EC 4+2 uses 6 pieces and survives 2 failures. It needs much less space than full copies.",
  },
  rf: {
    term: "Replication (RF)",
    text: "Keeps full copies of every object on different servers. RF3 means 3 copies, so up to 2 servers can fail. Simple and quick to rebuild, but it uses more space: 1 TB of data takes 3 TB.",
  },
  efficiency: {
    term: "Efficiency",
    text: "The share of the disk space left for your data once the protection scheme has taken its part. EC 4+2 is 67% efficient; 3 copies are 33% efficient.",
  },
  sites: {
    term: "Sites (data centers)",
    text: "Separate buildings or data centers. With 2 or more sites your data can survive losing a whole site. Every site needs the same number of servers.",
  },
  node: {
    term: "Node",
    text: "One storage server. Each node holds a number of drives; more nodes give more space and more speed.",
  },
  spare: {
    term: "Spare node",
    text: "Every option keeps one extra server per site beyond the minimum, so a failed server can be rebuilt without running short.",
  },
  throughput: {
    term: "Throughput",
    text: "How much data the whole cluster can read or write per second, in GB/s. The figures are estimates from test results, not guarantees. Confirm them with a proof of concept.",
  },
  transport: {
    term: "S3 over TCP and RDMA",
    text: "Two ways for clients to reach the cluster. TCP is the standard network every client uses. RDMA is faster but needs supported network cards on both ends.",
  },
  headroom: {
    term: "Headroom",
    text: "Extra speed on top of what you asked for, so the cluster isn't running flat out. 20% headroom sizes for 1.2× your target.",
  },
  priority: {
    term: "Delete priority",
    text: "How hard HyperStore works on deletes in the background. 100% is the most it will spend, up to about 45% of each server's hardware; 20% leaves nearly everything for reads and writes. Many teams run high priority outside the backup window and low priority during it.",
  },
  fragment: {
    term: "Fragments to delete",
    text: "Deleting one object means deleting every piece of it on disk. With erasure coding 9+3 that is 12 fragments per chunk; with 3 copies it is 3 replicas. The cluster's delete speed is counted in these pieces, not in objects.",
  },
  chunk: {
    term: "Chunks",
    text: "HyperStore splits objects larger than its chunk size (10 MB by default) into chunks, and protects each chunk on its own. A 64 MB object is 7 chunks, so it has 7 times as many fragments to delete as a small one.",
  },
  deleteRate: {
    term: "Delete rate per server",
    text: "About 250 fragment deletes per second per server at 100% priority. It is an estimate: real rates depend on the hardware, the drives and how busy the cluster is.",
  },
} as const;

export type GlossaryKey = keyof typeof GLOSSARY;

/** Under the site-count picker: what each choice means for the data. */
export const SITE_HINTS: Record<1 | 2 | 3 | 4, string> = {
  1: "One building. Survives failed servers, but not losing the whole site.",
  2: "Two buildings with the same servers in each. Your data survives losing a whole site.",
  3: "Spread over three sites. Most schemes survive losing a whole site.",
  4: "Spread over four sites. Most schemes survive losing a whole site.",
};

/** Under the protection picker. */
export const FAMILY_HINTS: Record<"any" | "rf" | "ec", string> = {
  any: "Not sure? Leave this on Any and we compare every option for you.",
  rf: "Full copies of your data. Simple, but uses 2 to 3 times the space.",
  ec: "Data split into pieces across servers. Far more space for the same disks.",
};
