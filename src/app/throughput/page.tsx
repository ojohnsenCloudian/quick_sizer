import type { Metadata } from "next";
import { ThroughputPlanner } from "@/components/throughput-planner";
import { tpQueryFromParams } from "@/lib/throughput-planner";

export const metadata: Metadata = {
  title: "Size for throughput — Cloudian Sizing Tools",
};

type SearchParams = { [key: string]: string | string[] | undefined };

// A shared search arrives as query params, e.g. /throughput?r=20&w=10&cap=2&cu=PB&dc=1
export default async function ThroughputPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const query = tpQueryFromParams(await searchParams);
  return (
    <main className="mx-auto w-full max-w-[1120px] flex-1 px-4 pb-16 pt-6 sm:px-6">
      <ThroughputPlanner initial={query} />
    </main>
  );
}
