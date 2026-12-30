import type { NextConfig } from "next";

// The browser only talks to this origin. /api/* is forwarded to FastAPI, so the session
// cookie stays first-party and no CORS is needed (ADR-0008).
const BACKEND_URL = process.env.BACKEND_URL ?? "http://127.0.0.1:8000";

const nextConfig: NextConfig = {
  // The browser tests build into their own folder, so they never replace the normal build.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // Set by web/Dockerfile: a self-contained server without node_modules.
  output: process.env.NEXT_OUTPUT === "standalone" ? "standalone" : undefined,
  devIndicators: { position: "bottom-right" },
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    // Every signed-in page checks the session with the backend on each navigation, on
    // purpose: a role change, a disabled account or an ended session applies on the next
    // click. That check is never cached, so these navigations are not instant. Validate
    // only segments that opt in with `export const instant = true`.
    instantInsights: { validationLevel: "manual-warning" },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${BACKEND_URL}/:path*` }];
  },
};

export default nextConfig;
