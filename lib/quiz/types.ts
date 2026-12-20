export const categories = [
  'ep',
  'people',
  'angel',
  'unit',
  'org',
  'world',
  'film',
  'rebuild',
  'quote',
  'music',
  'staff',
  'manga',
] as const;
export type Category = (typeof categories)[number];
export const modes = [
  'practice',
  'daily',
  'exam',
  'battle',
  'survival',
  'timed',
  'secret',
  'review',
  'full',
] as const;
export type Mode = (typeof modes)[number];
export const stages = ['tv6', 'tv13', 'tv', 'film', 'jo', 'ha', 'q', 'thrice', 'all'] as const;
export type Kind =
  | 'single'
  | 'boolean'
  | 'multi'
  | 'order'
  | 'pair'
  | 'clue'
  | 'image'
  | 'audio'
  | 'line';

export interface Question {
  id: string;
  cat: Category;
  level: number;
  stage: number;
  kind: Kind;
  prompt: string;
  options: string[];
  correct: number[];
  why: string;
  source: string;
  path: string;
  image?: string;
  fallback?: string;
  clues?: string[];
  pairs?: string[];
  melody?: number[];
  angel?: number;
}

export interface QuizData {
  questions: Question[];
  labels: Record<string, string>;
}
