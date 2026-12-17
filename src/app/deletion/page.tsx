import type { Metadata } from "next";
import { DeletionCalculator } from "@/components/deletion-calculator";
import { deletionQueryFromParams } from "@/lib/deletion";

export const metadata: Metadata = {
  title: "Deletion rate — Cloudian Sizing Tools",
  description: "Estimate how much data a HyperStore cluster can delete per day, or how many servers a delete workload needs.",
};

type SearchParams = { [key: string]: string | string[] | undefined };

// A shared setting arrives as query params, e.g. /deletion?mode=nodes&d=200&w=12
export default async function DeletionPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const initial = deletionQueryFromParams(await searchParams);
  return (
    <main className="mx-auto w-full max-w-[1120px] flex-1 px-4 pb-16 pt-6 sm:px-6">
      <DeletionCalculator initial={initial} />
    </main>
  );
}
