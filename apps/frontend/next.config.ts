import type { NextConfig } from 'next';

const config: NextConfig = {
  async rewrites() {
    return [
      { source: '/api/health', destination: 'http://127.0.0.1:3001/health' },
      { source: '/api/health/db', destination: 'http://127.0.0.1:3001/health/db' },
    ];
  },
};
export default config;
