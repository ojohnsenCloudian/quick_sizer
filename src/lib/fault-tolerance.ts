// What a protection policy survives, in words short enough for a large display. Client-safe.

import type { CalculatorInput } from "@/lib/calculator";

const nodes = (n: number) => `${n} node${n === 1 ? "" : "s"}`;

/** e.g. { main: "Any 2 nodes" } or { main: "A full site", sub: "or any 4 nodes" }. */
export function survives(input: CalculatorInput): { main: string; sub?: string } {
  switch (input.policyType) {
    case "RF_1DC": {
      const n = input.rfCopies ?? 3;
      return { main: `Any ${nodes(Math.max(0, n - 1))}` };
    }
    case "RF_2DC": {
      const c1 = input.rfCopiesDc1 ?? 2;
      const c2 = input.rfCopiesDc2 ?? 1;
      const any = Math.max(0, c1 + c2 - 1);
      return c1 > 0 && c2 > 0 ? { main: "A full site", sub: `or any ${nodes(any)}` } : { main: `Any ${nodes(any)}` };
    }
    case "EC_1DC":
      return { main: `Any ${nodes(input.ecM ?? 2)}` };
    case "EC_REPLICATED_2DC":
      return { main: "A full site", sub: `plus ${nodes(input.ecM ?? 2)} at the other site` };
    case "EC_DISTRIBUTED_3DC":
    case "EC_DISTRIBUTED_4DC": {
      const dc = input.policyType === "EC_DISTRIBUTED_4DC" ? 4 : 3;
      const [dk, dm] = dc === 4 ? [8, 4] : [5, 4];
      const k = input.ecK ?? dk;
      const m = input.ecM ?? dm;
      // A site holds up to ceil((k+m)/dc) fragments; losing it is survivable only if that stays within m.
      return Math.ceil((k + m) / dc) <= m ? { main: "A full site", sub: `or any ${nodes(m)}` } : { main: `Any ${nodes(m)}` };
    }
  }
}
