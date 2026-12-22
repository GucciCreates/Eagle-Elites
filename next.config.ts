import type { NextConfig } from "next";
import { OLD_WEBSITE_REDIRECTS } from "./lib/public/old-website";

const nextConfig: NextConfig = {
  /* config options here */
  experimental: {
    agentUpgrade: "security",
    agentFeedback: true,
    // Styles arrive with the HTML instead of a render-blocking request.
    // Tailwind keeps the CSS small, so this mainly speeds up first visits.
    inlineCss: true,
  },
  // Basic protection on every page: no showing the site inside another
  // site's frame (a trick to fool people into clicking), no guessing file
  // types, and no camera or microphone. Location stays on for the driver app.
  headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(self)" },
        ],
      },
    ];
  },
  // Links to the WordPress site that used to be at eagleselitepk.com.
  redirects() {
    return OLD_WEBSITE_REDIRECTS;
  },
  cacheComponents: true,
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
