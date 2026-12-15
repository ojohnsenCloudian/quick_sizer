"use client";

import { useState } from "react";
import { CheckIcon, CopyIcon } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { formatCode } from "@/lib/code-format";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";

export type SavedInfo = { token: string; shareCode: string; editCode: string };

export function shareUrl(token: string) {
  return `${typeof window !== "undefined" ? window.location.origin : ""}/c/${token}`;
}

function useCopy(label: string) {
  const [copied, setCopied] = useState(false);
  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      toast.success(`${label} copied`);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Could not copy");
    }
  }
  return { copied, copy };
}

function LinkRow({ token, compact = false }: { token: string; compact?: boolean }) {
  const { copied, copy } = useCopy("Link");
  const url = shareUrl(token);
  return (
    <div className={cn("flex items-center gap-2 border border-border", compact ? "rounded-[10px] py-1 pl-2.5 pr-1" : "rounded-xl py-1.5 pl-3.5 pr-1.5")}>
      <span className={cn("min-w-0 flex-1 truncate font-mono", compact ? "text-xs" : "text-[13px]")}>
        {compact ? url.replace(/^https?:\/\//, "") : url}
      </span>
      <button
        type="button"
        onClick={() => copy(url)}
        className={cn(
          "inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-primary font-semibold text-primary-foreground hover:bg-primary/85",
          compact ? "h-7 px-2.5 text-xs" : "h-[34px] px-3 text-[13px]"
        )}
      >
        {copied ? <CheckIcon className="size-3.5" /> : !compact && <CopyIcon className="size-3.5" />}
        {compact ? "Copy" : "Copy link"}
      </button>
    </div>
  );
}

function CodeTile({
  label,
  value,
  hint,
  muted,
  compact = false,
}: {
  label: string;
  value: string;
  hint: string;
  muted?: boolean;
  compact?: boolean;
}) {
  const { copied, copy } = useCopy(label);
  return (
    <div className={cn("flex flex-col gap-1.5 border border-border", compact ? "rounded-[10px] px-3 py-2.5" : "rounded-xl px-4 py-3.5", muted && "bg-muted/50")}>
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold uppercase tracking-[0.04em] text-muted-foreground">{label}</span>
        {!compact && (
          <button
            type="button"
            onClick={() => copy(value)}
            aria-label={`Copy ${label.toLowerCase()}`}
            className="inline-flex size-7 items-center justify-center rounded-[7px] border border-border bg-card hover:bg-muted"
          >
            {copied ? <CheckIcon className="size-3.5 text-emerald-600 dark:text-emerald-400" /> : <CopyIcon className="size-3.5" />}
          </button>
        )}
      </div>
      <button
        type="button"
        onClick={() => copy(value)}
        className={cn(
          "whitespace-nowrap text-left font-mono font-medium",
          value.length > 6 ? (compact ? "text-lg tracking-[0.04em]" : "text-[22px] tracking-[0.08em]") : compact ? "text-xl tracking-[0.14em]" : "text-[26px] tracking-[0.18em]"
        )}
        title={`Copy ${label.toLowerCase()}`}
      >
        {value}
      </button>
      <div className={cn("text-muted-foreground", compact ? "text-[11px] leading-[14px]" : "text-xs leading-4")}>{hint}</div>
    </div>
  );
}

export function SavedDialog({
  info,
  onClose,
  onOpen,
}: {
  info: SavedInfo | null;
  onClose: () => void;
  onOpen: (token: string) => void;
}) {
  return (
    <Dialog open={!!info} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-[520px] overflow-hidden rounded-[18px] p-0">
        {info && (
          <>
            <div className="flex flex-col gap-1.5 px-6 pt-6">
              <div className="flex size-10 items-center justify-center rounded-xl bg-brand/25 text-brand-ink-strong">
                <CheckIcon className="size-5" strokeWidth={2.5} />
              </div>
              <DialogTitle className="mt-2 text-xl font-semibold tracking-[-0.01em]">Sizing saved</DialogTitle>
              <DialogDescription>Copy these now. For privacy, codes are shown only once.</DialogDescription>
            </div>
            <div className="flex flex-col gap-3 px-6 py-5">
              <LinkRow token={info.token} />
              <div className="grid grid-cols-2 gap-3">
                <CodeTile label="Share code" value={info.shareCode} hint="Recipients need this to view. Send it with the link." />
                <CodeTile label="Edit code" value={formatCode(info.editCode)} hint="Keep private. Lets you change this sizing later." muted />
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t border-border bg-background px-6 py-3.5">
              <button
                type="button"
                onClick={onClose}
                className="h-[38px] whitespace-nowrap rounded-[9px] border border-border bg-card px-3.5 font-medium hover:bg-muted"
              >
                Keep editing
              </button>
              <button
                type="button"
                onClick={() => onOpen(info.token)}
                className="h-[38px] whitespace-nowrap rounded-[9px] bg-primary px-3.5 font-medium text-primary-foreground hover:bg-primary/85"
              >
                Open saved sizing
              </button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function SavedInlineCard({ info, onOpen }: { info: SavedInfo | null; onOpen: (token: string) => void }) {
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-brand/60 bg-card px-5 py-[18px] animate-in fade-in slide-in-from-right-2 duration-200">
      <div className="flex items-center gap-2 font-semibold">
        <span className="inline-flex size-[22px] items-center justify-center rounded-full bg-brand">
          <CheckIcon className="size-3 text-foreground" strokeWidth={3.5} />
        </span>
        Saved
      </div>
      {info ? (
        <>
          <p className="text-xs leading-4 text-muted-foreground">Copy these now; codes are shown only once.</p>
          <LinkRow token={info.token} compact />
          <div className="grid grid-cols-2 gap-2">
            <CodeTile label="Share code" value={info.shareCode} hint="For viewers" compact />
            <CodeTile label="Edit code" value={formatCode(info.editCode)} hint="Keep private" muted compact />
          </div>
          <button
            type="button"
            onClick={() => onOpen(info.token)}
            className="h-9 rounded-[9px] border border-border bg-card font-medium hover:bg-muted"
          >
            Open saved sizing
          </button>
        </>
      ) : (
        <p className="text-xs leading-4 text-muted-foreground">Changes saved to the same link and codes.</p>
      )}
    </div>
  );
}
