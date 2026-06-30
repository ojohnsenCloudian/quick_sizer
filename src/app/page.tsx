import { CalculatorForm } from "@/components/calculator-form";

export default function Home() {
  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6 sm:py-10">
      <div className="mb-6 sm:mb-8">
        <h1 className="text-xl font-bold sm:text-2xl">Quick Sizer</h1>
        <p className="text-sm text-muted-foreground sm:text-base">
          Cloudian HyperStore storage calculator — size net usable capacity
          under Replication or Erasure Coding policies.
        </p>
      </div>
      <CalculatorForm />
    </main>
  );
}
