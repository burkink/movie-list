import { useLayoutEffect, useRef } from "react";

/**
 * A native modal <dialog> that opens when its component appears and closes when it goes away.
 *
 * It must be a layout effect: its cleanup runs while the dialog is still on the page, and only
 * then does close() give the keyboard focus back to the link or button that opened it.
 */
export function useModalDialog() {
  const dialog = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    const el = dialog.current;
    if (el && !el.open) el.showModal();
    return () => el?.close();
  }, []);

  return dialog;
}
