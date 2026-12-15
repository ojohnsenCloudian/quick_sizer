import type { Metadata } from "next";
import { ExpansionForm } from "@/components/expansion-form";
import { planFromParams } from "@/lib/expansion";

export const metadata: Metadata = {
  title: "Expansion calculator — Cloudian Sizing Tools",
};

type SearchParams = { [key: string]: string | string[] | undefined };

// A shared plan arrives as query params, e.g. /expansion?cn=9&cd=12&cs=16&p=EC_1DC&k=4&m=2&an=6&ad=12&as=20
export default async function ExpansionPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const plan = planFromParams(await searchParams);

  return (
    <main className="mx-auto w-full max-w-[1120px] flex-1 px-4 pb-16 pt-6 sm:px-6">
      <ExpansionForm initial={plan ?? undefined} />
    </main>
  );
}
