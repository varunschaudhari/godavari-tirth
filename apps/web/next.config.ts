import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // One self-contained server bundle for the VPS (Docker or PM2).
  output: "standalone",
  transpilePackages: ["@gt/shared"],
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
        ],
      },
    ];
  },
};

export default nextConfig;
