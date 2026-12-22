import { brandName } from './providers.js';

const BASE = 'https://api.themoviedb.org/3';
export const DAY = 86400;

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export async function tmdb(path, params = {}) {
  const token = process.env.MOVIE_TOKEN;
  if (!token) throw new HttpError(500, 'MOVIE_TOKEN is not set on the server.');
  const url = `${BASE}${path}?${new URLSearchParams(params)}`;
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) return res.json();
    if (res.status === 429 && attempt < 3) {
      const wait = Math.min(Number(res.headers.get('retry-after')) || attempt + 1, 3);
      await new Promise((r) => setTimeout(r, wait * 1000));
      continue;
    }
    if (res.status === 404) throw new HttpError(404, 'Movie not found.');
    throw new HttpError(502, `The movie database answered with ${res.status}.`);
  }
}

/** Wraps a handler: JSON out, CDN caching, readable errors. */
export function endpoint(fn, maxAge = DAY / 2) {
  return async (request, context) => {
    try {
      const url = new URL(request.url, 'http://localhost');
      const data = await fn(url.searchParams, context);
      return Response.json(data, {
        headers: {
          'X-Content-Type-Options': 'nosniff', // public/_headers does not cover functions
          'Cache-Control': maxAge ? 'public, max-age=300' : 'private, no-store',
          // "durable" shares one cached copy between all of Netlify's locations.
          ...(maxAge && {
            'Netlify-CDN-Cache-Control': `public, durable, s-maxage=${maxAge}, stale-while-revalidate=${DAY}`,
          }),
        },
      });
    } catch (err) {
      if (!(err instanceof HttpError)) console.error(err);
      return Response.json(
        { error: err instanceof HttpError ? err.message : 'Could not reach the movie database.' },
        { status: err.status || 502, headers: { 'Cache-Control': 'no-store' } },
      );
    }
  };
}

export function regionOf(q) {
  const region = (q.get('region') || 'US').toUpperCase();
  if (!/^[A-Z]{2}$/.test(region)) throw new HttpError(400, 'Unknown country.');
  return region;
}

export function idList(value, max = 60) {
  if (!value) return [];
  const ids = value.split(',').map(Number);
  if (ids.length > max || ids.some((n) => !Number.isSafeInteger(n) || n < 1)) {
    throw new HttpError(400, 'Invalid list of ids.');
  }
  return [...new Set(ids)];
}

// ---- movies -------------------------------------------------------------

// Reused while a server instance stays warm, so changing one filter is quick.
const cache = new Map();
const CACHE_MS = 6 * 3600 * 1000;

export async function movieDetails(id) {
  const hit = cache.get(id);
  if (hit && hit.until > Date.now()) return hit.movie;
  const raw = await tmdb(`/movie/${id}`, {
    append_to_response: 'watch/providers,videos,credits,release_dates',
  });
  const movie = { ...slim(raw), offers: raw['watch/providers']?.results || {} };
  if (cache.size >= 1500) cache.delete(cache.keys().next().value);
  cache.set(id, { movie, until: Date.now() + CACHE_MS });
  return movie;
}

// Some films carry several ratings in one country. The cinema release is the one people know.
const RELEASE_ORDER = [3, 2, 1, 4, 5, 6]; // theatrical, limited, premiere, digital, disc, TV

export function mainCert(releases) {
  const rank = (d) => RELEASE_ORDER.indexOf(d.type) + (d.certification === 'NR' ? 10 : 0);
  return releases.filter((d) => d.certification).sort((a, b) => rank(a) - rank(b))[0]?.certification || '';
}

function slim(m) {
  const trailers = (m.videos?.results || []).filter((v) => v.site === 'YouTube' && v.type === 'Trailer');
  const trailer = trailers.find((v) => v.official) || trailers[0];
  const certs = {};
  for (const r of m.release_dates?.results || []) {
    const c = mainCert(r.release_dates);
    if (c) certs[r.iso_3166_1] = c;
  }
  return {
    id: m.id,
    title: m.title,
    originalTitle: m.original_title !== m.title ? m.original_title : '',
    year: (m.release_date || '').slice(0, 4),
    runtime: m.runtime || 0,
    rating: m.vote_count >= 10 ? Math.round(m.vote_average * 10) / 10 : 0,
    votes: m.vote_count,
    poster: m.poster_path,
    backdrop: m.backdrop_path,
    overview: m.overview,
    tagline: m.tagline,
    genres: (m.genres || []).map((g) => g.name),
    directors: (m.credits?.crew || []).filter((c) => c.job === 'Director').map((c) => c.name),
    cast: (m.credits?.cast || []).slice(0, 6).map((c) => c.name),
    trailer: trailer?.key || '',
    certs,
    hidden: Boolean(m.adult || m.softcore),
  };
}

/** One entry per app in each group, plan variants merged, nothing repeated across groups. */
export function whereToWatch(offers, region) {
  const o = offers[region] || {};
  const pick = (...types) => {
    const seen = new Map();
    for (const p of types.flatMap((t) => o[t] || [])) {
      const name = brandName(p.provider_name);
      if (seen.has(name)) seen.get(name).ids.push(p.provider_id);
      else seen.set(name, { ids: [p.provider_id], name, logo: p.logo_path });
    }
    return [...seen.values()];
  };
  return { stream: pick('flatrate'), free: pick('free', 'ads'), rent: pick('rent', 'buy'), link: o.link || '' };
}

export function card(m, region) {
  const { id, title, year, runtime, rating, poster, genres } = m;
  return { id, title, year, runtime, rating, poster, genres, watch: whereToWatch(m.offers, region) };
}

/** Fetch details for many ids; one bad movie never sinks the page, but a full outage does. */
export async function manyDetails(ids) {
  const settled = await Promise.allSettled(ids.map(movieDetails));
  if (ids.length && settled.every((s) => s.status === 'rejected')) {
    const reason = settled[0].reason;
    if (reason?.status !== 404) throw reason;
  }
  return settled.filter((s) => s.status === 'fulfilled' && !s.value.hidden).map((s) => s.value);
}
