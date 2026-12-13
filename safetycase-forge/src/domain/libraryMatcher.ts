// Hazard library matching (Requirement 5.4). Pure.

import type { Category, LibraryEntry } from './types';

const tokenize = (text: string): Set<string> =>
  new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length > 2),
  );

export interface MatchQuery {
  categories?: Category[];
  text?: string;
  limit?: number;
}

export interface Match {
  entry: LibraryEntry;
  categoryMatch: boolean;
  keywordHits: number;
}

/** Ranks entries by category match first, then keyword overlap with the text. Ties break on id for stable output. */
export function matchLibrary(entries: readonly LibraryEntry[], query: MatchQuery): Match[] {
  const cats = new Set(query.categories ?? []);
  const words = tokenize(query.text ?? '');
  const hasText = words.size > 0;

  const scored = entries.map((entry) => {
    const categoryMatch = cats.has(entry.category);
    const keywordHits = hasText
      ? entry.keywords.filter((k) => {
          const kw = k.toLowerCase();
          return kw.includes(' ') ? (query.text ?? '').toLowerCase().includes(kw) : words.has(kw);
        }).length
      : 0;
    return { entry, categoryMatch, keywordHits };
  });

  const relevant = scored.filter((m) => m.categoryMatch || m.keywordHits > 0);
  relevant.sort(
    (a, b) =>
      Number(b.categoryMatch) - Number(a.categoryMatch) ||
      b.keywordHits - a.keywordHits ||
      a.entry.id.localeCompare(b.entry.id),
  );
  return relevant.slice(0, query.limit ?? 10);
}
