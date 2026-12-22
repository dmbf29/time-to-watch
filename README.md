# Time to Watch

Search every streaming app at once, and filter by length, genre, rating, release date, language and cost.

- Pick the apps you have, in any of about 140 countries.
- Set a length and the clock shows when you'd be done.
- Save movies to a list (kept in your browser, no account).
- The address bar holds your filters, so you can bookmark or share a search.

There is no database, build step or npm package. It is static files in `public/` plus a few small
functions in `api/` that call TMDB, so the token never reaches the browser.

## Run it

Needs Node 22. Copy `.env.example` to `.env` and add your TMDB **API Read Access Token**, then:

```bash
npm run dev
```

Open the address it prints (http://localhost:4321, or the next free port if that one is busy). Run the tests with `npm test`.

## Host it for free on Vercel

1. Push this folder to a GitHub repository. `.env` is ignored by git, so the token stays out.
2. On [vercel.com](https://vercel.com), choose **Add New > Project** and import the repository.
3. Under **Environment Variables**, add `MOVIE_TOKEN` with the same value as in `.env`.
4. Deploy. The settings are already in `vercel.json`.

Vercel's free Hobby plan and TMDB's free API are both for **non-commercial** use. Adding ads or
charging for the app needs paid terms from both.

## How it works

| Path | What it does |
| --- | --- |
| `api/discover.js` | Filtered browsing |
| `api/search.js`, `movie.js`, `saved.js` | Title search, one movie, saved list |
| `api/config.js`, `region.js` | Apps, genres and countries; the visitor's country |
| `lib/discover.js` | Turns filters into a TMDB query, then re-checks every result |
| `lib/providers.js` | Merges plans of one app ("Netflix", "Netflix Standard with Ads") |
| `public/` | The page |

TMDB's filters are approximate: a "120 minutes or less" query can return longer films, and "free on
YouTube" can return films that are only rentable there. Each result is checked against its own
details before it is shown, which is also how the cards get their length and app logos. Responses are
cached for 12 hours at Vercel's edge, which keeps the app fast and well under the rate limits.

Streaming data comes from JustWatch through TMDB. Keep the credits in the footer: both require them.
