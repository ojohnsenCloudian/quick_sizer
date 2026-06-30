"use client";

import { useState } from "react";
import { Share2Icon, CheckIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

export function ShareButton() {
  const [copied, setCopied] = useState(false);

  async function handleShare() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      toast.success("Link copied to clipboard");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Could not copy link");
    }
  }

  return (
    <Button onClick={handleShare} variant="outline">
      {copied ? <CheckIcon /> : <Share2Icon />}
      {copied ? "Copied" : "Share"}
    </Button>
  );
}
