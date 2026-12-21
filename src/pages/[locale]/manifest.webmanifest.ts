import type { APIRoute } from 'astro';
import { manifest } from '../../lib/manifest';
import { PREFIXED_LANGS, type Lang } from '../../../lib/locale';

export const getStaticPaths = () =>
  PREFIXED_LANGS.map((locale) => ({ params: { locale } }));

export const GET: APIRoute = ({ params }) => manifest(params.locale as Lang);
