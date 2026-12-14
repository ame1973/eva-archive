import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  output: 'export',
  /* Frozen once per build; shown in the footer as last-updated. */
  env: { NEXT_PUBLIC_BUILD_TIME: new Date().toISOString() },
  images: { unoptimized: true },
  trailingSlash: true,
};

export default nextConfig;
