import type { NextConfig } from 'next';
/** NFR-03: decision screens must not be framed by another site. The API sets its own headers. */
const protection = [
  { key: 'Content-Security-Policy', value: "frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'" },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'same-origin' },
];
const config: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [{ source: '/((?!api/).*)', headers: protection }];
  },
  async rewrites() {
    return [{source: '/api/v1/:path*', destination: (process.env.API_ORIGIN || 'http://127.0.0.1:4000') + '/api/v1/:path*'}];
  }
};
export default config;
