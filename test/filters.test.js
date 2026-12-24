import assert from 'node:assert/strict';
import test from 'node:test';
import { matches, parseFilters, tmdbParams } from '../lib/discover.js';
import { groupProviders } from '../lib/providers.js';
import { ageRatings } from '../lib/ratings.js';
import { mainCert, whereToWatch } from '../lib/tmdb.js';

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

test('age ratings are checked in the chosen country', () => {
  const f = filters('certs=PG,PG-13');
  assert.equal(tmdbParams(f).certification, 'PG|PG-13');
  assert.equal(tmdbParams(f).certification_country, 'US');
  assert.equal(matches({ runtime: 90, offers, certs: { US: 'PG-13' } }, f), true);
  assert.equal(matches({ runtime: 90, offers, certs: { US: 'R', GB: 'PG' } }, f), false);
  assert.equal(matches({ runtime: 90, offers, certs: {} }, f), false, 'no rating');
  assert.deepEqual(filters('certs=U/A 13%2B,MA 15%2B').certs, ['U/A 13+', 'MA 15+']);
});

test('the cinema rating wins over other cuts and "not rated"', () => {
  const r = (type, certification) => ({ type, certification });
  assert.equal(mainCert([r(4, 'PG-13'), r(1, ''), r(3, 'R')]), 'R');
  assert.equal(mainCert([r(3, 'NR'), r(5, 'PG')]), 'PG');
  assert.equal(mainCert([r(3, '')]), '');
});

test('age ratings run mildest first, without unrated', () => {
  assert.deepEqual(ageRatings([{ certification: 'R', order: 4 }, { certification: 'NR', order: 0 }, { certification: 'G', order: 1 }]), ['G', 'R']);
  assert.deepEqual(ageRatings(undefined), []);
});

test('Christmas narrows the chosen genres', () => {
  const p = tmdbParams(filters('christmas=1&genres=35'));
  assert.equal(p.with_keywords, 207317);
  assert.equal(p.with_genres, '35');
  assert.equal('with_keywords' in tmdbParams(filters('')), false);
});

test('bad input is rejected', () => {
  for (const s of ['region=USA', 'providers=8,x', 'max=-4', 'how=toString', 'lang=eng', 'certs=PG|R', 'certs=,', 'christmas=2', 'page=0']) {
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
