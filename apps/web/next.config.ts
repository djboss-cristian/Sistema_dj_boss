import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['@djboss/core', '@djboss/crm', '@djboss/db', '@djboss/financeiro', '@djboss/eventos', '@djboss/producao', '@djboss/relatorios', '@djboss/simulador'],
  poweredByHeader: false,
  experimental: {
    // Comprovantes até 5 MB e anexos da produção (rider, fotos de palco) até 10 MB, com folga para o envio.
    serverActions: { bodySizeLimit: '11mb' },
  },
  turbopack: {
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(self), microphone=(), geolocation=()' },
          { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
        ],
      },
      {
        source: '/sw.js',
        headers: [
          { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
          { key: 'Content-Type', value: 'application/javascript; charset=utf-8' },
        ],
      },
    ];
  },
};

export default nextConfig;
