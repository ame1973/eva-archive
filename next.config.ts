import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  output: 'export',
  /* Frozen once per build; shown in the footer as last-updated. */
  env: { NEXT_PUBLIC_BUILD_TIME: new Date().toISOString() },
  images: { unoptimized: true },
  trailingSlash: true,
  /* app/global-not-found.tsx: the two root layouts (English +
     locale) leave no single layout for a top-level not-found. */
  experimental: { globalNotFound: true },
};

export default nextConfig;
