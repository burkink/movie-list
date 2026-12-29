"use client";

import { useEffect, useState } from "react";

import { getOutdatedIndex } from "@/app/actions/plot-index";
import { useOwnerTools } from "@/components/owner-tools";
import { formatDay } from "@/lib/time-ago";

const RUNS = "https://github.com/burkink/movie-list/actions/workflows/build-plot-index.yml";

/** For the Owner only, and only when the monthly update of Plot search has stopped working. */
export function OutdatedIndexNote() {
  const { isOwner } = useOwnerTools();
  const [builtAt, setBuiltAt] = useState<string | null>(null);

  useEffect(() => {
    if (!isOwner) return;
    let live = true;
    getOutdatedIndex().then((res) => {
      if (live && res.ok) setBuiltAt(res.value);
    });
    return () => {
      live = false;
    };
  }, [isOwner]);

  if (!isOwner || !builtAt) return null;
  return (
    <aside aria-label="Out-of-date Plot index" className="mb-10 rounded-lg border border-rule bg-surface p-5 text-sm">
      <p className="text-foreground">
        Plot search still uses the index from {formatDay(builtAt)}, so newer films are missing.
      </p>
      <p className="mt-1">
        It should be replaced every month. Look at the{" "}
        <a href={RUNS} target="_blank" rel="noreferrer" className="underline underline-offset-4">
          latest builds on GitHub
        </a>
        . If none started this month, the GitHub token has probably expired: check Schedules in the Vercel project.
      </p>
    </aside>
  );
}
