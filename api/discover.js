import { matches, parseFilters, tmdbParams } from '../lib/discover.js';
import { card, endpoint, manyDetails, tmdb } from '../lib/tmdb.js';

const WANTED = 18;
const MAX_PAGES = 4; // per request, to stay well inside TMDB's rate limit

export const GET = endpoint(async (q) => {
  const f = parseFilters(q);
  const params = tmdbParams(f);
  const movies = [];
  let page = f.page;
  let last = page;
  for (let i = 0; i < MAX_PAGES && page <= last && movies.length < WANTED; i++, page++) {
    const found = await tmdb('/discover/movie', { ...params, page });
    last = Math.min(found.total_pages, 500);
    const details = await manyDetails(found.results.map((m) => m.id));
    movies.push(...details.filter((m) => matches(m, f)));
  }
  return { movies: movies.map((m) => card(m, f.region)), next: page <= last ? page : null };
});
