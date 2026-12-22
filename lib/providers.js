// TMDB lists each plan of a service separately ("Netflix", "Netflix Standard with Ads").
// People think of those as one app, so we merge them.

const STORES = new Set([2, 3, 7, 10, 68, 105, 192]); // rent/buy shops, not subscriptions

// TMDB ranks these far down its list; most people look for them near the top.
const WELL_KNOWN = new Set([1899, 73, 300, 43, 386]); // HBO Max, Tubi, Pluto TV, Starz, Peacock

export function brandName(name) {
  const n = name.trim().replace(/\s+/g, ' ');
  if (/channel$/i.test(n)) return n; // "HBO Max Amazon Channel" is a separate subscription
  if (/^Paramount(\+| Plus)( |$)/i.test(n)) return 'Paramount+';
  if (/^Peacock( |$)/i.test(n)) return 'Peacock';
  if (/^Disney(\+| Plus)$/i.test(n)) return 'Disney+';
  return n.replace(/ (basic |standard )?with ads$/i, '');
}

export function groupProviders(list, region) {
  const rank = (p) => {
    const r = p.display_priorities?.[region] ?? p.display_priority ?? 999;
    return WELL_KNOWN.has(p.provider_id) ? Math.min(r, 14) : r;
  };
  const groups = new Map();
  for (const p of [...list].sort((a, b) => rank(a) - rank(b))) {
    const name = brandName(p.provider_name);
    const group = groups.get(name);
    if (group) group.ids.push(p.provider_id);
    else {
      groups.set(name, {
        id: p.provider_id,
        ids: [p.provider_id],
        name,
        logo: p.logo_path,
        store: STORES.has(p.provider_id),
        // Hidden from the short row, still in the full list.
        minor: /channel$|^JustWatch/i.test(name),
      });
    }
  }
  return [...groups.values()];
}
