import {test,expect} from '@playwright/test';
const base='https://bossnedvetskiy-source.github.io/kuznechny-dvorik-gates/kd-v2/';
const expected='2995c30d569ed17e2ba828aa410791ef716037d5';
// A fresh synthetic browser context; no real accounts or external API writes.
// Deliberately no service worker in this diagnostic to distinguish UI from old cached assets.
test.use({viewport:{width:390,height:844},serviceWorkers:'block'});
test('published exact DEV source: assign and edit number through visible owner controls',async({page,request},testInfo)=>{
 test.setTimeout(120000);
 const marker=await request.get(base+'KD-V2-TEST.txt',{headers:{'Cache-Control':'no-cache'}});
 expect(marker.ok()).toBe(true);
 const markerText=await marker.text();expect(markerText).toContain('Source: '+expected);
 expect(markerText).toContain('no server API');
 await page.route('**/*',route=>{
  const req=route.request(),url=new URL(req.url());
  if(!['GET','HEAD'].includes(req.method())||url.origin!==new URL(base).origin||!url.pathname.startsWith('/kuznechny-dvorik-gates/'))return route.abort();
  return route.continue();
 });
 await page.goto(base);
 await expect(page.locator('#loginForm button[type=submit]')).toBeEnabled({timeout:20000});
 await page.locator('#loginInput').fill('admin');await page.locator('#passwordInput').fill('1234');await page.locator('#loginForm button[type=submit]').click();
 const home=page.locator('#v2HomeScreen');await expect(home).toBeVisible({timeout:20000});
 await home.locator('[data-v2-action="ruler"]').click();
 await home.locator('[data-v2-action="catalog"]').click();await home.locator('[data-v2-action="frames"]').click();
 await home.locator('[data-basket-add]').click();await home.locator('[data-basket-save]').click();
 const detail=page.locator('#surveyDetailsDialog');await expect(detail).toBeVisible();await detail.locator('[data-survey-sales]').click();
 const sales=page.locator('[data-sales-board]');await expect(sales.locator('[data-sales-save]')).toBeVisible();
 await sales.locator('[data-sales-field="description"]').fill('QA live numbering synthetic');
 await sales.locator('[data-sales-save]').click();await sales.locator('[data-sales-create-order]').click();
 const order=page.locator('[data-order-board]');await expect(order.locator('[data-order-identity]')).toBeVisible();
 await expect(order.locator('[data-order-save-number]')).toHaveCount(0);
 await order.locator('[data-order-close]').click();await home.locator('[data-v2-action="workspace"]').click();
 await home.locator('.kd-v2-tile[data-v2-action="orders"]').click();await order.locator('[data-order-record] [data-order-edit]').click();
 const section=order.locator('[data-order-numbering]'),date=order.locator('[data-order-contract-date]'),number=order.locator('[data-order-contract-number]'),status=order.locator('[data-order-status]');
 await page.screenshot({path:testInfo.outputPath('before-number.png'),fullPage:true});
 await expect(section).toHaveAttribute('open','');await expect(date).toBeVisible();await expect(number).toBeVisible();
 await date.fill('2026-11-29');await number.fill('');await order.locator('[data-order-save-number]').click();
 await expect(status).toHaveText('Сохранено');await expect(order.locator('[data-order-identity]')).toContainText('№001-КД26');
 await order.getByText('Номер договора · №001-КД26 · Изменить',{exact:true}).click();
 await number.fill('№005-КД26');await expect(number).toHaveValue('№005-КД26');await order.locator('[data-order-save-number]').click();
 await page.screenshot({path:testInfo.outputPath('after-edit.png'),fullPage:true});
 await expect(status).toHaveText('Сохранено');await expect(order.locator('[data-order-identity]')).toContainText('№005-КД26');
 await order.locator('[data-order-close]').click();await home.locator('.kd-v2-tile[data-v2-action="orders"]').click();await order.locator('[data-order-record] [data-order-edit]').click();
 await expect(order.locator('[data-order-identity]')).toContainText('№005-КД26');
 console.log('LIVE NUMBER AUDIT: exact marker '+expected+'; initial open=true; auto №001-КД26; manual №005-КД26; reopen persisted');
});
