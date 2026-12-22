import { readRootPublicEnv } from "@aura/config/public-env";
import type { NextConfig } from "next";

type RemotePattern = NonNullable<NonNullable<NextConfig["images"]>["remotePatterns"]>[number];

function buildImageRemotePatterns(): RemotePattern[] {
  const patterns: RemotePattern[] = [];

  const publicBase = process.env["S3_PUBLIC_BASE_URL"];
  if (!publicBase && process.env["NODE_ENV"] === "production") {
    console.warn(
      "[admin next.config] S3_PUBLIC_BASE_URL is not set at build time; remote media image patterns will be omitted.",
    );
  }
  if (publicBase) {
    try {
      const parsed = new URL(publicBase);
      const cleanPath = parsed.pathname.replace(/\/+$/, "");
      patterns.push({
        protocol: parsed.protocol === "https:" ? "https" : "http",
        hostname: parsed.hostname,
        ...(parsed.port ? { port: parsed.port } : {}),
        pathname: `${cleanPath}/**`,
      });
    } catch {
      // Ignore malformed env URL at config time; API startup validates S3 config.
    }
  }

  if (process.env["NODE_ENV"] !== "production") {
    patterns.push(
      {
        protocol: "http",
        hostname: "localhost",
        port: "9000",
        pathname: "/**",
      },
      {
        protocol: "http",
        hostname: "127.0.0.1",
        port: "9000",
        pathname: "/**",
      },
    );
  }

  return patterns;
}

const nextConfig: NextConfig = {
  transpilePackages: ["@aura/ui", "@aura/api-client", "@aura/contracts", "@aura/utils"],
  poweredByHeader: false,
  env: readRootPublicEnv(),
  images: {
    remotePatterns: buildImageRemotePatterns(),
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "Cache-Control", value: "no-store" },
        ],
      },
    ];
  },
};

export default nextConfig;
