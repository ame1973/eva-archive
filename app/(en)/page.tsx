import type { Metadata } from 'next';
import { renderViewRoute, viewRouteMetadata } from '../../lib/route-pages';

export const metadata: Metadata = viewRouteMetadata('home');

export default function HomePage() {
  return renderViewRoute('home');
}
