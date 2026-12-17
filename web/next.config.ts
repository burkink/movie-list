import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  // Posters and trailer thumbnails load straight from TMDB's and YouTube's CDNs (unoptimized),
  // to stay inside Vercel's image quota.
  images: {
    remotePatterns: [new URL("https://image.tmdb.org/t/p/**"), new URL("https://i.ytimg.com/vi/**")],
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
