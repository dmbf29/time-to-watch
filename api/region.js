import { endpoint } from '../lib/tmdb.js';

// Netlify works this out from the visitor's connection. Nothing is stored.
export const GET = endpoint(async (q, context) => ({
  region: context?.geo?.country?.code || null,
}), 0);
