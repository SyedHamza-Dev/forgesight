import type { NextConfig } from "next";

// The browser only talks to this origin. /api/* is forwarded to FastAPI, so the session
// cookie stays first-party and no CORS is needed (ADR-0008).
const BACKEND_URL = process.env.BACKEND_URL ?? "http://127.0.0.1:8000";

// React's development tools need eval; the production build does not.
const DEVELOPMENT = process.env.NODE_ENV === "development";

// What a page may load and who may show it. Inline scripts stay allowed: Next.js writes its own into
// every page, and marking them one by one (a nonce) needs pages that are never prepared ahead.
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${DEVELOPMENT ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const nextConfig: NextConfig = {
  poweredByHeader: false,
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
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: CONTENT_SECURITY_POLICY },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${BACKEND_URL}/:path*` }];
  },
};

export default nextConfig;
