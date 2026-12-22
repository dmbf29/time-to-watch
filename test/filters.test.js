import assert from 'node:assert/strict';
import test from 'node:test';
import { matches, parseFilters, tmdbParams } from '../lib/discover.js';
import { groupProviders } from '../lib/providers.js';
import { whereToWatch } from '../lib/tmdb.js';

const filters = (s) => parseFilters(new URLSearchParams(s));
const offers = { US: { flatrate: [{ provider_id: 8, provider_name: 'Netflix' }], rent: [{ provider_id: 192, provider_name: 'YouTube' }] } };

test('length limits are checked against the real runtime', () => {
  const f = filters('max=120');
  assert.equal(matches({ runtime: 120, offers }, f), true);
  assert.equal(matches({ runtime: 121, offers }, f), false);
  assert.equal(matches({ runtime: 0, offers }, f), false, 'unknown length');
  assert.equal(matches({ runtime: 12, offers }, f), false, 'short film');
  assert.equal(matches({ runtime: 200, offers }, filters('')), true);
});

test('service and price type must match on the same offer', () => {
  assert.equal(matches({ runtime: 90, offers }, filters('providers=192')), false);
  assert.equal(matches({ runtime: 90, offers }, filters('providers=192&how=all')), true);
  assert.equal(matches({ runtime: 90, offers }, filters('providers=8')), true);
  assert.equal(matches({ runtime: 90, offers }, filters('providers=8&region=JP')), false);
});

test('bad input is rejected', () => {
  for (const s of ['region=USA', 'providers=8,x', 'max=-4', 'how=toString', 'lang=eng', 'page=0']) {
    assert.throws(() => filters(s), { status: 400 }, s);
  }
});

test('unreleased films are left out', () => {
  assert.equal(tmdbParams(filters('to=2029'), '2026-05-01')['primary_release_date.lte'], '2026-05-01');
  assert.equal(tmdbParams(filters('to=1999'), '2026-05-01')['primary_release_date.lte'], '1999-12-31');
});

test('plans of one service are merged, but YouTube Premium is not YouTube', () => {
  const p = (provider_id, provider_name) => ({ provider_id, provider_name, display_priority: provider_id });
  const g = groupProviders([p(8, 'Netflix'), p(1796, 'Netflix Standard with Ads'), p(192, 'YouTube'), p(188, 'YouTube Premium'), p(2303, 'Paramount Plus Premium'), p(2616, 'Paramount Plus Essential')], 'US');
  assert.deepEqual(g.find((x) => x.name === 'Netflix').ids, [8, 1796]);
  assert.deepEqual(g.find((x) => x.name === 'Paramount+').ids, [2303, 2616]);
  assert.deepEqual(g.find((x) => x.name === 'YouTube').ids, [192]);
});

test('a country with no offers gives empty groups', () => {
  assert.deepEqual(whereToWatch(offers, 'JP'), { stream: [], free: [], rent: [], link: '' });
});
