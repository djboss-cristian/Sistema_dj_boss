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
    const csp = [
      "default-src 'self'",
      "base-uri 'self'",
      "frame-ancestors 'none'",
      "form-action 'self'",
      "object-src 'none'",
      "img-src 'self' data: blob: https://*.supabase.co",
      "font-src 'self' data:",
      "style-src 'self' 'unsafe-inline'",
      // Next.js App Router usa scripts inline/hidratação; unsafe-inline mantém compatibilidade.
      // Evoluir para nonce/hash em etapa dedicada.
      "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://*.supabase.co",
      "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://api.anthropic.com https://*.pluggy.ai https://cdn.pluggy.ai https://api.brasilapi.com.br",
      "frame-src 'self' https://*.supabase.co https://connect.pluggy.ai",
      "worker-src 'self' blob:",
      'upgrade-insecure-requests',
    ].join('; ');

    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(self), microphone=(), geolocation=()' },
          { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
          { key: 'Content-Security-Policy-Report-Only', value: csp },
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
