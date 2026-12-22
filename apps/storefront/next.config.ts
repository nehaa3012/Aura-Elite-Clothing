import { readRootPublicEnv } from "@aura/config/public-env";
import type { NextConfig } from "next";

type RemotePattern = NonNullable<NonNullable<NextConfig["images"]>["remotePatterns"]>[number];

function buildImageRemotePatterns(): RemotePattern[] {
  const patterns: RemotePattern[] = [];

  const publicBase = process.env["S3_PUBLIC_BASE_URL"];
  if (!publicBase && process.env["NODE_ENV"] === "production") {
    console.warn(
      "[storefront next.config] S3_PUBLIC_BASE_URL is not set at build time; remote media images and CSP <MEDIA_ORIGIN> will be omitted.",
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

function toOrigin(value: string | undefined): string | null {
  if (!value) return null;
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

const publicEnv = readRootPublicEnv();

function buildCspReportOnly(): string {
  const isProd = process.env["NODE_ENV"] === "production";

  const apiOrigins = [
    ...new Set(
      [
        toOrigin(publicEnv["NEXT_PUBLIC_API_URL"] ?? process.env["NEXT_PUBLIC_API_URL"]),
        toOrigin(process.env["API_URL"]),
        ...(!isProd ? ["http://localhost:4000"] : []),
      ].filter((origin): origin is string => origin !== null),
    ),
  ];

  const mediaOrigins = [
    ...new Set(
      [
        toOrigin(process.env["S3_PUBLIC_BASE_URL"]),
        ...(!isProd ? ["http://localhost:9000"] : []),
      ].filter((origin): origin is string => origin !== null),
    ),
  ];

  const connectSrc = ["'self'", ...apiOrigins, ...mediaOrigins].join(" ");
  const imgSrc = ["'self'", ...mediaOrigins, "data:", "blob:"].join(" ");
  const mediaSrc = ["'self'", ...mediaOrigins].join(" ");

  return [
    "default-src 'self'",
    // 'unsafe-inline' is temporary in Report-Only until nonce wiring in E4/P6; no blanket 'unsafe-eval'.
    "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'",
    "style-src 'self' 'unsafe-inline'",
    "worker-src 'self' blob:",
    `connect-src ${connectSrc}`,
    `img-src ${imgSrc}`,
    `media-src ${mediaSrc}`,
    "font-src 'self' data:",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");
}

const nextConfig: NextConfig = {
  transpilePackages: ["@aura/ui", "@aura/api-client", "@aura/contracts", "@aura/utils"],
  poweredByHeader: false,
  env: publicEnv,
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
          { key: "Content-Security-Policy-Report-Only", value: buildCspReportOnly() },
        ],
      },
    ];
  },
};

export default nextConfig;
