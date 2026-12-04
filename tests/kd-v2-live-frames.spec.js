import {test,expect} from '@playwright/test';
// Independent published-site smoke audit: exact approved source, no server writes.
const base='https://bossnedvetskiy-source.github.io/kuznechny-dvorik-gates/kd-v2/';
const expected='481248580802ce92a6bd743783a8967261c7d40d';
test.use({viewport:{width:390,height:844},serviceWorkers:'block'});
test('published DEV: frame placement, validation, mobile action and local save/restore',async({page,request},testInfo)=>{
 test.setTimeout(120000);
 const marker=await request.get(base+'KD-V2-TEST.txt',{headers:{'Cache-Control':'no-cache'}});
 expect(marker.ok()).toBe(true);const markerText=await marker.text();expect(markerText).toContain('Source: '+expected);expect(markerText).toContain('no server API');
 await page.route('**/*',route=>{
  const req=route.request(),url=new URL(req.url());
  if(!['GET','HEAD'].includes(req.method())||url.origin!==new URL(base).origin||!url.pathname.startsWith('/kuznechny-dvorik-gates/'))return route.abort();
  return route.continue();
 });
 await page.goto(base);
 await expect(page.locator('#loginForm button[type=submit]')).toBeEnabled({timeout:20000});
 await page.locator('#loginInput').fill('zamer');await page.locator('#passwordInput').fill('1234');await page.locator('#loginForm button[type=submit]').click();
 const home=page.locator('#v2HomeScreen');await expect(home).toBeVisible({timeout:20000});
 await home.locator('[data-v2-action="catalog"]').click();await home.locator('[data-v2-action="frames"]').click();
 if(!await home.locator('[data-swing-advanced]').evaluate(el=>el.open))await home.locator('[data-swing-advanced]>summary').click();
 const field=k=>home.locator('[data-swing-field="'+k+'"]');
 await field('gapMode').selectOption('serialConstructionV2');
 await field('purpose').selectOption('universal');await expect(field('profile')).toHaveValue('40x20x2');
 await field('purpose').selectOption('chess');await expect(field('profile')).toHaveValue('60x40x2');
 await field('includeReceivers').check();
 await field('wicketType').selectOption('builtIn');await field('wicketSide').selectOption('right');await field('wicketPositionMode').selectOption('manual');
 await field('wicketOffsetMm').fill('0,15');await field('wicketHeightMm').fill('1,8');
 await field('wicketWidthMm').fill('1,7');await expect(field('wicketWidthMm')).toHaveAttribute('aria-invalid','true');await expect(home.locator('[data-swing-field-error="wicketWidthMm"]')).toContainText('1,57 м');
 await field('wicketWidthMm').fill('1');await expect(field('wicketWidthMm')).not.toHaveAttribute('aria-invalid','true');
 await expect(home.locator('[data-swing-live-leaf]')).toHaveCount(2);
 await home.locator('[data-swing-live-details]>summary').click();
 const diagram=home.locator('[data-built-in-topology]');await expect(diagram).toBeVisible();await expect(diagram).toHaveAttribute('data-leaf-index','2');
 await expect(diagram.locator('[data-built-in-inner-zone]')).toHaveCount(3);await expect(diagram.locator('[data-independent-middle]')).toHaveCount(3);
 await expect(home.locator('[data-built-in-zone]')).toHaveAttribute('data-left-mm','500');
 await page.screenshot({path:testInfo.outputPath('frames-mobile-topology.png'),fullPage:true});
 const add=home.locator('[data-basket-add]');
 for(const [width,height] of [[390,844],[1363,936]]){
  await page.setViewportSize({width,height});
  await page.evaluate(()=>{const sc=document.scrollingElement;sc.scrollTop=sc.scrollHeight});
  await expect.poll(()=>add.evaluate(button=>{const r=button.getBoundingClientRect(),nav=document.querySelector('#mainView .bottom-nav').getBoundingClientRect(),hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return r.top>=0&&r.bottom<=nav.top+1&&!!hit&&button.contains(hit)})).toBe(true);
 }
 await page.setViewportSize({width:390,height:844});await add.click();
 const line=home.locator('[data-basket-line]');await expect(line).toHaveCount(1);await expect(line).toContainText('встроенная калитка');await expect(line).toContainText('правая створка');await expect(line).toContainText('0,15 м');
 await home.locator('[data-basket-save]').click();const dialog=page.locator('#surveyDetailsDialog');await expect(dialog).toBeVisible({timeout:20000});
 await dialog.locator('[data-restore-basket]').click();await home.locator('[data-basket-edit]').first().click();await expect(field('wicketOffsetMm')).toHaveValue('0.15');await expect(field('wicketSide')).toHaveValue('right');
 await home.locator('[data-basket-add]').click();await home.locator('[data-basket-save]').click();await expect(dialog.locator('[data-saved-basket-line]')).toHaveCount(1);
 const count=await page.evaluate(async()=>{const db=await new Promise((resolve,reject)=>{const q=indexedDB.open('kd-v2-phone-demo-v1');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});const n=await new Promise((resolve,reject)=>{const q=db.transaction('surveys').objectStore('surveys').count();q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});db.close();return n});
 expect(count).toBe(1);await page.screenshot({path:testInfo.outputPath('frames-saved.png'),fullPage:true});
 console.log('LIVE FRAME AUDIT exact '+expected+'; QA-01..05 selected user scenario; single saved survey; no external writes');
});
