/** @type {import('next').NextConfig} */
// PORTAL_REDIRECT_TO (set only on the old Vercel project, once the new
// address works): send every page on *.vercel.app to the same path there,
// e.g. https://orders.vilag.io. The service worker and the offline page are
// left alone so phones that installed the app can still update it.
const redirectTo = (process.env.PORTAL_REDIRECT_TO || "").replace(/\/+$/, "");

const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  async redirects() {
    if (!redirectTo) return [];
    return [{
      source: "/:path((?!sw\\.js$|offline\\.html$).*)",
      has: [{ type: "host", value: "(?<sub>.*)\\.vercel\\.app" }],
      destination: `${redirectTo}/:path`,
      permanent: false,
    }];
  },
};

export default nextConfig;
