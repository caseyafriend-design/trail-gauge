import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { explorePage, mountExplore } from '../dist/explore.js';
import { reviewPage } from '../dist/reviews.js';
import { initialState, loadState, storageKey } from '../dist/state.js';

const read = path => readFile(new URL('../dist/' + path, import.meta.url), 'utf8');

test('retired hashes resolve to catalog; old review anchors cannot reopen a log', async () => {
  const source = await read('app.js');
  const route = source.slice(source.indexOf('function screenRoute()'), source.indexOf('\nfunction syncLive()'));
  for (const hash of ['#track', '#track/saved', '#my-hikes', '#my-hikes/saved', '#history', '#us-trails?q=river', '#us-trail/123?map=1,2,3']) {
    const actual = runInNewContext(route + '\nscreenRoute()', { location: { hash }, URLSearchParams, trailFor: () => null });
    assert.equal(actual.page, 'explore', hash);
  }
  for (const anchor of ['new', 'old-entry']) {
    const actual = runInNewContext(route + '\nscreenRoute()', { location: { hash: '#review/bear-lake/' + anchor }, URLSearchParams, trailFor: () => null });
    assert.equal(actual.page, 'review');
    assert.equal(actual.anchor, undefined);
  }
});

test('reachable application module graph cannot load location or USGS discovery code', async () => {
  const visited = new Set();
  async function visit(file) {
    if (visited.has(file)) return;
    visited.add(file);
    const source = await read(file);
    assert.doesNotMatch(source, /navigator\.geolocation|createGPSPages|mountUSMap|mountUSSearch|mountUSSegment|nearbyTrails/);
    for (const match of source.matchAll(/import\s[^;]*?from\s+['"]\.\/([^'"]+)['"]/g)) await visit(match[1]);
  }
  await visit('app.js');
  for (const file of ['gps-page.js', 'us-map.js', 'us-trail-pages.js', 'us-trails.js']) assert.ok(!visited.has(file));
  const index = await read('index.html');
  assert.match(index, /PLAN • PREPARE • HIKE/);
  assert.doesNotMatch(index, /href="#(?:history|track|my-hikes|us-trails)/);
});

test('Explore lists only verified catalog entries while saved USGS data stays inert', () => {
  const state = initialState();
  const old = { key: 'usgs:123', source: 'usgs', id: '123', name: 'Private old segment' };
  state.favorites.push(old, { key: 'verified:known', source: 'verified', id: 'known' });
  const trail = { id: 'known', name: 'Known hike', park: 'Park', parkCode: 'park', miles: 2 };
  const html = explorePage(state, [trail], new URLSearchParams());
  assert.doesNotMatch(html, /data-nearby|data-national-search|#us-trail|Use my location/);
  const filters = { elements: Object.fromEntries(['query','park','distance','fit'].map(key => [key, { value: '' }])), addEventListener() {} };
  const results = {};
  const screen = { querySelector: selector => selector === '#explore-filters' ? filters : selector === '#explore-results' ? results : { dataset: { exploreTab: 'favorites' } }, querySelectorAll: () => [], addEventListener() {} };
  const before = JSON.stringify(state);
  mountExplore(screen, state, [trail], [], () => null, item => item.name, new AbortController().signal);
  assert.match(results.innerHTML, /Known hike/);
  assert.doesNotMatch(results.innerHTML, /Private old segment|usgs|us-trail/);
  assert.equal(JSON.stringify(state), before);
});

test('reviews remain editable without history or new-log links; persisted personal data is unchanged', () => {
  const state = { ...initialState(), history: [{ id: 'past', note: 'Private history' }], reviews: { known: { note: 'Private review' } }, favorites: [{ source: 'usgs', id: '123' }] };
  const raw = JSON.stringify(state);
  const loaded = loadState({ getItem: key => key === storageKey ? raw : null, setItem: () => assert.fail('No migration write') });
  assert.deepEqual(loaded, state);
  const html = reviewPage({ id: 'known', name: 'Known hike' }, loaded.reviews.known, [], '2026-12-04', null, true);
  assert.match(html, /Private review|Save review/);
  assert.doesNotMatch(html, /#history|\/new|Log another|Log a completed/);
});

test('retired GPS UI harness is not advertised or left as a runnable stale check', async () => {
  const readme = await readFile(new URL('../README.md', import.meta.url), 'utf8');
  assert.match(readme, /node scripts\/browser-catalog-only\.mjs/);
  assert.doesNotMatch(readme, /browser-gps\.mjs|## Foreground GPS prototype|## Nationwide trail discovery|\*\*Use my location\*\*|\*\*Hike history\*\*/);
  await assert.rejects(readFile(new URL('../scripts/browser-gps.mjs', import.meta.url)), { code: 'ENOENT' });
});
