import { endpoint } from '../lib/tmdb.js';

// Vercel adds this header at the edge. Nothing is stored.
export const GET = endpoint(async (q, request) => ({
  region: request.headers.get('x-vercel-ip-country') || null,
}), 0);
