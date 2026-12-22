const NAME = 'Time to Watch';
const ABOUT = 'Search every streaming app at once, and filter by length, genre, rating and more.';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const shorten = (s, max) => (s.length <= max ? s : `${s.slice(0, max).replace(/\s+\S*$/, '')}…`);

function length(min) {
  const h = Math.floor(min / 60);
  return [h && `${h}h`, min % 60 && `${min % 60}m`].filter(Boolean).join(' ');
}

/** Swap the share block in index.html. Link previews need full addresses and don't run JavaScript. */
export function withShareTags(html, origin, movie) {
  const title = movie ? `${movie.title}${movie.year ? ` (${movie.year})` : ''}` : NAME;
  const facts = movie && [length(movie.runtime), movie.genres.slice(0, 2).join(', ')].filter(Boolean).join(' · ');
  const about = movie ? shorten([facts, movie.overview].filter(Boolean).join('. ') || ABOUT, 200) : ABOUT;
  const backdrop = movie?.backdrop;
  const image = backdrop ? `https://image.tmdb.org/t/p/w1280${backdrop}` : `${origin}/share.png`;
  const tags = [
    ['og:type', 'website'],
    ['og:site_name', NAME],
    ['og:title', title],
    ['og:description', about],
    ['og:url', movie ? `${origin}/?movie=${movie.id}` : `${origin}/`],
    ['og:image', image],
    ['og:image:width', backdrop ? 1280 : 1200],
    ['og:image:height', backdrop ? 720 : 630],
    ['og:image:alt', movie ? title : `${NAME}: find a movie on the apps you already have`],
  ].map(([key, value]) => `<meta property="${key}" content="${esc(value)}">`);
  const block = [
    `<title>${esc(movie ? `${title} | ${NAME}` : NAME)}</title>`,
    `<meta name="description" content="${esc(about)}">`,
    ...tags,
    '<meta name="twitter:card" content="summary_large_image">',
  ].join('\n');
  return html.replace(/<!-- share:[\s\S]*?<!-- \/share -->/, () => block);
}
