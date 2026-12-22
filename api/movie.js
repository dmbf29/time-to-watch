import { HttpError, card, endpoint, movieDetails, regionOf } from '../lib/tmdb.js';

export const GET = endpoint(async (q) => {
  const id = Number(q.get('id'));
  if (!Number.isSafeInteger(id) || id < 1) throw new HttpError(400, 'Invalid movie.');
  const region = regionOf(q);
  const m = await movieDetails(id);
  if (m.hidden) throw new HttpError(404, 'Movie not found.');
  const { originalTitle, backdrop, overview, tagline, directors, cast, trailer, certs } = m;
  return { ...card(m, region), originalTitle, backdrop, overview, tagline, directors, cast, trailer, cert: certs[region] || '' };
});
