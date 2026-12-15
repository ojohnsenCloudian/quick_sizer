import type { Metadata } from "next";
import { KvCacheExplorer } from "@/components/kv-cache-explorer";
import { inputFromParams } from "@/lib/kvcache";

export const metadata: Metadata = {
  title: "KV-cache S3 workload — Cloudian Sizing Tools",
  description: "The S3 load a GPU inference deployment using KV-cache offload puts on the HyperStore front end.",
};

type SearchParams = { [key: string]: string | string[] | undefined };

// A shared setting arrives as query params, e.g. /kvcache?gpus=16&score=12650&L=65536&hit=90
export default async function KvCachePage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const { input, sweep, view } = inputFromParams(await searchParams);

  return (
    <main className="mx-auto w-full max-w-[1120px] flex-1 px-4 pb-16 pt-6 sm:px-6">
      <KvCacheExplorer initial={input} initialSweep={sweep} initialView={view} />
    </main>
  );
}
