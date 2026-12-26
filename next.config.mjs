/** @type {import('next').NextConfig} */
// The old address (*.vercel.app) after the move to orders.vilag.io. Set on
// the Vercel project only:
//   PORTAL_OLD_HOST_PAGE=moved  every page shows the "we've moved" page
//                               (app/moved) and the API is closed;
//   PORTAL_REDIRECT_TO=<url>    otherwise, every page redirects there.
// The service worker, offline page, page assets and brand images are left
// alone so the moved page renders and installed phones still update.
const redirectTo = (process.env.PORTAL_REDIRECT_TO || "").replace(/\/+$/, "");
const movedPage = process.env.PORTAL_OLD_HOST_PAGE === "moved";
const OLD_HOST = [{ type: "host", value: "(?<sub>.*)\\.vercel\\.app" }];
const KEEP = "api/|manifest\\.webmanifest$|sw\\.js$|offline\\.html$|moved$|_next/|brand/|icons/|fonts/|favicon";

const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  async redirects() {
    if (movedPage || !redirectTo) return [];
    return [{
      source: "/:path((?!sw\\.js$|offline\\.html$).*)",
      has: OLD_HOST,
      destination: `${redirectTo}/:path`,
      permanent: false,
    }];
  },
  async rewrites() {
    if (!movedPage) return [];
    return {
      beforeFiles: [
        { source: `/api/:path*`, has: OLD_HOST, destination: "/api/moved" },
        { source: `/:path((?!${KEEP}).*)`, has: OLD_HOST, destination: "/moved" },
      ],
    };
  },
};

export default nextConfig;
