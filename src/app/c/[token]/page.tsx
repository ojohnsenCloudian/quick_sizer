import { Suspense } from "react";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { ConfigGate } from "@/components/config-gate";

export default async function ConfigPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const exists = await prisma.config.findUnique({
    where: { token },
    select: { id: true },
  });

  if (!exists) {
    notFound();
  }

  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6 sm:py-10">
      <Suspense>
        <ConfigGate token={token} />
      </Suspense>
    </main>
  );
}
