import type { NextConfig } from "next";

// Sent with every response (issue #191). The content policy here is the part that needs no per-page nonce: nobody may
// frame the site (clickjacking the admin), plugins are off, and a planted <base> can't redirect links. Pages get the
// full policy, with the script rules, from the middleware (src/lib/content-policy.ts, issue #201); this one remains for
// API routes and files. Static files get the same headers from public/_headers, since Cloudflare serves those directly.
const securityHeaders = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), browsing-topics=()" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  // Lets a production build run alongside the dev server without sharing a build folder.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // Bundle Prisma's generated client for the Workers runtime (issue #4).
  serverExternalPackages: ["@prisma/client", ".prisma/client"],
  // Admin photo uploads go through a server action, which Next.js caps at 1 MB by default. Allow a few photos per
  // upload; each photo is still limited to 6 MB in uploadImages (issue #3).
  experimental: { serverActions: { bodySizeLimit: "25mb" } },
  // Uploaded photos live in Supabase Storage (issue #3); let next/image optimise them like local photos.
  images: {
    remotePatterns: [{ protocol: "https", hostname: "*.supabase.co", pathname: "/storage/v1/object/public/**" }],
  },
};

export default nextConfig;

// Gives `next dev` access to Cloudflare bindings (issue #4).
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";
initOpenNextCloudflareForDev();
