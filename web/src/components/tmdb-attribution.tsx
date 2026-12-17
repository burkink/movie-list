import Image from "next/image";

/** TMDB's required notice and approved logo, kept less prominent than the site's own name. */
export function TmdbAttribution({ className = "" }: { className?: string }) {
  return (
    <div className={`flex items-center gap-3 text-xs text-muted ${className}`}>
      <a href="https://www.themoviedb.org" target="_blank" rel="noreferrer" className="shrink-0" aria-label="TMDB">
        <Image src="/tmdb-logo.svg" alt="TMDB" width={86} height={11} unoptimized className="h-2.5 w-auto" />
      </a>
      <p>This product uses the TMDB API but is not endorsed or certified by TMDB.</p>
    </div>
  );
}
