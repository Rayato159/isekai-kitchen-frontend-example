import type { NextConfig } from "next";

function policy(local: boolean) {
  const objects = "https://storage.googleapis.com" + (local ? " http://127.0.0.1:9081" : "");
  return {
    key: "Content-Security-Policy",
    value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; img-src 'self' blob: data:; connect-src 'self' " + objects,
  };
}

const config: NextConfig = {
  output: process.env.STANDALONE_BUILD === "1" ? "standalone" : undefined,
  agentRules: false,
  experimental: { agentUpgrade: false },
  poweredByHeader: false,
  devIndicators: false,
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "same-origin" },
        policy(false),
      ],
    }, {
      // The local object service must never be reachable from the public site.
      source: "/:path*",
      has: [{ type: "host", value: "localhost" }],
      headers: [policy(true)],
    }];
  },
};
export default config;
