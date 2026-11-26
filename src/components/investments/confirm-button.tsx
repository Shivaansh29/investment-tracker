"use client";

import { useState, useTransition } from "react";
import { AlertDialog } from "@base-ui/react/alert-dialog";
import { Button } from "@/components/ui/button";
import { FormMessage } from "@/components/investments/fields";

/**
 * A button that asks before doing something that can't be undone (deleting an
 * investment, a transaction, an import). The confirm button says exactly what will
 * happen; focus starts on Cancel so a stray Enter doesn't delete anything.
 */
export function ConfirmButton({
  label,
  title,
  description,
  confirmLabel,
  onConfirm,
  size = "lg",
  variant = "destructive",
  className,
}: {
  label: React.ReactNode;
  title: string;
  description: string;
  confirmLabel: string;
  /** Returns an error message to show, or nothing when it worked. */
  onConfirm: () => Promise<string | void>;
  size?: "sm" | "lg" | "xl";
  variant?: "destructive" | "outline" | "ghost";
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return (
    <AlertDialog.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setError(null);
      }}
    >
      <AlertDialog.Trigger
        render={<Button type="button" variant={variant} size={size} className={className} />}
      >
        {label}
      </AlertDialog.Trigger>
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className="bg-background/70 fixed inset-0 z-50 transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0 motion-reduce:transition-none" />
        <AlertDialog.Popup className="bg-popover border-line fixed top-1/2 left-1/2 z-50 w-[min(28rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 space-y-4 rounded-lg border p-6 transition-[opacity,scale] duration-200 data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0 motion-reduce:transition-none">
          <AlertDialog.Title className="type-condensed text-3xl leading-none font-bold">
            {title}
          </AlertDialog.Title>
          <AlertDialog.Description className="text-muted-foreground text-sm leading-relaxed">
            {description}
          </AlertDialog.Description>
          {error && <FormMessage tone="error">{error}</FormMessage>}
          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <AlertDialog.Close
              render={<Button type="button" variant="outline" size="lg" autoFocus />}
            >
              Cancel
            </AlertDialog.Close>
            <Button
              type="button"
              variant="destructive"
              size="lg"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const problem = await onConfirm();
                  if (problem) setError(problem);
                  else setOpen(false);
                })
              }
            >
              {pending ? "Working…" : confirmLabel}
            </Button>
          </div>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
