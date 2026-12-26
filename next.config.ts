import type { NextConfig } from "next";

// Basic anti-framing and sniffing headers, sent on every response. The CSP holds
// this one directive only: a script or style policy needs nonce support and is a
// recorded follow-up (docs/SECURITY.md).
const SECURITY_HEADERS = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
];

/** Production only: browsers must keep using HTTPS (they ignore it over HTTP). */
const HSTS = { key: "Strict-Transport-Security", value: "max-age=63072000" };

const nextConfig: NextConfig = {
  poweredByHeader: false,
  headers: async () => [
    {
      source: "/:path*",
      headers:
        process.env.NODE_ENV === "production" ? [...SECURITY_HEADERS, HSTS] : SECURITY_HEADERS,
    },
  ],
  // Browser tests use their own build folder. Next.js allows one `next dev`
  // per folder, so this lets a manual dev server and the tests run together.
  distDir: process.env.SKILLFORGE_DIST_DIR || ".next",
  cacheComponents: true,
  partialPrefetching: true,
  // The dev indicator would cover the sidebar's account row in screenshots.
  devIndicators: false,
  // `next dev` would otherwise write an AGENTS.md file, which this project doesn't use.
  agentRules: false,
  experimental: {
    // Production builds start cold: a 2026-11-26 build served a stylesheet
    // older than the code it was built from.
    turbopackFileSystemCacheForBuild: false,
    // The test servers start cold too: two 2026-11-26 browser runs were served a
    // stylesheet compiled before the latest `globals.css` edit. Unset, the
    // option keeps its default (on), as `npm run dev` does.
    ...(process.env.SKILLFORGE_DEV_CACHE === "off" && {
      turbopackFileSystemCacheForDev: false,
    }),
  },
  turbopack: {
    root: __dirname,
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
