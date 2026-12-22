// The one Netlify function. It hands each /api/... request to its handler in api/.
import { GET as apps } from '../../api/config.js';
import { GET as discover } from '../../api/discover.js';
import { GET as movie } from '../../api/movie.js';
import { GET as region } from '../../api/region.js';
import { GET as saved } from '../../api/saved.js';
import { GET as search } from '../../api/search.js';

const routes = new Map(Object.entries({ config: apps, discover, movie, region, saved, search }));

export default async (request, context) => {
  const name = new URL(request.url).pathname.replace(/^\/api\//, '').replace(/\/$/, '');
  const handler = routes.get(name);
  if (!handler) return Response.json({ error: 'Not found.' }, { status: 404 });
  return handler(request, context);
};

export const config = { path: '/api/*', method: 'GET' };
