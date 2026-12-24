/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  experimental: {
    serverActions: {
      bodySizeLimit: "10mb",
    },
  },
  // Old addresses, for bookmarks.
  async redirects() {
    return [
      { source: "/depots/:path*", destination: "/offices/:path*", permanent: false },
      { source: "/time/pay-period/:path*", destination: "/time/by-person", permanent: false },
    ];
  },
};

module.exports = nextConfig;
