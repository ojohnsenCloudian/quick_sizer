import { requireFeature } from "@/lib/features";

// Switched on and off in /admin; when off, every page under /hardwarespec returns 404.
export default async function Layout({ children }: { children: React.ReactNode }) {
  await requireFeature("hardware");
  return children;
}
