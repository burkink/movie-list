"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";

/**
 * A YouTube trailer behind a click: until then it is a thumbnail, so opening a Film loads no
 * YouTube player. The box keeps a 16:9 shape either way, so nothing jumps when it loads.
 */
export function Trailer({ youtubeKey, title }: { youtubeKey: string; title: string }) {
  const [playing, setPlaying] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);

  // Closing the film modal, or leaving the film page, doesn't unmount this: Next keeps the old
  // route mounted but hidden (React Activity), and a hidden YouTube player keeps playing. Hiding
  // runs this cleanup, so stop the player at once and go back to the thumbnail.
  useEffect(() => {
    if (!playing) return;
    const player = frame.current;
    return () => {
      if (player) player.src = "about:blank";
      setPlaying(false);
    };
  }, [playing]);

  return (
    <div className="relative aspect-video w-full overflow-hidden rounded-lg bg-surface">
      {playing ? (
        <iframe
          ref={frame}
          src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(youtubeKey)}?autoplay=1&rel=0`}
          title={`Trailer for ${title}`}
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
          className="absolute inset-0 h-full w-full"
        />
      ) : (
        <button
          type="button"
          onClick={() => setPlaying(true)}
          aria-label={`Play the trailer for ${title}`}
          className="group absolute inset-0 h-full w-full"
        >
          <Image
            src={`https://i.ytimg.com/vi/${encodeURIComponent(youtubeKey)}/hqdefault.jpg`}
            alt=""
            fill
            unoptimized
            sizes="(min-width: 768px) 40rem, 100vw"
            className="object-cover opacity-80 transition-opacity group-hover:opacity-100"
          />
          <span className="absolute inset-0 flex items-center justify-center">
            <span className="flex items-center gap-2 rounded-full bg-background/85 px-4 py-2 text-sm text-foreground backdrop-blur">
              ▶ Play trailer
            </span>
          </span>
        </button>
      )}
    </div>
  );
}
