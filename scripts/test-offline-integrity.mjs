import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';

const [sw, app, offlineApp, manifest, delivery, htaccess, devPreviewBuilder] = await Promise.all([
  readFile('site-sw.js','utf8'),
  readFile('timeweb/work-app.html','utf8'),
  readFile('offline-app.js','utf8'),
  readFile('site-manifest.webmanifest','utf8'),
  readFile('offline-delivery-200km.json','utf8'),
  readFile('timeweb/.htaccess','utf8'),
  readFile('scripts/build-dev-preview.mjs','utf8')
]);

const db = JSON.parse(delivery);
const rows = Array.isArray(db?.destinations) ? db.destinations : [];
assert(rows.length >= 1000, 'Offline delivery database is unexpectedly small');
assert.equal(rows.filter(item => /^\s*\d+(?:[.,]\d+)?\s*(?:км|km)\s*$/iu.test(String(item?.name||''))).length, 0, 'Kilometer markers leaked into settlement database');
assert.equal(Number(db?.meta?.roadLimitKm), 200, 'Offline delivery radius must stay at 200 km');
assert.equal(Number(db?.meta?.ratePerKm), 90, 'Offline delivery rate must stay at 90 ₽/km');
const addressRows = rows.filter(item => Number.isFinite(Number(item?.lat)) && Number.isFinite(Number(item?.lon)));
const typedAddress = addressRows.find(item => /(?:село\s*\/\s*деревня|деревня\s*\/\s*хутор|город\s*\/\s*пос[её]лок)/iu.test(String(item?.secondary||'')));
assert.equal(typedAddress, undefined, 'Settlement type must not be shown instead of district');
const missingDistrict = addressRows.find(item => !['city','town'].includes(String(item?.place||'')) && !/(?:район|округ|муниципал)/iu.test(String(item?.secondary||'')));
assert.equal(missingDistrict, undefined, `Settlement district missing: ${missingDistrict?.name||''}`);
const staromuraptalovo = rows.find(item => String(item?.name||'').toLocaleLowerCase('ru-RU') === 'старомурапталово');
assert(staromuraptalovo, 'Старомурапталово missing from offline delivery database');
assert.match(String(staromuraptalovo.secondary||''), /Куюргазинский район/iu, 'Старомурапталово must show Куюргазинский район');


for (const required of [
  "'/app'",
  "'/links'",
  "'/offline-delivery-200km.json'",
  'GET_OFFLINE_STATUS',
  'CHECK_OFFLINE_UPDATE',
  'OFFLINE_UP_TO_DATE',
  'OFFLINE_UPDATE_AVAILABLE',
  'OFFLINE_READY',
  'OFFLINE_PARTIAL',
  'catalog-media',
  "url.pathname==='/api/catalog-images'"
]) assert(sw.includes(required), `Service worker missing: ${required}`);

assert(app.includes('id="updateBaseButton"'), 'Manual offline refresh button missing');
assert(app.includes('navigator.storage.persist'), 'Persistent offline storage protection missing');
assert(app.includes("post('CHECK_OFFLINE_UPDATE',{auto:true,allowInitial:true})"), 'Manual offline refresh must check the lightweight version before downloading');
assert(app.includes("post('CHECK_OFFLINE_UPDATE',{auto:true,allowInitial:false})"), 'Work app must automatically check for site changes without forcing the first download');
assert(app.includes('полная офлайн-база скачивается только если на сайте действительно что-то изменилось'), 'Work app must explain change-driven offline downloads');
assert(app.includes('Предыдущая офлайн-база сохранена'), 'Partial refresh must explain that the previous offline base is preserved');
assert(sw.includes("fetch('/api/offline-version'"), 'Service worker must use the lightweight offline version endpoint');
assert(sw.includes("localVersion===remote.version"), 'Service worker must skip full downloads when the site version is unchanged');
assert(sw.includes("if(auto)return warmOffline(remote.version)"), 'Changed site content must trigger the offline refresh automatically');
assert(sw.includes('failedMediaCount'), 'Offline metadata must track missing photos separately from critical data');
assert(sw.includes('offline-catalog-storage'), 'Offline refresh must report catalog storage failures explicitly');
assert(sw.includes('RETRY_MISSING_MEDIA'), 'Offline app must retry only missing photos without redownloading the full base');
assert(sw.includes('OFFLINE_MEDIA_RETRY_DONE'), 'Offline app must report targeted media retry results');
assert(app.includes('Догрузить '), 'Work app must offer targeted download for missing photos');

assert(sw.includes('const NAV_FALLBACKS'), 'Offline navigation must use physical work/link app fallbacks');
assert(sw.includes("'/work-app.html'"), 'Physical work app must be cached for offline use');
assert(sw.includes('mediaComplete:missingMediaUrls.length===0'), 'Offline verification must report photo completeness');
assert(sw.includes('ok:true'), 'Optional missing photos must not make the whole offline base unusable');
assert(app.includes('Отдельные фотографии больше не блокируют готовность офлайн-базы.'), 'Work app must explain that photo failures are nonblocking');
assert(app.includes('updateViaCache:\'none\''), 'Installed PWA must bypass the browser HTTP cache when checking its service worker');
assert(app.includes("'/site-sw.js?build='"), 'Installed PWA must register a versioned service worker URL');
assert(app.includes("navigator.serviceWorker.addEventListener('controllerchange'"), 'Installed PWA must reload once when the new service worker takes control');
assert(offlineApp.includes("updateViaCache:'none'"), 'Direct catalog PWA must bypass HTTP cache when checking its service worker');
assert(offlineApp.includes("'/site-sw.js?build='"), 'Direct catalog PWA must register a versioned service worker URL');
assert(offlineApp.includes("navigator.serviceWorker.addEventListener('controllerchange'"), 'Direct catalog PWA must reload after a new worker takes control');
assert(devPreviewBuilder.includes("path.join(OUT, 'api', 'offline-version')"), 'DEV preview must expose a lightweight offline version endpoint');
assert(sw.includes("localVersion===remote.version && status.current"), 'Old cache generation must not be reported as up to date');
assert(htaccess.includes('work-app.html?app-build=2026-09-27-v11'), 'The /app route must force a fresh versioned work-app navigation');
assert(htaccess.includes('RewriteRule ^update/?$ force-update.html [L]'), 'A short /update recovery route must exist');
assert(htaccess.includes('force-update\\.html'), 'Force-update page must bypass stale browser cache');
assert(htaccess.includes('no-store, no-cache, must-revalidate, max-age=0'), 'Work app and service worker must be served without stale browser cache');

assert(sw.includes('FETCH_ATTEMPTS=3'), 'Offline refresh must retry transient file failures');
assert(sw.includes('useCachedFallback'), 'Offline refresh must reuse a previously cached file after repeated network failures');
assert(sw.includes('completeFallback||anyFallback'), 'Offline status must prefer a previously complete snapshot over an incomplete refresh attempt');
assert(sw.includes('previousReady:Boolean(previousStatus.ready)'), 'Partial refresh must report whether a previous usable base exists');
assert(!app.includes("then(()=>navigator.serviceWorker.ready).then(()=>{\n      post('WARM_OFFLINE')"), 'Offline database must not refresh automatically on every app open');

const parsedManifest = JSON.parse(manifest);
assert.match(parsedManifest.start_url, /^\/app(?:\?|$)/, 'Unified PWA must open the work app');
assert.equal(parsedManifest.display, 'standalone', 'PWA must remain standalone');

assert(htaccess.includes('X-Frame-Options "DENY"'), 'Clickjacking protection missing');
assert(htaccess.includes('Permissions-Policy'), 'Permissions-Policy missing');


// Exercise the actual fetch listeners without a browser or external API.
// An authenticated request and every private surveyor route must be left
// entirely to the browser network stack (no respondWith/cache fallback).
const privateWorkers=[sw,await readFile('surveyor-app/sw.js','utf8')];
for(const source of privateWorkers){
 let listener;
 const origin='https://synthetic.invalid';
 const self={location:{origin},addEventListener:(name,fn)=>{if(name==='fetch')listener=fn}};
 runInNewContext(source,{self,URL,Request,Response,Headers});
 assert.equal(typeof listener,'function');
 for(const [path,headers,mode] of [
  ['/api/surveyor/me',{},'same-origin'],
  ['/api/surveyor/production-tasks-v2',{authorization:'Bearer synthetic-only'},'same-origin'],
  ['/prefix/api/surveyor/production-assignees-v2',{},'same-origin'],
  ['/private-data.json',{authorization:'Bearer synthetic-only'},'same-origin'],
  ['/api/surveyor/production-tasks-v2',{},'navigate']
 ]){
  let intercepted=false;
  listener({request:{url:origin+path,method:'GET',headers:new Headers(headers),mode},respondWith:()=>{intercepted=true}});
  assert.equal(intercepted,false,'Private request intercepted by service worker: '+path);
 }
}
console.log('Private production requests bypass both service worker fetch listeners');

console.log(`Offline/app integrity checks passed: ${rows.length} settlements`);
