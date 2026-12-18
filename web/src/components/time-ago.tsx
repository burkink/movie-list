"use client";

import { useSyncExternalStore } from "react";

import { formatDay, timeAgo } from "@/lib/time-ago";

function subscribe(onChange: () => void) {
  const timer = setInterval(onChange, 60_000);
  return () => clearInterval(timer);
}

/** A relative time that stays current. The server (and hydration) render the date instead. */
export function TimeAgo({ iso }: { iso: string }) {
  const minute = useSyncExternalStore(
    subscribe,
    () => Math.floor(Date.now() / 60_000),
    () => null,
  );
  return (
    <time dateTime={iso} title={formatDay(iso)}>
      {timeAgo(iso, minute === null ? null : minute * 60_000)}
    </time>
  );
}
