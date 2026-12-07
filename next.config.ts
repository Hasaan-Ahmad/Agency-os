import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  serverExternalPackages: ["pg", "pg-boss", "pino", "@prisma/adapter-pg", "nodemailer"],
  experimental: {
    // CSV uploads go through a Server Action; the service enforces UPLOAD_MAX_BYTES (default 20 MB).
    serverActions: { bodySizeLimit: "21mb" },
    // proxy.ts runs on every route and buffers bodies (default 10 MB).
    proxyClientMaxBodySize: "21mb",
  },
};

export default nextConfig;
