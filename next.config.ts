import type { NextConfig } from "next";

/**
 * X-Robots-Tag headers for internal reference routes.
 *
 * This is a second enforcement layer on top of robots.txt:
 *   - Works for headless crawlers that skip robots.txt
 *   - Works for AI training scrapers (GPTBot, CCBot, Amazonbot, etc.)
 *   - Works even if the HTML is never parsed
 *
 * When SITE_INDEXABLE isn't "true" (pre-launch default), this header is also
 * added to every route site-wide — mirrors app/robots.ts and the `robots`
 * field on metadata in app/layout.tsx. Flip SITE_INDEXABLE=true to go live.
 *
 * noindex     — don't add to search index
 * nofollow    — don't follow links on these pages
 * noarchive   — don't cache / show a cached version
 * noimageindex — don't index images on these pages
 */
const NOINDEX_HEADER = {
  key: "X-Robots-Tag",
  value: "noindex, nofollow, noarchive, noimageindex",
};

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "picsum.photos",
      },
      {
        protocol: "https",
        hostname: "*.r2.dev",
      },
    ],
  },
  async redirects() {
    return [
      // The sign-up role step was removed (roles are edited in Profile); old
      // bookmarks and in-flight tabs land back at the start of Register.
      { source: "/register/role", destination: "/register", permanent: false },
    ];
  },
  async headers() {
    const siteWide =
      process.env.SITE_INDEXABLE === "true"
        ? []
        : [{ source: "/:path*", headers: [NOINDEX_HEADER] }];

    return [
      ...siteWide,
      {
        source: "/design-system/:path*",
        headers: [NOINDEX_HEADER],
      },
      {
        source: "/snippets/:path*",
        headers: [NOINDEX_HEADER],
      },
    ];
  },
};

export default nextConfig;
