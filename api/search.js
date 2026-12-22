import { HttpError, card, endpoint, manyDetails, regionOf, tmdb } from '../lib/tmdb.js';

export const GET = endpoint(async (q) => {
  const query = (q.get('q') || '').trim().slice(0, 100);
  const page = Number(q.get('page') || 1);
  if (!query) throw new HttpError(400, 'Type a movie title.');
  if (!Number.isInteger(page) || page < 1 || page > 500) throw new HttpError(400, 'Invalid page.');
  const region = regionOf(q);
  const found = await tmdb('/search/movie', { query, page, include_adult: 'false' });
  const details = await manyDetails(found.results.map((m) => m.id));
  return { movies: details.map((m) => card(m, region)), next: page < found.total_pages ? page + 1 : null };
});
