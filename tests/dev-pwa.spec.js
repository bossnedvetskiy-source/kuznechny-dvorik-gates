import {test, expect} from '@playwright/test';

test.use({viewport:{width:390,height:844}});

test('single DEV work PWA starts in surveyor shell with card-based calculators', async ({page, context}) => {
  await page.goto('/kuznechny-dvorik-gates/dev-tools/');
  await expect(page).toHaveTitle('КД Замерщик DEV');
  await expect(page.locator('#loginView')).toBeVisible();

  const manifest = await page.evaluate(async () => {
    const href = document.querySelector('link[rel="manifest"]')?.href;
    const res = await fetch(href, {cache:'no-store'});
    return res.json();
  });

  expect(manifest.name).toBe('КД Замерщик DEV');
  expect(manifest.short_name).toBe('КД Замерщик');
  expect(manifest.id).toBe('/kuznechny-dvorik-gates/kd-work-v1');
  expect(manifest.start_url).toBe('/kuznechny-dvorik-gates/dev-tools/');
  expect(manifest.scope).toBe('/kuznechny-dvorik-gates/');

  await page.locator('#loginInput').fill('zamer');
  await page.locator('#passwordInput').fill('1234');
  await page.locator('#loginForm button[type="submit"]').click();
  await expect(page.locator('#mainView')).toBeVisible();

  await expect(page.locator('[data-screen="calculators"]')).toHaveCount(0);
  await expect(page.locator('#calculatorsScreen')).toHaveCount(0);

  await page.locator('#newSurveyBtn').click();
  await page.locator('#surveyClientPhone').fill('89370000000');
  await page.locator('#surveyAddress').fill('Мелеуз, PWA тест');
  await page.locator('#saveSurveyBtn').click();

  await expect(page.locator('#surveyDetailsDialog')).toBeVisible();
  await expect(page.locator('.v3-product-tile')).toHaveCount(4);
  await expect(page.locator('[data-v3-calc="gates"]')).toContainText('Ворота');
  await expect(page.locator('[data-v3-calc="fence"]')).toContainText('Забор');
  await expect(page.locator('[data-v3-calc="canopy"]')).toContainText('Автомобильный навес');
  await page.locator('#closeDetailsBtn').click();
  const card = page.locator('.survey-card').first();
  await expect(card.locator('[data-open-survey]')).toBeVisible();

  for (const href of [
    '/kuznechny-dvorik-gates/?app=1',
    '/kuznechny-dvorik-gates/evroshtaketnik/',
    '/kuznechny-dvorik-gates/naves/'
  ]) {
    expect(href.startsWith(manifest.scope)).toBe(true);
  }

  await expect.poll(
    () => page.evaluate(async () => {
      const regs = await navigator.serviceWorker.getRegistrations();
      return regs.some(reg => reg.scope.endsWith('/kuznechny-dvorik-gates/'));
    }),
    {timeout:7000}
  ).toBe(true);

  const rootSw = await page.request.get('/kuznechny-dvorik-gates/site-sw.js');
  expect(rootSw.ok()).toBe(true);
  const rootSwText = await rootSw.text();
  expect(rootSwText).not.toContain('${BASE}');
  expect(rootSwText).not.toContain('${SURVEYOR_V2_DIR}');
  expect(rootSwText).toContain('/kuznechny-dvorik-gates/zamer-app-v2/');

  const legacyLauncher = await page.request.get('/kuznechny-dvorik-gates/work-app.html');
  expect(legacyLauncher.ok()).toBe(true);
  const legacyLauncherHtml = await legacyLauncher.text();
  expect(legacyLauncherHtml).toContain('kuzdvor-dev-shell-redirect');
  expect(legacyLauncherHtml).toContain('/kuznechny-dvorik-gates/dev-tools/');

  const linksHtml = await page.evaluate(async () => {
    const res = await fetch('/kuznechny-dvorik-gates/link-app.html', {cache:'no-store'});
    return res.text();
  });
  expect(linksHtml).toContain('href="/kuznechny-dvorik-gates/dev-tools/"');
  expect(linksHtml).not.toContain('href="/kuznechny-dvorik-gates/app"');

  await expect.poll(
    () => page.evaluate(async () => {
      const keys = await caches.keys();
      const shellName = keys.find(key => key.startsWith('kuzdvor-dev-offline-') && key.endsWith('-shell'));
      if (!shellName) return false;
      const cache = await caches.open(shellName);
      const required = [
        '/kuznechny-dvorik-gates/dev-tools/',
        '/kuznechny-dvorik-gates/dev-tools/styles.css',
        '/kuznechny-dvorik-gates/dev-tools/app.js',
        '/kuznechny-dvorik-gates/dev-tools/line-builder.js',
        '/kuznechny-dvorik-gates/dev-tools/manifest.webmanifest',
        '/kuznechny-dvorik-gates/surveyor-bridge.js'
      ];
      const rows = await Promise.all(required.map(url => cache.match(url, {ignoreSearch:true})));
      return rows.every(Boolean);
    }),
    {timeout:10000}
  ).toBe(true);

  await page.reload();
  await expect.poll(
    () => page.evaluate(() => Boolean(navigator.serviceWorker?.controller)),
    {timeout:7000}
  ).toBe(true);

  await context.setOffline(true);
  await page.reload({waitUntil:'domcontentloaded'});
  await expect(page.locator('#mainView')).toBeVisible();
  await expect(page.locator('#networkBadge')).toContainText('Офлайн');
});


test('cross-calculator offline navigation works inside the installed DEV work PWA', async ({page, context}) => {
  await page.goto('/kuznechny-dvorik-gates/dev-tools/');
  await expect(page.locator('#loginView')).toBeVisible();
  // DEV security gate is local and must already be unlocked while offline.
  await page.evaluate(() => localStorage.setItem('kuzdvor-dev-access-v1', '1'));

  // A successful install has to cache the actual calculators and their API
  // data, not only the surveyor launch screen.
  await expect.poll(() => page.evaluate(async () => {
    const keys = await caches.keys();
    const current = keys.find(key => key.startsWith('kuzdvor-dev-offline-') && key.endsWith('-shell'));
    if (!current) return false;
    const cache = await caches.open(current);
    const required = [
      '/kuznechny-dvorik-gates/dev-tools/',
      '/kuznechny-dvorik-gates/surveyor-gates/',
      '/kuznechny-dvorik-gates/evroshtaketnik/',
      '/kuznechny-dvorik-gates/naves/',
      '/kuznechny-dvorik-gates/api/catalog-images',
      '/kuznechny-dvorik-gates/api/fence-prices'
    ];
    const rows = await Promise.all(required.map(url => cache.match(url, {ignoreSearch:true})));
    return rows.every(Boolean);
  }), {timeout:15000}).toBe(true);

  // Wait for the actual ROOT worker to activate, not merely for its install
  // cache to exist. Chromium can take longer to claim the first DEV page.
  await expect.poll(
    () => page.evaluate(async ()=>{
      const registrations=await navigator.serviceWorker.getRegistrations();
      return registrations.some(reg=>reg.active?.scriptURL.includes('/site-sw.js')
        && reg.scope.endsWith('/kuznechny-dvorik-gates/'));
    }),
    {timeout:20000}
  ).toBe(true);
  await page.reload();
  await expect.poll(
    () => page.evaluate(() => navigator.serviceWorker.controller?.scriptURL.includes('/site-sw.js') || false),
    {timeout:15000}
  ).toBe(true);

  await context.setOffline(true);
  await page.goto('/kuznechny-dvorik-gates/evroshtaketnik/?surveyor=1&survey=offline_test', {waitUntil:'domcontentloaded'});
  await expect(page.locator('#fenceForm')).toBeVisible();

  await page.goto('/kuznechny-dvorik-gates/naves/?surveyor=1&survey=offline_test', {waitUntil:'domcontentloaded'});
  await expect(page.locator('#totalPrice')).toBeVisible();

  await page.goto('/kuznechny-dvorik-gates/surveyor-gates/?surveyor=1&survey=offline_test', {waitUntil:'domcontentloaded'});
  await expect(page.locator('#kuzdvor-dev-gate')).toHaveCount(0);

  await page.goto('/kuznechny-dvorik-gates/dev-tools/', {waitUntil:'domcontentloaded'});
  await expect(page.locator('#loginView')).toBeVisible();
});


test('DEV catalogue and surveyor shell register the same canonical root worker',async({page})=>{
 test.setTimeout(90000);
 await page.addInitScript(()=>{
  localStorage.setItem('kuzdvor-dev-access-v1','1');
  if(!navigator.serviceWorker)return;
  const original=ServiceWorkerContainer.prototype.register;
  ServiceWorkerContainer.prototype.register=function(script,options){
   const url=new URL(String(script),location.href);
   const scope=new URL(options?.scope||'./',location.href);
   (window.__kdWorkerRequests ||= []).push({path:url.pathname,query:url.search,scope:scope.pathname});
   return original.call(this,script,options);
  };
 });
 const root='/kuznechny-dvorik-gates/';
 const expected={path:root+'site-sw.js',query:'',scope:root};
 await page.goto(root+'dev-tools/');
 await expect.poll(()=>page.evaluate(()=>window.__kdWorkerRequests||[]),{timeout:20000}).toContainEqual(expected);
 await page.goto(root+'surveyor-gates/?surveyor=1&survey=sv_test-registration');
 await expect.poll(()=>page.evaluate(()=>window.__kdWorkerRequests||[]),{timeout:20000}).toContainEqual(expected);
 expect(await page.evaluate(()=>window.__kdWorkerRequests.filter(x=>x.scope==='/kuznechny-dvorik-gates/').every(x=>x.query===''&&x.path==='/kuznechny-dvorik-gates/site-sw.js'))).toBe(true);
 await expect.poll(()=>page.evaluate(async()=>{
  const reg=await navigator.serviceWorker.getRegistration('/kuznechny-dvorik-gates/');
  return reg?.active?new URL(reg.active.scriptURL).pathname+new URL(reg.active.scriptURL).search:null;
 }),{timeout:30000}).toBe(root+'site-sw.js');
 const bundle=await page.request.get(root+'site.bundle.js');
 expect(bundle.ok()).toBe(true);expect(await bundle.text()).not.toContain(root+'site-sw.js?build=');
});
