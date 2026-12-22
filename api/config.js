import { groupProviders } from '../lib/providers.js';
import { ageRatings } from '../lib/ratings.js';
import { DAY, endpoint, regionOf, tmdb } from '../lib/tmdb.js';

export const GET = endpoint(async (q) => {
  const region = regionOf(q);
  const [providers, genres, regions, ratings] = await Promise.all([
    tmdb('/watch/providers/movie', { watch_region: region }),
    tmdb('/genre/movie/list'),
    tmdb('/watch/providers/regions'),
    tmdb('/certification/movie/list'),
  ]);
  return {
    providers: groupProviders(providers.results, region),
    genres: genres.genres,
    certs: ageRatings(ratings.certifications[region]),
    regions: regions.results
      .map((r) => ({ code: r.iso_3166_1, name: r.english_name }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  };
}, DAY);
