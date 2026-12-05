import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Static export — the site is served as plain files by its own Cloudflare Pages project.
  output: "export",
  // Static export cannot use the default Image Optimization API (there is no server
  // behind it), so next/image serves images as-is; the JSX still gives us width/height
  // (aspect-ratio), alt and the lint rule for free.
  images: {
    unoptimized: true,
  },
  /* config options here */
  experimental: {
    // next dev writes a feedback block into AGENTS.md when this is on. It is off —
    // AGENTS.md stays a project file, not a generated one.
    agentFeedback: false,
  },
  // cacheComponents / partialPrefetching are dropped for the static export: PPR cannot be
  // enabled in export mode (build fails). The public site is fully static — no server code.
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
