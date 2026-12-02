/** @type {import('next').NextConfig} */
export default {
  eslint: { ignoreDuringBuilds: true },
  images: { remotePatterns: [{ protocol: 'https', hostname: '**.ytimg.com' }] },
};
