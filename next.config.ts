import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async headers() {
    return [
      {
        // The portal token lives in the URL path, so it IS the credential.
        // The global policy below already strips path and query cross-origin,
        // but no-referrer removes the Referer header entirely — defence in
        // depth for a link that gets forwarded through WhatsApp groups.
        source: "/portal/:path*",
        headers: [{ key: "Referrer-Policy", value: "no-referrer" }],
      },
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
        ],
      },
    ];
  },
  experimental: {
    serverActions: {
      // Raised from 1MB default. The largest app-validated upload is
      // uploadLeaseDocument's 15MB cap (lib/dates.ts-adjacent
      // app/(app)/tenants/[id]/lease/actions.ts) — this was previously set
      // to 12mb, *below* that cap, so a 12-15MB lease document would be
      // rejected by Next's raw-body limit (a generic 413) before ever
      // reaching the app's own size check and its friendly Spanish error
      // message. Bumped past the largest cap with headroom for multipart
      // boundary/header overhead, per Next's own guidance on this option.
      bodySizeLimit: "16mb",
    },
  },
};

export default nextConfig;
