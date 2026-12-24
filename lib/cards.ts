import codex from '../content/cards/codex.json';
import glossary from '../content/cards/glossary.json';
import games from '../content/cards/games.json';
import impact from '../content/cards/impact.json';
import people from '../content/cards/people.json';
import scenes from '../content/cards/scenes.json';
import { slugFor } from './slugs';
import { impactCardHtml } from './impact';

const pages = { codex, glossary, games, impact, people, scenes };
export type CardView = keyof typeof pages;

export interface ArchiveCard {
  id: string;
  key?: string;
  searchIdx?: number;
  group?: string;
  person?: string;
  variant?: string;
  image: string | null;
  altKey?: string;
  title: string;
  badge?: string;
  spoiler?: boolean;
  quote?: string | null;
  body: string;
  details?: string;
}

export function cardsFor(view: CardView): ArchiveCard[] {
  return pages[view].groups.flatMap((group): ArchiveCard[] => group.cards);
}

const prefixes = {
  codex: 'cx.', glossary: 'cx.', people: 'pp.', games: 'games.', impact: 'im.', scenes: '',
};
const titleFields = {
  codex: 'name', glossary: 'name', people: 'name', games: 'title', impact: 't', scenes: 'src',
};

export function cardKey(view: CardView, card: ArchiveCard): string {
  return card.key ?? prefixes[view] + card.id;
}

export function titleKey(view: CardView, card: ArchiveCard): string {
  return cardKey(view, card) + '.' + titleFields[view];
}

/* Summary field per view, mirroring the registry descs in
   lib/details/registry.ts: the share card intro reads this
   string (localised into data-share-excerpt at build time),
   never a body paragraph. Impact synth cards have no .s;
   their single .p paragraph is the summary. */
const summaryFields = {
  codex: 'desc', glossary: 'desc', games: 'body',
  people: 'role', impact: 's', scenes: 'ctx',
};

function openingTag(view: CardView, card: ArchiveCard): string {
  const { id, group, person, variant, searchIdx } = card;
  const field =
    view === 'impact' && id.startsWith('syn') ? 'p' : summaryFields[view];
  const share = ` data-i18n-share="${cardKey(view, card)}.${field}"`;
  const attrs =
    share + (searchIdx == null ? '>' : ` data-search-idx="${searchIdx}">`);
  switch (view) {
    case 'codex':
    case 'glossary':
      return `<article class="cx" id="cx-${id}" data-kind="${group}"` + attrs;
    case 'games':
      return `<article class="gamecard" data-game-id="${id}" data-game-tags="${group}"` + attrs;
    case 'people':
      return `<div class="subpanel" id="p-${id}"` + attrs;
    case 'scenes':
      return `<article class="scene" data-person="${person}" data-arc="${group}"` + attrs;
    case 'impact':
      return `<div class="${variant}"` + attrs;
  }
}

function heading(view: CardView, card: ArchiveCard, detail: boolean): string {
  const section = view === 'glossary' ? 'codex' : view;
  const title = `<span data-i18n="${titleKey(view, card)}">${card.title}</span>` + (card.badge ?? '');
  const content = detail ? title :
    `<a class="cardtitlelink" href="/${section}/${slugFor(section, card.id)}/">${title}</a>`;
  return view === 'scenes' ? `<p class="src">${content}</p>` : `<h3>${content}</h3>`;
}

// Cards with a detail-only body close their preview at the synopsis.
function previewEnd(view: CardView, card: ArchiveCard): string {
  if (!card.details) return '';
  if (view === 'people') return '</div></article></div>';
  if (view === 'codex' && card.image) return '</div></article>';
  return '</div></div></article>';
}

export function cardHtml(view: CardView, card: ArchiveCard, detail: boolean): string {
  const fields: Record<string, string | null | undefined> = {
    key: cardKey(view, card),
    heading: heading(view, card, detail),
    image: card.image,
    altKey: card.altKey,
    spoiler: card.spoiler ? ' spoil' : '',
    quote: card.quote,
  };
  const body = card.body + (detail ? card.details ?? '' : previewEnd(view, card));
  const html = openingTag(view, card) + body.replace(/\{\{(\w+)\}\}/g, (_, name) => {
    const value = fields[name];
    if (value == null) throw new Error(`${view}/${card.id} missing ${name}`);
    return value;
  });
  return view === 'impact' ? impactCardHtml(html, card.id, detail) : html;
}

export function cardPageHtml(view: CardView): string {
  const page = pages[view];
  return page.groups.map(({ intro, cards }) =>
    intro + cards.map((card) => cardHtml(view, card, false)).join('\n'),
  ).join('') + page.outro;
}
