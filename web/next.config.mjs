/** @type {import('next').NextConfig} */
const nextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  compress: false,
  async rewrites() {
    return [{ source: "/engine/:path*", destination: `${process.env.ENGINE_URL || "http://127.0.0.1:8010"}/:path*` }];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
