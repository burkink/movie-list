"use client";

import type { ReactNode } from "react";

import { useModalDialog } from "@/lib/use-modal-dialog";

/**
 * A native modal <dialog> for the Owner's tools: top layer, focus trap and Escape for free.
 * It opens when mounted and closes when unmounted; `onCancel` handles Escape and the backdrop.
 */
export function OwnerDialog({
  label,
  onCancel,
  placement = "center",
  children,
}: {
  label: string;
  onCancel: () => void;
  placement?: "center" | "top";
  children: ReactNode;
}) {
  const dialog = useModalDialog();

  return (
    <dialog
      ref={dialog}
      aria-label={label}
      onCancel={(event) => {
        event.preventDefault();
        onCancel();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onCancel(); // click on the backdrop
      }}
      className={`${placement === "top" ? "mx-auto mt-[12vh] mb-auto" : "m-auto"} max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-xl overflow-y-auto rounded-xl outline-none border border-rule bg-background p-0 text-foreground shadow-2xl backdrop:bg-black/70 backdrop:backdrop-blur-sm`}
    >
      {children}
    </dialog>
  );
}
