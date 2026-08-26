import Image from "next/image";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

export function Header() {
  return (
    <header className="sticky top-0 z-40 border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80">
      <div className="mx-auto flex w-full max-w-5xl items-center gap-3 px-4 py-3 sm:px-6">
        <Link href="/" className="flex items-center gap-2.5">
          <Image
            src="/cloudian-logo-nav.png"
            alt="Cloudian"
            width={502}
            height={95}
            className="h-7 w-auto sm:h-8"
            priority
          />
        </Link>
        <div className="ml-auto flex items-center gap-2">
          <Link href="/hardwarespec" className={buttonVariants({ variant: "default" })}>
            Hardware Guide
          </Link>
          <Link href="/mcp" className={buttonVariants({ variant: "default" })}>
            MCP
          </Link>
          <Link href="/help" className={buttonVariants({ variant: "default" })}>
            Help
          </Link>
        </div>
      </div>
    </header>
  );
}
