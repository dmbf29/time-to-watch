import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { withShareTags } from '../lib/share.js';

const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
const movie = { id: 7, title: 'A "$& <b>" Film', year: '1999', runtime: 95, genres: ['Comedy'], overview: 'x '.repeat(300), backdrop: '/b.jpg' };

test('the home page gets one title and full addresses', () => {
  const out = withShareTags(html, 'https://example.test', null);
  assert.equal(out.match(/<title>/g).length, 1);
  assert.equal(out.match(/og:image"/g).length, 1);
  assert.match(out, /content="https:\/\/example\.test\/share\.png"/);
  assert.match(out, /<script type="module" src="\/app\.js">/);
});

test('a movie link shows that movie, safely escaped', () => {
  const out = withShareTags(html, 'https://example.test', movie);
  assert.ok(out.includes('A &#34;$&#38; &#60;b&#62;&#34; Film (1999)'));
  assert.ok(!out.includes('<b>" Film'));
  assert.match(out, /og:description" content="1h 35m · Comedy\. x/);
  assert.match(out, /w1280\/b\.jpg/);
});
