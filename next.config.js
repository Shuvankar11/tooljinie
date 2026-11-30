/** @type {import('next').NextConfig} */
const isStaticExport = process.env.STATIC_EXPORT === 'true';

const nextConfig = {
  ...(isStaticExport
    ? {
        output: 'export',
        pageExtensions: ['tsx', 'jsx'],
        images: {
          unoptimized: true,
        },
      }
    : {
        experimental: {
          serverComponentsExternalPackages: [
            'jsdom',
            '@napi-rs/canvas',
            'youtubei.js',
            'bgutils-js',
            'googlevideo',
          ],
        },
        // TODO(security): Add Content-Security-Policy headers for production deployment.
        // Consider adding: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:;
        async headers() {
          return [
            {
              source: '/(.*)',
              headers: [
                { key: 'X-Frame-Options', value: 'DENY' },
                { key: 'X-Content-Type-Options', value: 'nosniff' },
                { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
                {
                  key: 'Permissions-Policy',
                  value: 'camera=(), microphone=(), geolocation=()',
                },
              ],
            },
          ];
        },
      }),
};

module.exports = nextConfig;
