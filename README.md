# Time 2 Watch

Live at [time-2-watch.netlify.app](https://time-2-watch.netlify.app).

Search every streaming app at once, and filter by length, genre, age rating, viewer rating, release date, language and cost.

- Pick the apps you have, in any of about 140 countries.
- Set a length and the clock shows when you'd be done.
- Save movies to a list (kept in your browser, no account).
- The address bar holds your filters, so you can bookmark or share a search.

There is no database, build step or npm package. It is static files in `public/` plus a small
server function that calls TMDB, so the token never reaches the browser.

## Run it

Needs Node 22. Copy `.env.example` to `.env` and add your TMDB **API Read Access Token**, then:

```bash
npm run dev
```

Open the address it prints (http://localhost:4321, or the next free port if that one is busy). Run the tests with `npm test`.

## Host it for free on Netlify

1. Push this folder to GitHub. `.env` is ignored by git, so the token stays out.
2. On [app.netlify.com](https://app.netlify.com), choose to add a new project from an existing Git
   repository and pick this one. Leave the build settings alone; `netlify.toml` fills them in.
3. Add an environment variable `MOVIE_TOKEN` with the same value as in `.env`.
4. Deploy. If you add or change the variable later, deploy again for it to take effect.

TMDB's free API is for **non-commercial** use. Ads or charging for the app need a paid TMDB agreement.

## How it works

| Path | What it does |
| --- | --- |
| `netlify/functions/api.js` | Receives every `/api/` request and passes it to a file below |
| `netlify/edge-functions/share.js` | Gives shared links their preview, with the movie's title and picture |
| `api/discover.js` | Filtered browsing |
| `api/search.js`, `movie.js`, `saved.js` | Title search, one movie, saved list |
| `api/config.js`, `region.js` | Apps, genres and countries; the visitor's country |
| `lib/discover.js` | Turns filters into a TMDB query, then re-checks every result |
| `lib/ratings.js` | Each country's age ratings, such as PG-13 or 12A |
| `lib/providers.js` | Merges plans of one app ("Netflix", "Netflix Standard with Ads") |
| `public/` | The page, plus `_headers` for security headers |

TMDB's filters are approximate: a "120 minutes or less" query can return longer films, and "free on
YouTube" can return films that are only rentable there. Each result is checked against its own
details before it is shown, which is also how the cards get their length and app logos. Responses are
cached for 12 hours on Netlify's CDN, which keeps the app fast and well under the rate limits.

Streaming data comes from JustWatch through TMDB. Keep the credits in the footer: both require them.
