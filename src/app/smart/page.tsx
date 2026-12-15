import { SmartSizer } from "@/components/smart-sizer";
import { overridesFromParams } from "@/lib/smart-sizer";

type SearchParams = { [key: string]: string | string[] | undefined };

// A request can be linked or bookmarked: /smart?q=1 PB with EC 4+2 in 1 DC
// Corrections made with the "Understood" chips ride along: &dc=2&media=flash
export default async function SmartSizerPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const one = (k: string) => {
    const v = sp[k];
    return Array.isArray(v) ? v[0] : v;
  };
  const q = (one("q") ?? "").slice(0, 600);
  return (
    <main className="mx-auto w-full max-w-[1120px] flex-1 px-4 pb-16 pt-6 sm:px-6">
      <SmartSizer initial={q} initialOverrides={q ? overridesFromParams(one) : {}} />
    </main>
  );
}
