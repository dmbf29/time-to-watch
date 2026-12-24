import { HttpError, idList, regionOf } from './tmdb.js';

export const HOW = {
  stream: ['flatrate', 'free', 'ads'],
  free: ['free', 'ads'],
  all: ['flatrate', 'free', 'ads', 'rent', 'buy'],
};
const SORTS = {
  popular: 'popularity.desc',
  rating: 'vote_average.desc',
  newest: 'primary_release_date.desc',
};
const CHRISTMAS = 207317; // TMDB has no Christmas genre, but tags these films with a keyword
const SHORTEST_FEATURE = 40; // the Academy's cut-off between a short and a feature

function number(q, key, min, max) {
  const raw = q.get(key);
  if (raw === null || raw === '') return 0;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < min || n > max) throw new HttpError(400, `Invalid ${key}.`);
  return n;
}

/** Age ratings are whatever each country calls them: PG-13, 12A, "MA 15+", "U/A 13+". */
function certList(value) {
  if (!value) return [];
  const certs = value.split(',').map((c) => c.trim());
  if (certs.length > 20 || certs.some((c) => !/^[\p{L}\p{N}+][\p{L}\p{N} +/.()-]{0,29}$/u.test(c))) {
    throw new HttpError(400, 'Unknown age rating.');
  }
  return [...new Set(certs)];
}

export function parseFilters(q) {
  const how = q.get('how') || 'stream';
  const sort = q.get('sort') || 'popular';
  const lang = q.get('lang') || '';
  if (!Object.hasOwn(HOW, how) || !Object.hasOwn(SORTS, sort)) throw new HttpError(400, 'Unknown filter.');
  if (lang && !/^[a-z]{2}$/.test(lang)) throw new HttpError(400, 'Unknown language.');
  return {
    region: regionOf(q),
    providers: idList(q.get('providers')),
    genres: idList(q.get('genres')),
    certs: certList(q.get('certs')),
    christmas: number(q, 'christmas', 0, 1) === 1,
    min: number(q, 'min', 0, 600),
    max: number(q, 'max', 0, 600),
    from: number(q, 'from', 1870, 2100),
    to: number(q, 'to', 1870, 2100),
    rating: number(q, 'rating', 0, 10),
    page: number(q, 'page', 1, 500) || 1,
    how,
    sort,
    lang,
  };
}

export function tmdbParams(f, today = new Date().toISOString().slice(0, 10)) {
  const p = {
    include_adult: 'false',
    watch_region: f.region,
    with_watch_monetization_types: HOW[f.how].join('|'),
    sort_by: SORTS[f.sort],
    'with_runtime.gte': f.min || SHORTEST_FEATURE,
    'primary_release_date.lte': f.to ? [`${f.to}-12-31`, today].sort()[0] : today,
  };
  if (f.providers.length) p.with_watch_providers = f.providers.join('|');
  if (f.genres.length) p.with_genres = f.genres.join('|');
  if (f.christmas) p.with_keywords = CHRISTMAS; // narrows the genres: Christmas + Comedy = Christmas comedies
  if (f.certs.length) {
    p.certification_country = f.region;
    p.certification = f.certs.join('|');
  }
  if (f.max) p['with_runtime.lte'] = f.max;
  if (f.from) p['primary_release_date.gte'] = `${f.from}-01-01`;
  if (f.lang) p.with_original_language = f.lang;
  if (f.rating) p['vote_average.gte'] = f.rating;
  // Without a floor, "highest rated" is all films with three 10/10 votes.
  const votes = f.sort === 'rating' ? 300 : f.rating ? 50 : f.sort === 'newest' ? 5 : 0;
  if (votes) p['vote_count.gte'] = votes;
  return p;
}

/**
 * TMDB's own matching is loose: runtime matches any cut of a film, and "on YouTube" + "free"
 * also returns films that are free elsewhere and only rentable on YouTube. Age ratings match any
 * cut too, so an R film with a PG-13 edit comes back as PG-13. Check the real data.
 */
export function matches(movie, f) {
  if (movie.runtime < (f.min || SHORTEST_FEATURE)) return false; // also drops unknown lengths (0)
  if (f.max && movie.runtime > f.max) return false;
  if (f.certs.length && !f.certs.includes(movie.certs[f.region])) return false;
  const offers = movie.offers[f.region] || {};
  const available = HOW[f.how].flatMap((type) => offers[type] || []);
  return f.providers.length
    ? available.some((p) => f.providers.includes(p.provider_id))
    : available.length > 0;
}
