// Unrated, banned, or adult-only: choosing these would find next to nothing.
const SKIP = new Set(['NR', 'RC', 'R18', 'X', 'X 18+', 'Restricted Screening']);

/** A country's age ratings, mildest first. Some countries have none on TMDB. */
export function ageRatings(list = []) {
  return [...list]
    .sort((a, b) => a.order - b.order)
    .map((c) => c.certification)
    .filter((c) => c && !SKIP.has(c));
}
