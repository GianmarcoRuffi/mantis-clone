/** @type {import('next').NextConfig} */
const nextConfig = {
  ...(process.env.MANTIS_STANDALONE === '1' && { output: 'standalone' }),
  experimental: {
    serverComponentsExternalPackages: ['pdfkit'],
  },
};

export default nextConfig;
