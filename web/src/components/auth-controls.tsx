"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

import { SearchButton } from "@/components/owner-tools";
import { authClient } from "@/lib/auth-client";
import { NOT_OWNER_ERROR } from "@/lib/owner-gate";

const ERROR_MESSAGES: Record<string, string> = {
  [NOT_OWNER_ERROR]: "Only the owner can log in here. Browsing is open to everyone.",
};

/** Reads ?error= left by a refused or failed login, then removes it from the URL. */
function useLoginError(): [string | null, () => void] {
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    const url = new URL(window.location.href);
    const code = url.searchParams.get("error");
    if (!code) return;
    url.searchParams.delete("error");
    url.searchParams.delete("error_description");
    window.history.replaceState(null, "", url);
    // Reading the URL is only possible after hydration, so this one state update is deliberate.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMessage(ERROR_MESSAGES[code] ?? "Logging in didn't work. Please try again.");
  }, []);

  return [message, () => setMessage(null)];
}

/**
 * Log in / log out in the nav. Rendered only on the client after the session check,
 * so the server HTML (and the cached public page) is the same for every Visitor.
 */
export function AuthControls() {
  const { data: session, isPending } = authClient.useSession();
  const [error, dismissError] = useLoginError();
  const [busy, setBusy] = useState(false);

  async function logIn() {
    setBusy(true);
    await authClient.signIn.social({ provider: "github", callbackURL: "/", errorCallbackURL: "/" });
  }

  async function logOut() {
    setBusy(true);
    await authClient.signOut();
    setBusy(false);
  }

  const button =
    "rounded-full border border-rule px-3 py-1.5 text-sm text-muted transition-colors hover:text-foreground disabled:opacity-50";

  return (
    <>
      <div className="flex min-w-[4.5rem] items-center justify-end gap-2">
        {isPending ? null : session ? (
          <>
            <SearchButton />
            <span className="hidden text-sm text-muted lg:inline">{session.user.name}</span>
            <button type="button" onClick={logOut} disabled={busy} className={button}>
              Log out
            </button>
          </>
        ) : (
          <button type="button" onClick={logIn} disabled={busy} className={button}>
            Log in
          </button>
        )}
      </div>
      {/* Portalled to <body>: the nav's backdrop-blur would otherwise trap position: fixed. */}
      {error
        ? createPortal(
            <div
              role="alert"
              className="fixed inset-x-4 bottom-4 z-50 mx-auto flex max-w-md items-start justify-between gap-4 rounded-2xl border border-rule bg-surface px-4 py-3 text-sm shadow-lg"
            >
              <p>{error}</p>
              <button type="button" onClick={dismissError} aria-label="Dismiss" className="text-muted hover:text-foreground">
                ✕
              </button>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
