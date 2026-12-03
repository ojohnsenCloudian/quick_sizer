import { CalculatorForm } from "@/components/calculator-form";

type SearchParams = { [key: string]: string | string[] | undefined };

// Accepts hardware handed over from the Hardware Guide, e.g. /new?nodes=6&drives=12&size=16
function readPositive(sp: SearchParams, key: string, max: number): number {
  const raw = sp[key];
  const value = Number(Array.isArray(raw) ? raw[0] : raw);
  return Number.isFinite(value) && value > 0 && value <= max ? value : 0;
}

export default async function NewSizingPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const nodes = Math.floor(readPositive(sp, "nodes", 10_000));
  const drives = Math.floor(readPositive(sp, "drives", 500));
  const size = readPositive(sp, "size", 1_000);
  const prefill = nodes && drives && size ? { nodes, drivesPerNode: drives, driveSize: size } : undefined;

  return (
    <main className="mx-auto w-full max-w-[1120px] flex-1 px-4 pb-16 pt-6 sm:px-6">
      <CalculatorForm key={prefill ? `${nodes}-${drives}-${size}` : "blank"} prefill={prefill} />
    </main>
  );
}
