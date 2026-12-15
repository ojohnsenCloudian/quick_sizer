import { SmartSizer } from "@/components/smart-sizer";

type SearchParams = { [key: string]: string | string[] | undefined };

// A request can be linked or bookmarked: /smart?q=1 PB with EC 4+2 in 1 DC
export default async function SmartSizerPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const raw = (await searchParams).q;
  const q = (Array.isArray(raw) ? raw[0] : raw ?? "").slice(0, 600);
  return (
    <main className="mx-auto w-full max-w-[1120px] flex-1 px-4 pb-16 pt-6 sm:px-6">
      <SmartSizer initial={q} />
    </main>
  );
}
