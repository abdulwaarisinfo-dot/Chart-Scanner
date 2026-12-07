/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: { serverComponentsExternalPackages: ["mongoose", "sharp"] },
};

module.exports = nextConfig;
