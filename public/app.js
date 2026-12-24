const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const img = (path, size) => `https://image.tmdb.org/t/p/${size}${esc(path)}`;
const FLOOR = 40; // slider ends mean "no limit"
const CEIL = 240;
const YEAR = new Date().getFullYear();

const LENGTHS = [
  { label: '90 min or less', min: 0, max: 90 },
  { label: '2 hours or less', min: 0, max: 120 },
  { label: 'Over 2 hours', min: 121, max: 0 },
];
const HOW = { stream: 'Streaming', free: 'Free', all: 'Include rentals' };
const RATINGS = { 0: 'Any', 6: '6+', 7: '7+', 8: '8+' };
const ERAS = {
  '': 'Any time',
  [`${YEAR - 1}-${YEAR}`]: 'Last two years',
  '2020-2029': '2020s', '2010-2019': '2010s', '2000-2009': '2000s', '1990-1999': '1990s',
  '1980-1989': '1980s', '1970-1979': '1970s', '1870-1969': 'Before 1970',
};
const LANGS = {
  '': 'Any language', en: 'English', ar: 'Arabic', zh: 'Chinese', da: 'Danish', fr: 'French', de: 'German',
  hi: 'Hindi', it: 'Italian', ja: 'Japanese', ko: 'Korean', no: 'Norwegian', pl: 'Polish', pt: 'Portuguese',
  es: 'Spanish', sv: 'Swedish', ta: 'Tamil', te: 'Telugu', th: 'Thai', tr: 'Turkish',
};
const DEFAULTS = { min: 0, max: 0, genres: [], christmas: 0, certs: [], how: 'stream', rating: 0, era: '', lang: '', sort: 'popular' };

// ---- storage and state --------------------------------------------------

const store = {
  get(key, fallback) {
    try { return JSON.parse(localStorage.getItem(`ttw:${key}`)) ?? fallback; } catch { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem(`ttw:${key}`, JSON.stringify(value)); } catch { /* private mode */ }
  },
};

const ids = (s) => (s || '').split(',').map(Number).filter((n) => Number.isSafeInteger(n) && n > 0);
const oneOf = (value, options, fallback) => (Object.hasOwn(options, value) ? value : fallback);
const minutes = (value) => { const n = Number(value); return n >= FLOOR && n <= CEIL ? n : 0; };

function clean(raw) {
  return {
    min: minutes(raw.min), max: minutes(raw.max),
    genres: ids(String(raw.genres ?? '')),
    christmas: Number(raw.christmas) === 1 ? 1 : 0,
    certs: String(raw.certs ?? '').split(',').filter(Boolean),
    how: oneOf(raw.how, HOW, 'stream'),
    rating: Number(oneOf(raw.rating, RATINGS, 0)),
    era: oneOf(raw.era, ERAS, ''),
    lang: oneOf(raw.lang, LANGS, ''),
    sort: oneOf(raw.sort, { popular: 1, rating: 1, newest: 1 }, 'popular'),
    apps: ids(String(raw.apps ?? '')),
    region: /^[A-Z]{2}$/.test(raw.region) ? raw.region : '',
  };
}

const query = new URLSearchParams(location.search);
const shared = [...query.keys()].some((k) => !['movie', 'q', 'region'].includes(k));
const S = clean(shared ? Object.fromEntries(query) : store.get('filters', {}));
S.region = clean({ region: query.get('region') }).region || clean(store.get('filters', {})).region;
let text = (query.get('q') || '').trim();
let view = text ? 'search' : 'browse';
let saved = ids(String(store.get('saved', [])));
let config = { providers: [], genres: [], certs: [], regions: [] };
let films = [];
let next = null;
let run = 0;
let abort;

const app = (id) => config.providers.find((p) => p.id === id);
const localCerts = (list) => list.filter((c) => config.certs.includes(c));
const appIds = () => S.apps.flatMap((id) => app(id)?.ids || []);

function filterParams() {
  const p = new URLSearchParams({ region: S.region });
  for (const [k, v] of Object.entries(DEFAULTS)) if (String(S[k]) !== String(v)) p.set(k, S[k]);
  if (S.apps.length) p.set('apps', S.apps);
  return p;
}

function syncUrl(movie) {
  const p = view === 'search' ? new URLSearchParams({ region: S.region, q: text }) : filterParams();
  if (movie) p.set('movie', movie);
  return `?${p}`;
}

async function api(path, params, signal) {
  const url = `/api/${path}?${new URLSearchParams(params)}`;
  // Hosting and mobile networks hiccup now and then, so try again before showing an error.
  for (const wait of [400, 1200, 0]) {
    let error;
    try {
      const res = await fetch(url, { signal });
      const data = await res.json().catch(() => null);
      if (res.ok && data) return data;
      error = new Error(data?.error || `Something went wrong (error ${res.status}).`);
      if (res.status >= 400 && res.status < 500 && res.status !== 429) throw Object.assign(error, { final: true });
    } catch (err) {
      if (err.final || signal?.aborted) throw err;
      error ||= new Error('Could not connect.');
    }
    if (!wait) throw error;
    await new Promise((r) => setTimeout(r, wait));
    signal?.throwIfAborted();
  }
}

// ---- formatting ---------------------------------------------------------

function duration(min) {
  if (!min) return '';
  const h = Math.floor(min / 60);
  const m = min % 60;
  return [h && `${h}h`, m && `${m}m`].filter(Boolean).join(' ');
}
const clock = (date) => date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const after = (min) => clock(new Date(Date.now() + min * 60000));
function lengthLabel() {
  if (S.min && S.max) return `${duration(S.min)} to ${duration(S.max)}`;
  if (S.max) return `Up to ${duration(S.max)}`;
  if (S.min === 121) return 'Over 2h';
  if (S.min) return `${duration(S.min)} or more`;
  return 'Any length';
}

// ---- clock --------------------------------------------------------------

$('ticks').innerHTML = Array.from({ length: 12 }, (_, i) =>
  `<line y1="-${i % 3 ? 82 : 76}" y2="-86" stroke-width="${i % 3 ? 3 : 6}" transform="rotate(${i * 30})"/>`).join('');

function drawClock() {
  const now = new Date();
  const start = (now.getHours() % 12) * 30 + now.getMinutes() / 2;
  $('hour').setAttribute('transform', `rotate(${start})`);
  $('minute').setAttribute('transform', `rotate(${now.getMinutes() * 6})`);
  const length = S.max || S.min;
  const point = (deg) => {
    const a = ((deg - 90) * Math.PI) / 180;
    return `${(92 * Math.cos(a)).toFixed(2)} ${(92 * Math.sin(a)).toFixed(2)}`;
  };
  $('wedge').setAttribute('d', length ? `M0 0L${point(start)}A92 92 0 0 1 ${point(start + length / 2)}Z` : '');
  $('clock-text').textContent = S.max
    ? `Press play now and you're done by ${after(S.max)}.`
    : S.min ? `Press play now and you're settled in until at least ${after(S.min)}.`
      : `It's ${clock(now)}. How long have you got?`;
}

// ---- controls -----------------------------------------------------------

const toggle = (label, on, data, cls = 'chip') =>
  `<button type="button" class="${cls}" aria-pressed="${Boolean(on)}" ${data}>${esc(label)}</button>`;

const genreId = (name) => config.genres.find((g) => g.name === name)?.id;
const flip = (list, id) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
const setLength = (l) => (S.min === l.min && S.max === l.max ? { min: 0, max: 0 } : { min: l.min, max: l.max });

function quickFilters() {
  const length = (l) => ({ label: l.label, on: S.min === l.min && S.max === l.max, change: () => setLength(l) });
  const genre = (name) => {
    const id = genreId(name);
    return id && { label: name, on: S.genres.includes(id), change: () => ({ genres: flip(S.genres, id) }) };
  };
  const festive = new Date().getMonth() >= 10; // November and December
  return [
    (festive || S.christmas) && { label: 'Christmas', on: S.christmas, change: () => ({ christmas: S.christmas ? 0 : 1 }) },
    length(LENGTHS[1]),
    length(LENGTHS[0]),
    { label: 'Rated 7+', on: S.rating === 7, change: () => ({ rating: S.rating === 7 ? 0 : 7 }) },
    { label: 'Free', on: S.how === 'free', change: () => ({ how: S.how === 'free' ? 'stream' : 'free' }) },
    genre('Comedy'), genre('Family'), genre('Action'), genre('Horror'), genre('Romance'),
  ].filter(Boolean);
}

function activeFilters() {
  const list = [];
  if (S.min || S.max) list.push([lengthLabel(), { min: 0, max: 0 }]);
  if (S.christmas) list.push(['Christmas', { christmas: 0 }]);
  for (const id of S.genres) {
    const g = config.genres.find((x) => x.id === id);
    if (g) list.push([g.name, { genres: S.genres.filter((x) => x !== id) }]);
  }
  for (const c of S.certs) list.push([`Age rating: ${c}`, { certs: S.certs.filter((x) => x !== c) }]);
  if (S.how !== 'stream') list.push([S.how === 'free' ? 'Free' : 'With rentals', { how: 'stream' }]);
  if (S.rating) list.push([`Rated ${S.rating}+`, { rating: 0 }]);
  if (S.era) list.push([ERAS[S.era], { era: '' }]);
  if (S.lang) list.push([LANGS[S.lang], { lang: '' }]);
  return list;
}

function rowApps() {
  const main = config.providers.filter((p) => !p.minor && (S.how === 'all' || !p.store)).slice(0, 18);
  const extra = S.apps.map(app).filter((p) => p && !main.includes(p));
  return [...extra, ...main];
}

function drawSlider() {
  const lo = S.min || FLOOR;
  const hi = S.max || CEIL;
  $('min').value = lo;
  $('max').value = hi;
  $('min').style.zIndex = lo > (FLOOR + CEIL) / 2 ? 2 : 1; // keep both thumbs reachable when they meet
  $('max').style.zIndex = lo > (FLOOR + CEIL) / 2 ? 1 : 2;
  const pct = (v) => ((v - FLOOR) / (CEIL - FLOOR)) * 100;
  $('fill').style.left = `${pct(lo)}%`;
  $('fill').style.right = `${100 - pct(hi)}%`;
  $('min').setAttribute('aria-valuetext', S.min ? duration(S.min) : 'No minimum');
  $('max').setAttribute('aria-valuetext', S.max ? duration(S.max) : 'No maximum');
  $('length-text').textContent = lengthLabel();
}

/** Re-render a group of buttons without losing keyboard focus. */
function fill(id, html) {
  const box = $(id);
  const at = [...box.children].indexOf(document.activeElement);
  box.innerHTML = html;
  if (at >= 0) (box.children[at] || box.lastElementChild)?.focus({ preventScroll: true });
}

function drawControls() {
  const browse = view === 'browse';
  $('services-band').hidden = $('quick').hidden = $('sort-wrap').hidden = !browse;
  document.querySelector('.layout').classList.toggle('wide', !browse);
  $('heading').textContent = view === 'saved' ? 'Saved movies' : view === 'search' ? `Results for “${text}”` : 'Movies';
  $('saved-count').textContent = saved.length;
  $('saved-toggle').setAttribute('aria-pressed', view === 'saved');
  $('pick').disabled = false;

  fill('services', rowApps().map((p) =>
    `<button type="button" class="app" data-app="${p.id}" aria-pressed="${S.apps.includes(p.id)}"><img src="${img(p.logo, 'w92')}" alt=""><span>${esc(p.name)}</span></button>`).join(''));

  const active = activeFilters();
  fill('quick', `<button type="button" class="chip open" data-open>Filters${active.length ? ` (${active.length})` : ''}</button>`
    + quickFilters().map((f, i) => toggle(f.label, f.on, `data-quick="${i}"`)).join(''));
  fill('active', browse ? active.map(([label], i) =>
    `<button type="button" data-remove="${i}" aria-label="Remove filter: ${esc(label)}">${esc(label)} ✕</button>`).join('') : '');
  fill('lengths', LENGTHS.map((l, i) => toggle(l.label, S.min === l.min && S.max === l.max, `data-length="${i}"`)).join(''));
  const genres = config.genres.map((g) => ({ name: g.name === 'Science Fiction' ? 'Sci-fi' : g.name, on: S.genres.includes(g.id), data: `data-genre="${g.id}"` }));
  genres.push({ name: 'Christmas', on: S.christmas, data: 'data-christmas' });
  genres.sort((a, b) => a.name.localeCompare(b.name));
  fill('genres', genres.map((g) => toggle(g.name, g.on, g.data)).join(''));
  $('certs-box').hidden = !config.certs.length;
  fill('certs', config.certs.map((c) => toggle(c, S.certs.includes(c), `data-cert="${esc(c)}"`)).join(''));
  fill('how', Object.entries(HOW).map(([k, label]) => toggle(label, S.how === k, `data-how="${k}"`, '')).join(''));
  fill('rating', Object.entries(RATINGS).map(([k, label]) => toggle(label, S.rating === Number(k), `data-rating="${k}"`, '')).join(''));
  $('era').value = S.era;
  $('lang').value = S.lang;
  $('sort').value = S.sort;
  drawSlider();
  drawClock();
}

const options = (map) => Object.entries(map)
  .map(([v, label]) => `<option value="${v}">${esc(label)}</option>`).join('');
$('era').innerHTML = options(ERAS);
$('lang').innerHTML = options(LANGS);

let timer;
function update(change, delay = 0) {
  Object.assign(S, change);
  store.set('filters', S);
  history.replaceState(history.state, '', syncUrl());
  drawControls();
  clearTimeout(timer);
  timer = setTimeout(load, delay);
}

function toggleApp(id) {
  const change = { apps: flip(S.apps, id) };
  // Shops such as Google Play only rent and sell, so they need rentals switched on.
  if (change.apps.includes(id) && app(id)?.store) change.how = 'all';
  update(change, 250);
}

// ---- movies -------------------------------------------------------------

const heart = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5C5 15.5 2.5 12 2.5 8.4 2.5 5.5 4.7 3.5 7.3 3.5c2 0 3.7 1.1 4.7 3 1-1.9 2.7-3 4.7-3 2.6 0 4.8 2 4.8 4.9 0 3.6-2.5 7.1-9.5 12.1z"/></svg>';

function mine(list) {
  const own = appIds();
  const isMine = (p) => p.ids.some((id) => own.includes(id));
  return list.map((p) => ({ ...p, mine: isMine(p) })).sort((a, b) => b.mine - a.mine);
}

function filmCard(m) {
  const streaming = mine([...m.watch.stream, ...m.watch.free.filter((f) => !m.watch.stream.some((s) => s.name === f.name))]);
  const rent = mine(m.watch.rent);
  // With rentals on, a chosen shop should show even when the film also streams elsewhere.
  const chosenShops = S.how === 'all' ? rent.filter((p) => p.mine && !streaming.some((s) => s.name === p.name)) : [];
  const list = streaming.length || chosenShops.length ? [...chosenShops, ...streaming] : rent;
  const logos = list.slice(0, 3).map((p) => `<img src="${img(p.logo, 'w92')}" alt="${esc(p.name)}" title="${esc(p.name)}" loading="lazy">`).join('');
  const note = !list.length ? 'Not on any app here' : list === rent ? 'Rent or buy' : list.length > 3 ? `+${list.length - 3}` : '';
  const isSaved = saved.includes(m.id);
  return `<li class="film"><button type="button" class="open" data-movie="${m.id}">
    <span class="poster">${m.poster ? `<img src="${img(m.poster, 'w342')}" alt="" loading="lazy">` : `<span class="none">${esc(m.title)}</span>`}
    ${m.runtime ? `<span class="time">${duration(m.runtime)}</span>` : ''}</span>
    <h3>${esc(m.title)}</h3><span class="meta">${[m.year, m.rating && `★ ${m.rating.toFixed(1)}`].filter(Boolean).join(' · ')}</span>
    <span class="logos">${logos}${note}</span></button>
    <button type="button" class="save" data-save="${m.id}" aria-pressed="${isSaved}" aria-label="Save ${esc(m.title)}">${heart}</button></li>`;
}

const bones = '<li class="film bone" aria-hidden="true"><span class="poster"></span><h3></h3></li>'.repeat(12);

function emptyMessage() {
  if (view === 'saved') return 'Nothing saved yet. Tap the heart on a movie to keep it here, on this device.';
  if (view === 'search') return 'No movie with that title. Check the spelling or try fewer words.';
  if (next) return 'No matches so far, but there are more to check.';
  return 'No movies match all of that. Remove a filter or add another app.';
}

async function load(more = false) {
  const me = ++run;
  abort?.abort();
  abort = new AbortController();
  if (!more) {
    films = [];
    next = null;
    $('grid').innerHTML = bones;
  }
  $('more').hidden = !more;
  $('more').disabled = true;
  $('more').textContent = 'Looking…';
  $('status').textContent = more ? $('status').textContent : 'Looking for movies…';

  try {
    let page = more ? next : 1;
    let data;
    if (view === 'saved') {
      const batch = saved.slice((page - 1) * 20, page * 20);
      data = batch.length ? await api('saved', { region: S.region, ids: batch }, abort.signal) : { movies: [] };
      data.next = saved.length > page * 20 ? page + 1 : null;
    } else if (view === 'search') {
      data = await api('search', { region: S.region, q: text, page }, abort.signal);
    } else {
      const [from, to] = S.era.split('-');
      const p = { region: S.region, how: S.how, sort: S.sort, page };
      const extra = { min: S.min, max: S.max, genres: S.genres, christmas: S.christmas, certs: S.certs, rating: S.rating, lang: S.lang, from, to, providers: appIds() };
      for (const [k, v] of Object.entries(extra)) if (v && String(v)) p[k] = v;
      data = await api('discover', p, abort.signal);
    }
    if (me !== run) return;
    const known = new Set(films.map((m) => m.id));
    const fresh = data.movies.filter((m) => !known.has(m.id));
    films.push(...fresh);
    next = data.next;
    if (more) $('grid').insertAdjacentHTML('beforeend', fresh.map(filmCard).join(''));
    else $('grid').innerHTML = films.map(filmCard).join('');
    $('status').textContent = !films.length ? emptyMessage()
      : view === 'search' ? `Showing ${films.length} from every app. Your filters are off while you search.`
        : view === 'saved' ? 'Kept on this device only.'
          : `Showing ${films.length}${next ? ' so far' : ''}${S.apps.length ? ' on your apps' : ' across all apps'}.`;
    $('more').hidden = !next;
    $('more').textContent = films.length ? 'Show more movies' : 'Keep looking';
  } catch (err) {
    if (me !== run) return;
    if (!more) $('grid').innerHTML = '';
    $('status').textContent = `${err.message} Check your connection and try again.`;
    $('more').hidden = false;
    $('more').textContent = 'Try again';
  } finally {
    if (me === run) $('more').disabled = false;
  }
}

function toggleSave(id) {
  saved = saved.includes(id) ? saved.filter((x) => x !== id) : [id, ...saved];
  store.set('saved', saved);
  $('saved-count').textContent = saved.length;
  for (const b of document.querySelectorAll(`[data-save="${id}"]`)) {
    b.setAttribute('aria-pressed', saved.includes(id));
    if (b.classList.contains('ghost')) b.textContent = saved.includes(id) ? 'Saved' : 'Save';
  }
}

// ---- movie dialog -------------------------------------------------------

let showing = 0;

async function showMovie(id, push = true) {
  const box = $('movie');
  showing = id;
  if (push) history.pushState({ movie: id }, '', syncUrl(id));
  const close = '<button type="button" class="round" data-close aria-label="Close">✕</button>';
  box.innerHTML = `<div class="back">${close}</div><div class="body"><p>Loading…</p></div>`;
  if (!box.open) box.showModal();
  document.body.classList.add('locked');
  let m;
  try {
    m = await api('movie', { id, region: S.region });
  } catch (err) {
    if (showing === id) box.querySelector('.body').innerHTML = `<p>${esc(err.message)}</p><div class="actions"><button type="button" class="solid" data-retry>Try again</button></div>`;
    return;
  }
  if (showing !== id) return;
  const offer = (label, list) => (list.length
    ? `<div class="offer"><span>${label}</span><div>${mine(list).map((p) =>
      `<span class="${p.mine ? 'mine' : ''}"><img src="${img(p.logo, 'w92')}" alt="">${esc(p.name)}</span>`).join('')}</div></div>` : '');
  const offers = offer('Stream', m.watch.stream) + offer('Free', m.watch.free) + offer('Rent or buy', m.watch.rent);
  const country = config.regions.find((r) => r.code === S.region)?.name || S.region;
  const link = /^https:\/\/www\.themoviedb\.org\//.test(m.watch.link) ? m.watch.link : '';
  box.innerHTML = `<div class="back">${m.backdrop ? `<img src="${img(m.backdrop, 'w1280')}" alt="">` : ''}${close}</div>
    <div class="body">
      <h2>${esc(m.title)}</h2>
      <p class="sub">${[m.originalTitle, m.year, m.cert, m.rating && `★ ${m.rating.toFixed(1)}`, m.genres.join(', ')].filter(Boolean).map(esc).join(' · ')}</p>
      ${m.runtime ? `<div class="ends"><b>${duration(m.runtime)}</b><span>Start now and you're done by ${after(m.runtime)}.</span></div>` : ''}
      <p>${esc(m.overview) || 'No description available.'}</p>
      ${m.directors.length ? `<p class="people">Directed by ${esc(m.directors.join(', '))}</p>` : ''}
      ${m.cast.length ? `<p class="people">With ${esc(m.cast.join(', '))}</p>` : ''}
      <h3>Where to watch (${esc(country)})</h3>
      ${offers || '<p>Not on any app here right now.</p>'}
      <div class="actions">
        ${link ? `<a class="solid" href="${esc(link)}" target="_blank" rel="noopener">See watch links</a>` : ''}
        ${m.trailer ? `<a class="ghost" href="https://www.youtube.com/watch?v=${encodeURIComponent(m.trailer)}" target="_blank" rel="noopener">Trailer</a>` : ''}
        <button type="button" class="ghost" data-save="${m.id}" aria-pressed="${saved.includes(m.id)}">${saved.includes(m.id) ? 'Saved' : 'Save'}</button>
        <button type="button" class="ghost" data-share>Share</button>
      </div>
    </div>`;
  box.scrollTop = 0;
}

function hideMovie() {
  showing = 0;
  if ($('movie').open) $('movie').close();
  document.body.classList.remove('locked');
}
function leaveMovie() {
  if (history.state?.movie) history.back(); // popstate closes it
  else {
    hideMovie();
    history.replaceState(null, '', syncUrl());
  }
}
$('movie').addEventListener('cancel', (e) => { e.preventDefault(); leaveMovie(); });
addEventListener('popstate', () => {
  const id = Number(new URLSearchParams(location.search).get('movie'));
  if (id) showMovie(id, false);
  else {
    hideMovie();
    history.replaceState(null, '', syncUrl()); // filters may have changed since this entry
  }
});
$('movie').addEventListener('click', async (e) => {
  if (e.target === $('movie') || e.target.closest('[data-close]')) return leaveMovie();
  const save = e.target.closest('[data-save]');
  if (save) return toggleSave(Number(save.dataset.save));
  if (e.target.closest('[data-retry]')) return showMovie(showing, false);
  const share = e.target.closest('[data-share]');
  if (!share) return;
  const url = `${location.origin}/?movie=${showing}`;
  try {
    if (navigator.share) await navigator.share({ title: $('movie').querySelector('h2').textContent, url });
    else {
      await navigator.clipboard.writeText(url);
      share.textContent = 'Link copied';
    }
  } catch (err) {
    if (err.name !== 'AbortError') share.textContent = 'Could not share';
  }
});

// ---- all apps dialog ----------------------------------------------------

function drawServiceList() {
  const q = $('service-q').value.trim().toLowerCase();
  const list = config.providers.filter((p) => p.name.toLowerCase().includes(q));
  $('service-list').innerHTML = list.map((p) =>
    `<button type="button" data-app="${p.id}" aria-pressed="${S.apps.includes(p.id)}"><img src="${img(p.logo, 'w92')}" alt="" loading="lazy">${esc(p.name)}</button>`).join('')
    || '<p>No app with that name in this country.</p>';
}
$('service-q').addEventListener('input', drawServiceList);
$('all-services').addEventListener('click', (e) => {
  if (e.target === $('all-services') || e.target.closest('[data-close]')) return $('all-services').close();
  const b = e.target.closest('[data-app]');
  if (!b) return;
  toggleApp(Number(b.dataset.app));
  b.setAttribute('aria-pressed', S.apps.includes(Number(b.dataset.app)));
});

// ---- filter sheet -------------------------------------------------------

const small = matchMedia('(max-width: 999px)');
function placeFilters() {
  // The sheet must sit outside #page so the page behind it can be made inert.
  if (small.matches) document.body.append($('filters'));
  else document.querySelector('.layout').prepend($('filters'));
  sheet(false);
}
function sheet(open) {
  $('filters').classList.toggle('open', open);
  $('shade').hidden = !open;
  $('page').inert = open;
  document.body.classList.toggle('locked', open);
  if (open) $('filters-close').focus({ preventScroll: true });
  else if (small.matches && document.activeElement?.closest('#filters')) $('quick').querySelector('[data-open]')?.focus();
}
small.addEventListener('change', placeFilters);
for (const id of ['filters-close', 'filters-done', 'shade']) $(id).addEventListener('click', () => sheet(false));
addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('filters').classList.contains('open')) sheet(false); });

// ---- events -------------------------------------------------------------

$('page').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const d = b.dataset;
  if (d.save) toggleSave(Number(d.save));
  else if (d.movie) showMovie(Number(d.movie));
  else if (d.app) toggleApp(Number(d.app));
  else if (d.quick) update(quickFilters()[d.quick].change());
  else if (d.remove) update(activeFilters()[d.remove][1]);
  else if ('open' in d) sheet(true);
  else if (b.id === 'open-services') {
    $('service-q').value = '';
    drawServiceList();
    $('all-services').showModal();
  }
});
$('filters').addEventListener('click', (e) => {
  const d = e.target.closest('button')?.dataset;
  if (!d) return;
  if (d.length) update(setLength(LENGTHS[d.length]));
  else if (d.genre) update({ genres: flip(S.genres, Number(d.genre)) }, 250);
  else if ('christmas' in d) update({ christmas: S.christmas ? 0 : 1 }, 250);
  else if (d.cert) update({ certs: flip(S.certs, d.cert) }, 250);
  else if (d.how) update({ how: d.how });
  else if (d.rating) update({ rating: Number(d.rating) });
});
for (const id of ['era', 'lang', 'sort']) $(id).addEventListener('change', (e) => update({ [id]: e.target.value }));
$('clear').addEventListener('click', () => update({ ...DEFAULTS, sort: S.sort }));

for (const id of ['min', 'max']) {
  $(id).addEventListener('input', () => {
    let lo = Number($('min').value);
    let hi = Number($('max').value);
    if (id === 'min') lo = Math.min(lo, hi - 10);
    else hi = Math.max(hi, lo + 10);
    S.min = lo <= FLOOR ? 0 : lo;
    S.max = hi >= CEIL ? 0 : hi;
    drawSlider();
    drawClock();
  });
  $(id).addEventListener('change', () => update({}, 250));
}

function setView(v) {
  view = v;
  if (v !== 'search') { text = ''; $('q').value = ''; }
  update({});
}
$('saved-toggle').addEventListener('click', () => setView(view === 'saved' ? 'browse' : 'saved'));
$('more').addEventListener('click', () => load(films.length > 0 || next !== null));
$('search').addEventListener('submit', (e) => { e.preventDefault(); $('q').blur(); });
$('q').addEventListener('input', () => {
  text = $('q').value.trim();
  if (text) { view = 'search'; update({}, 350); } else if (view === 'search') setView('browse');
});
let lastPick = 0;
$('pick').addEventListener('click', () => {
  const pool = films.length > 1 ? films.filter((m) => m.id !== lastPick) : films;
  if (!pool.length) return;
  lastPick = pool[Math.floor(Math.random() * pool.length)].id;
  showMovie(lastPick);
});
$('region').addEventListener('change', async (e) => {
  S.region = e.target.value;
  await loadConfig();
  update({ apps: S.apps.filter(app), certs: localCerts(S.certs) }); // keep what also exists there
});

// ---- start --------------------------------------------------------------

async function loadConfig() {
  config = await api('config', { region: S.region });
  $('region').innerHTML = config.regions.map((r) => `<option value="${esc(r.code)}">${esc(r.name)}</option>`).join('');
  $('region').value = S.region;
  const name = config.regions.find((r) => r.code === S.region)?.name || S.region;
  $('region-name').textContent = name;
  $('region-code').textContent = S.region;
}

async function start() {
  $('q').value = text;
  placeFilters();
  drawClock();
  setInterval(drawClock, 15000);
  $('grid').innerHTML = bones;
  const movie = Number(query.get('movie'));
  try {
    if (!S.region) {
      const guess = await api('region', {}).catch(() => ({}));
      S.region = guess.region || /-([A-Z]{2})$/.exec(navigator.language)?.[1] || 'US';
    }
    await loadConfig();
    if (!config.regions.some((r) => r.code === S.region)) {
      S.region = 'US';
      await loadConfig();
    }
  } catch (err) {
    $('grid').innerHTML = '';
    $('status').textContent = `${err.message} Reload the page to try again.`;
    return;
  }
  S.apps = S.apps.filter(app);
  S.certs = localCerts(S.certs);
  update({});
  if (movie) showMovie(movie, false);
}
start();
