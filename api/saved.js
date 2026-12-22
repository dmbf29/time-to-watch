import { card, endpoint, idList, manyDetails, regionOf } from '../lib/tmdb.js';

export const GET = endpoint(async (q) => {
  const region = regionOf(q);
  const details = await manyDetails(idList(q.get('ids'), 20));
  return { movies: details.map((m) => card(m, region)), next: null };
});
