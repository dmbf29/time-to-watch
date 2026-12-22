import { withShareTags } from '../../lib/share.js';

export default async (request, context) => {
  const { origin, searchParams } = new URL(request.url);
  const id = searchParams.get('movie');
  const [page, movie] = await Promise.all([
    context.next(),
    /^\d{1,9}$/.test(id || '') ? lookUp(`${origin}/api/movie?id=${id}`) : null,
  ]);
  if (page.status !== 200 || !page.headers.get('content-type')?.includes('text/html')) return page;
  const headers = new Headers(page.headers);
  for (const h of ['content-length', 'content-encoding', 'etag']) headers.delete(h);
  return new Response(withShareTags(await page.text(), origin, movie), { status: 200, headers });
};

// A slow or missing movie falls back to the general preview.
async function lookUp(url) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(3000) });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

// If this ever breaks, visitors still get the normal page.
export const config = { path: '/', method: 'GET', onError: 'bypass' };
