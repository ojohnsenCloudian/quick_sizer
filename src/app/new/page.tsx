import { CalculatorForm, type Prefill } from "@/components/calculator-form";
import { CapacityPlanner, StartSwitch } from "@/components/capacity-planner";
import { POLICY_DC_COUNT, type CalculatorInput, type PolicyType } from "@/lib/calculator";
import { queryFromParams } from "@/lib/planner";

type SearchParams = { [key: string]: string | string[] | undefined };

// Accepts hardware handed over from the Hardware Guide, e.g. /new?nodes=6&drives=12&size=16,
// optionally with a protection policy from the capacity planner (&policy=EC_1DC&k=8&m=4).
function readPositive(sp: SearchParams, key: string, max: number): number {
  const raw = sp[key];
  const value = Number(Array.isArray(raw) ? raw[0] : raw);
  return Number.isFinite(value) && value > 0 && value <= max ? value : 0;
}

function readPolicy(sp: SearchParams): Prefill["policy"] {
  const raw = sp.policy;
  const policyType = (Array.isArray(raw) ? raw[0] : raw) as PolicyType;
  if (!policyType || !(policyType in POLICY_DC_COUNT)) return undefined;
  const int = (key: string, max: number) => Math.floor(readPositive(sp, key, max));
  const p: Pick<CalculatorInput, "policyType" | "rfCopies" | "rfCopiesDc1" | "rfCopiesDc2" | "ecK" | "ecM"> = { policyType };
  if (policyType === "RF_1DC") {
    p.rfCopies = int("rf", 6);
    return p.rfCopies ? p : undefined;
  }
  if (policyType === "RF_2DC") {
    p.rfCopiesDc1 = int("c1", 6);
    p.rfCopiesDc2 = int("c2", 6);
    return p.rfCopiesDc1 && p.rfCopiesDc2 ? p : undefined;
  }
  p.ecK = int("k", 64);
  p.ecM = int("m", 64);
  return p.ecK && p.ecM ? p : undefined;
}

export default async function NewSizingPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;

  if (sp.start === "target") {
    return (
      <main className="mx-auto w-full max-w-[1120px] flex-1 px-4 pb-16 pt-6 sm:px-6">
        <CapacityPlanner initial={queryFromParams(sp)} />
      </main>
    );
  }

  const nodes = Math.floor(readPositive(sp, "nodes", 10_000));
  const drives = Math.floor(readPositive(sp, "drives", 500));
  const size = readPositive(sp, "size", 1_000);
  const policy = nodes && drives && size ? readPolicy(sp) : undefined;
  // Nodes and drives without a size (e.g. from the throughput estimator) open on the hardware step to add the size.
  const driveSizeUnit = sp.unit === "TiB" ? "TiB" : undefined;
  const prefill: Prefill | undefined = nodes && drives ? { nodes, drivesPerNode: drives, driveSize: size, driveSizeUnit, policy } : undefined;
  const key = prefill
    ? [nodes, drives, size, driveSizeUnit, policy?.policyType, policy?.ecK, policy?.ecM, policy?.rfCopies, policy?.rfCopiesDc1, policy?.rfCopiesDc2].join("-")
    : "blank";

  return (
    <main className="mx-auto w-full max-w-[1120px] flex-1 px-4 pb-16 pt-6 sm:px-6">
      <CalculatorForm key={key} prefill={prefill} startSwitch={<StartSwitch value="hardware" />} />
    </main>
  );
}
