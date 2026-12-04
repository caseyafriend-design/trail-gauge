import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { browserSession } from './browser-session.mjs';

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const commit = git('rev-parse', 'HEAD');
assert.equal(git('status', '--porcelain'), '', 'Evidence requires a clean exact tip');
await browserSession(async ({ c, evaluate, wait, goto, shot, events, scratch, origin, root }) => {
  // Install before app import, and persist observations across every fresh navigation/reload.
  await c('Page.addScriptToEvaluateOnNewDocument', { source: `
    const record=(kind,value)=>{const all=JSON.parse(sessionStorage.getItem('cleanup-observations')||'[]');all.push({kind,value});sessionStorage.setItem('cleanup-observations',JSON.stringify(all));};
    Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition(){record('geo','getCurrentPosition');},watchPosition(){record('geo','watchPosition');return 1;},clearWatch(){}}});
    const nativeFetch=fetch.bind(window);
    window.fetch=async(input,options)=>{
      const url=String(input);record('fetch',url);
      if(/nationalmap|arcgis|usgs.*(?:query|MapServer|FeatureServer)/i.test(url))throw Error('Forbidden discovery request: '+url);
      if(url.startsWith('https://api.weather.gov/')){
        if(url.includes('/points/'))return new Response(JSON.stringify({properties:{forecastHourly:'https://api.weather.gov/gridpoints/SLC/43,24/forecast/hourly'}}),{headers:{'Cache-Control':'max-age=600'}});
        const base=Math.floor(Date.now()/3600000)*3600000;
        return new Response(JSON.stringify({properties:{updateTime:new Date().toISOString(),generatedAt:new Date().toISOString(),validTimes:new Date(base).toISOString()+'/P2D',periods:Array.from({length:48},(_,i)=>({startTime:new Date(base+i*3600000).toISOString(),endTime:new Date(base+(i+1)*3600000).toISOString(),temperature:52,temperatureUnit:'F',shortForecast:'Fixture sky'}))}}),{headers:{'Cache-Control':'max-age=600'}});
      }
      if(url.startsWith('https://www.nps.gov/'))return new Response('<html></html>');
      return nativeFetch(input,options);
    };` });
  await c('Page.navigate', { url: origin + '/#track' });
  await wait("!!document.querySelector('#explore-filters')");
  const oldHistory = { id: 'old', trailId: 'bear-lake', date: '2026-11-01', note: 'Inert private history' };
  const review = { id: 'review', trailId: 'riverside-walk', date: '2026-11-01', note: 'Preserved review', hikerId: 'tester' };
  const seed = { people: [{ id: 'tester', kind: 'self', name: 'Test hiker', fitness: 3, experience: 3 }], memberIds: ['tester'], groupName: 'Test group', presets: [], history: [oldHistory, review], reviews: { 'riverside-walk': review }, compare: ['riverside-walk', 'bear-lake'], hikePlan: null, favorites: [{ id: '123', key: 'usgs:123', source: 'usgs', name: 'Inert segment' }], skipped: [], trips: {}, packing: {}, custom: { preserved: true } };
  const recording = JSON.stringify({ private: 'Inert GPS record', points: [[1,2]] });
  const legacy = JSON.stringify({ private: 'Original legacy data' });
  await evaluate(`localStorage.setItem('trail-gauge-v2',${JSON.stringify(JSON.stringify(seed))});localStorage.setItem('trail-gauge-recordings-v1',${JSON.stringify(recording)});localStorage.setItem('trail-gauge-v1',${JSON.stringify(legacy)})`);
  await c('Page.reload'); await wait("!!document.querySelector('#explore-filters')");
  const records = [];
  const catalog = await evaluate("import('./catalog.js').then(m=>m.loadCatalog())");
  const removed = async () => {
    assert.equal(await evaluate("document.querySelectorAll('a[href^=\"#track\"],a[href^=\"#my-hikes\"],a[href^=\"#history\"],a[href^=\"#us-trail\"],[data-nearby],[data-us-map-state]').length"), 0);
    assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth'), 'No horizontal overflow');
    assert.equal(await evaluate("document.querySelector('.brand-tagline').textContent"), 'PLAN • PREPARE • HIKE');
  };
  for (const mobile of [false, true]) {
    const viewport = mobile ? 'mobile' : 'desktop';
    await c('Emulation.setDeviceMetricsOverride', { width: mobile ? 390 : 1280, height: mobile ? 844 : 900, deviceScaleFactor: 1, mobile });
    for (const hash of ['#explore', '#track', '#track/old', '#my-hikes', '#my-hikes/old', '#history', '#us-trails?q=river', '#us-trail/123?map=1,2,3']) {
      // Fresh initial entry tests module loading as well as same-document navigation.
      await c('Page.navigate', { url: origin + '/?entry=' + encodeURIComponent(hash) + hash });
      await wait("document.querySelector('#screen')?.dataset.page==='explore' && !!document.querySelector('#explore-results .trail-card')");
      const query = new URLSearchParams(hash.split('?')[1]).get('q') ?? '';
      const expected = catalog.filter(trail => `${trail.name} ${trail.park}`.toLowerCase().includes(query.toLowerCase())).length;
      assert.equal(await evaluate("document.querySelectorAll('#explore-results .trail-card').length"), expected, hash);
      const links = await evaluate("[...document.querySelectorAll('#explore-results .trail-info')].map(a=>a.getAttribute('href'))");
      assert.ok(links.every(link=>catalog.some(trail=>link==='#trail/'+trail.id)), 'Only verified detail links');
      await removed();
      records.push({ viewport, hash, resolved: 'explore' });
    }
    await shot(viewport + '-catalog-only-explore');
    await evaluate("document.querySelector('[data-explore-tab=favorites]').click()");
    assert.doesNotMatch(await evaluate("document.querySelector('#explore-results').innerText"), /Inert segment/);
    for (const hash of ['#map', '#map/zion', '#map/riverside-walk', '#map?view=1,2,3']) {
      await c('Page.navigate', { url: origin + '/?map-entry=' + encodeURIComponent(hash) + hash });
      await wait("document.querySelector('#screen')?.dataset.page==='map' && !!document.querySelector('#trail-map')");
      await wait("document.querySelectorAll('.leaflet-marker-icon').length===document.querySelectorAll('.map-trails a[href^=\"#trail/\"]').length && document.querySelectorAll('.leaflet-marker-icon').length>0");
      await removed();
      assert.ok(await evaluate("document.querySelectorAll('.map-trails a[href^=\"#trail/\"]').length>0"));
    }
    await shot(viewport + '-catalog-only-map');
    for (const [hash, selector] of [['#friends', '#screen h1'], ['#profile/tester', '#profile-form'], ['#group', '#group-form'], ['#compare', '#fit-form'], ['#trail/riverside-walk', '#weather-form'], ['#packing/riverside-walk', '#packing-checklist'], ['#review/riverside-walk/new', '#review-form']]) {
      await goto(hash, selector);
      await wait(`document.querySelector('#screen').dataset.page===${JSON.stringify(hash.slice(1).split('/')[0])}`);
      await removed();
      records.push({ viewport, hash, retained: true });
    }
    assert.equal(await evaluate("document.querySelector('#review-form [name=note]').value"), 'Preserved review');
    await evaluate("document.querySelector('#review-form [name=note]').value='Edited review';document.querySelector('#review-form').requestSubmit()");
    await wait("document.querySelector('#review-status')?.textContent.includes('saved')");
    await c('Page.reload'); await wait("!!document.querySelector('#review-form')");
    assert.equal(await evaluate("document.querySelector('#review-form [name=note]').value"), 'Edited review');
    await evaluate("document.querySelector('#review-form [name=note]').value='Preserved review';document.querySelector('#review-form').requestSubmit()");
    await wait("document.querySelector('#review-status')?.textContent.includes('saved')");
    await goto('#trail/riverside-walk', '#weather-form');
    await wait("!!document.querySelector('.forecast-metrics')");
    assert.match(await evaluate("document.querySelector('#forecast-status').innerText"), /CURRENT-HOUR FORECAST/);
    assert.ok(await evaluate("document.querySelectorAll('.photo-gallery img').length>0"), 'Detail photos retained');
    await shot(viewport + '-catalog-only-detail');
  }
  const saved = await evaluate("JSON.parse(localStorage.getItem('trail-gauge-v2'))");
  for (const key of ['people', 'memberIds', 'groupName', 'presets', 'compare', 'favorites', 'skipped', 'trips', 'packing', 'custom']) assert.deepEqual(saved[key], seed[key], key + ' preserved');
  assert.deepEqual(saved.history.find(item => item.id === 'old'), oldHistory);
  assert.equal(saved.history.length, 2, 'No new log from legacy /new review hash');
  assert.equal(await evaluate("localStorage.getItem('trail-gauge-recordings-v1')"), recording);
  assert.equal(await evaluate("localStorage.getItem('trail-gauge-v1')"), legacy);
  const observations = await evaluate("JSON.parse(sessionStorage.getItem('cleanup-observations'))");
  assert.equal(observations.filter(x => x.kind === 'geo').length, 0);
  const discovery = /nationalmap|arcgis|usgs.*(?:query|MapServer|FeatureServer)|\/(?:gps-page|us-map|us-trail-pages|us-trails)\.js/i;
  assert.equal(observations.filter(x => x.kind === 'fetch' && discovery.test(x.value)).length, 0);
  const requests = events.filter(e => e.method === 'Network.requestWillBeSent').map(e => e.params.request.url);
  assert.equal(requests.filter(url => discovery.test(url)).length, 0);
  const errors = events.filter(e => e.method === 'Runtime.exceptionThrown');
  assert.deepEqual(errors, []);
  await writeFile(scratch + '/catalog-only-evidence.json', JSON.stringify({ commit, root, origin, records, observations, requests, errors, saved, checks: 'zero location/discovery; retired hashes; desktop/mobile retained flows and inert private storage' }, null, 2));
  console.log('PASS exact-tip catalog-only desktop/mobile, retired hashes, zero geolocation/USGS, retained flows, reload/storage, overflow/console');
}, 'catalog-only');
