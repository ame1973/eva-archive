import type { APIRoute, GetStaticPaths } from 'astro';
import { LANGS, type Lang } from '../../../../lib/locale';
import { buildQuiz } from '../../../../lib/quiz/bank';

export const getStaticPaths: GetStaticPaths = () => LANGS.map((lang) => ({ params: { lang } }));

export const GET: APIRoute = ({ params }) => Response.json(buildQuiz(params.lang as Lang));
