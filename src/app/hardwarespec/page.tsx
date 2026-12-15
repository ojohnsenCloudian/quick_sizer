import { HardwareGuide, type HardwareGuideInitial } from "@/components/hardware-guide";
import { HARDWARE_MODELS, type HardwareId } from "@/lib/hardware";

type SearchParams = { [key: string]: string | string[] | undefined };

// Opens on a node when linked with ?hw=hdd-4u&size=20&drives=45&nodes=6 (all optional).
export default async function HardwareSpecPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const get = (k: string) => (Array.isArray(sp[k]) ? sp[k]![0] : (sp[k] as string | undefined));
  const model = HARDWARE_MODELS.find((m) => m.id === (get("hw") as HardwareId));
  const num = (k: string, max: number) => {
    const n = Number(get(k));
    return Number.isFinite(n) && n > 0 && n <= max ? n : undefined;
  };
  const initial: HardwareGuideInitial | undefined = model
    ? {
        id: model.id,
        size: model.sizeOptions.find((s) => s === num("size", 100)),
        drives: model.driveCounts.find((d) => d === num("drives", 100)),
        nodes: num("nodes", 2000) && Math.floor(num("nodes", 2000)!),
      }
    : undefined;
  return <HardwareGuide key={get("hw") ?? "default"} initial={initial} />;
}
