/** @type {import('next').NextConfig} */
export default {
  output: 'standalone',
  eslint: { ignoreDuringBuilds: true },
  images: { remotePatterns: [{ protocol: 'https', hostname: '**.ytimg.com' }] },
};
