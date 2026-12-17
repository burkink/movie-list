import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  // Posters load straight from TMDB's CDN (unoptimized) to stay inside Vercel's image quota.
  images: {
    remotePatterns: [new URL("https://image.tmdb.org/t/p/**")],
  },
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
