/** @type {import('next').NextConfig} */
export default {
  output: 'standalone',
  eslint: { ignoreDuringBuilds: true },
  experimental: { serverComponentsExternalPackages: ['playwright-core'] },
  images: { remotePatterns: [{ protocol: 'https', hostname: '**.ytimg.com' }] },
};
