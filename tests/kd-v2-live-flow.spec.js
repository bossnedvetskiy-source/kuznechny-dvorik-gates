import {test,expect} from '@playwright/test';
const base='https://bossnedvetskiy-source.github.io/kuznechny-dvorik-gates/kd-v2/',expected='481248580802ce92a6bd743783a8967261c7d40d';
test.use({viewport:{width:390,height:844},serviceWorkers:'allow'});
async function verifyMarker(request){const response=await request.get(base+'KD-V2-TEST.txt',{headers:{'Cache-Control':'no-cache'}});expect(response.ok()).toBe(true);const body=await response.text();expect(body).toContain('Source: '+expected);expect(body).toContain('no server API')}
async function protect(context){await context.route('**/*',route=>{const req=route.request(),u=new URL(req.url());if(!['GET','HEAD'].includes(req.method())||u.origin!==new URL(base).origin||!u.pathname.startsWith('/kuznechny-dvorik-gates/'))return route.abort();return route.continue()})}
async function login(page,role){await expect(page.locator('#loginForm button[type=submit]')).toBeEnabled({timeout:20000});await page.locator('#loginInput').fill(role);await page.locator('#passwordInput').fill('1234');await page.locator('#loginForm button[type=submit]').click();await expect(page.locator('#v2HomeScreen')).toBeVisible({timeout:20000})}

test('phone single order lifecycle and assistant survive cold offline start after seven simulated days',async({page,context,request},testInfo)=>{
 test.setTimeout(120000);
 const route=base,writes=[];
 await verifyMarker(request);await protect(context);
 const watch=p=>p.on('request',r=>{if(r.method()!=='GET'||/\/api\/(?:surveyor|leads)(?:[/?]|$)/.test(r.url()))writes.push(r.url())});
 watch(page);await page.goto(route);
 await expect(page.locator('#loginForm button[type=submit]')).toBeEnabled({timeout:20000});
 await page.locator('#loginInput').fill('admin');await page.locator('#passwordInput').fill('1234');await page.locator('#loginForm button[type=submit]').click();
 const home=page.locator('#v2HomeScreen');await expect(home).toBeVisible({timeout:20000});
 await expect.poll(()=>page.evaluate(async()=>Boolean((await navigator.serviceWorker.getRegistration('./'))?.active)),{timeout:20000}).toBe(true);
 await page.reload();await expect(home).toBeVisible({timeout:20000});
 await expect.poll(()=>page.evaluate(()=>Boolean(navigator.serviceWorker.controller)),{timeout:15000}).toBe(true);
 await home.locator('[data-v2-action="ruler"]').click();await home.locator('[data-v2-action="catalog"]').click();await home.locator('[data-v2-action="frames"]').click();await home.locator('[data-basket-add]').click();await home.locator('[data-basket-save]').click();
 const detail=page.locator('#surveyDetailsDialog');await expect(detail).toBeVisible();await detail.evaluate(d=>d.close());await page.locator('.nav-btn[data-screen="v2Home"]:visible').click();
 await home.locator('[data-v2-action="sales"]').click();const sales=page.locator('[data-sales-board]');await sales.locator('[data-sales-new]').click();
 await sales.locator('[data-sales-field="description"]').fill('Учебная сквозная заявка');await sales.locator('[data-sales-field="source"]').fill('Авито');
 const survey=sales.locator('[data-sales-field="surveyId"]');await expect(survey.locator('option')).toHaveCount(2);await survey.selectOption({index:1});
 await sales.locator('[data-sales-field="nextContactDate"]').fill('2020-01-01');await sales.locator('[data-sales-field="nextAction"]').fill('Учебный звонок');
 await sales.locator('[data-sales-save]').click();const lead=sales.locator('[data-sales-record]');await expect(lead).toHaveCount(1);
 const id=await lead.getAttribute('data-sales-record');expect(id).toBeTruthy();await lead.locator('[data-sales-edit]').click();await sales.locator('[data-sales-create-order]').click();
 const order=page.locator('[data-order-board]');await expect(order).toContainText('Договор: не согласован');await expect(order).toContainText('Производство: заблокировано');
 await order.locator('[data-order-close]').click();await home.locator('[data-v2-action="workspace"]').click();
 await home.locator('.kd-v2-tile[data-v2-action="stock"]').click();const stock=page.locator('[data-stock-board]');const demand=stock.locator('[data-stock-demand-order]');
 await expect(demand).toHaveCount(1);await expect(demand).toHaveAttribute('data-stock-demand-order',id);await stock.locator('[data-stock-close]').click();
 await home.locator('.kd-v2-tile[data-v2-action="truck"]').click();const finance=page.locator('[data-finance-board]');const delivery=finance.locator('[data-delivery-order]');
 await expect(delivery).toHaveAttribute('data-delivery-order',id);await delivery.locator('summary').click();await delivery.locator('[data-delivery-mode]').selectOption('pickup');await delivery.locator('[data-delivery-date]').fill('2099-12-31');await delivery.locator('[data-delivery-responsible]').fill('Учебный исполнитель');await delivery.locator('[data-delivery-save]').click();await expect(delivery.locator('summary')).toContainText('2099-12-31');await finance.locator('[data-finance-close]').click();
 await home.locator('.kd-v2-tile[data-v2-action="tasks"]').click();const assistant=page.locator('[data-assistant-board]');
 await expect(assistant.locator('[data-assistant-task]').filter({hasText:'Учебный звонок'})).toHaveCount(1);await expect(assistant.locator('[data-assistant-task]').filter({hasText:'Проверить допуск в производство'})).toHaveCount(1);
 await assistant.locator('[data-assistant-tab="personal"]').click();await assistant.locator('[data-manual-new]').click();await assistant.locator('[data-manual-title]').fill('Учебная личная задача');await assistant.locator('[data-manual-due]').fill('2020-01-01');await assistant.locator('[data-manual-save]').click();await expect(assistant.locator('[data-manual-task]')).toHaveCount(1);
 const future=await page.evaluate(()=>Date.now()+7*24*60*60*1000);
 await context.setOffline(true);
 try{
  await page.close();const restored=await context.newPage();watch(restored);await restored.clock.setFixedTime(new Date(future));await restored.goto(route,{waitUntil:'domcontentloaded'});
  const rh=restored.locator('#v2HomeScreen');await expect(rh).toBeVisible({timeout:20000});await expect(restored.locator('#loginView')).toBeHidden();await expect(restored.locator('#networkBadge')).toContainText('Офлайн');
  await rh.locator('.kd-v2-tile[data-v2-action="tasks"]').click();const ra=restored.locator('[data-assistant-board]');
  const contact=ra.locator('[data-assistant-task]').filter({hasText:'Учебный звонок'});await expect(contact).toHaveCount(1);await contact.locator('[data-assistant-open-source]').click();
  const rs=restored.locator('[data-sales-board]');await expect(rs.locator('[data-sales-field="description"]')).toHaveValue('Учебная сквозная заявка');await rs.locator('[data-sales-field="nextContactDate"]').fill('2099-12-31');await rs.locator('[data-sales-save]').click();await expect(rs.locator('[data-sales-record]')).toHaveAttribute('data-sales-record',id);await rs.locator('[data-sales-close]').click();
  await expect(ra.locator('[data-assistant-filter]')).toHaveValue('all');await expect(ra.locator('[data-assistant-task]').filter({hasText:'Проверить допуск в производство'})).toHaveCount(1);await expect(contact).toHaveCount(0);
  await ra.locator('[data-assistant-filter]').selectOption('orders');
  const release=ra.locator('[data-assistant-task]').filter({hasText:'Проверить допуск в производство'});await expect(release).toHaveCount(1);await release.locator('[data-assistant-open-source]').click();
  const restoredOrder=restored.locator('[data-order-board]');await expect(restoredOrder).toContainText('Производство: заблокировано');await expect(restoredOrder).toContainText('2099-12-31');
  await restored.keyboard.press('Escape');await expect(ra.locator('[data-assistant-filter]')).toHaveValue('orders');await expect(release).toHaveCount(1);
  await ra.locator('[data-assistant-tab="personal"]').click();const rt=ra.locator('[data-manual-task]');await expect(rt).toContainText('Учебная личная задача');await rt.locator('[data-manual-toggle]').click();await expect(rt).toContainText('Завершена');
  await ra.locator('[data-assistant-tab="analytics"]').click();await expect(ra).toContainText('Чистая прибыль');await expect(ra).toContainText('Нет данных');await ra.locator('[data-assistant-close]').click();
  const saved=await restored.evaluate(async()=>{
   const db=await new Promise((resolve,reject)=>{const q=indexedDB.open('kd-v2-phone-demo-v1');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});
   try{return await new Promise((resolve,reject)=>{const tx=db.transaction(['surveys','meta'],'readonly'),s=tx.objectStore('surveys').getAll(),m=tx.objectStore('meta').getAll();tx.oncomplete=()=>resolve({surveys:s.result.length,leads:m.result.filter(r=>r.key.startsWith('kd-v2-sales-draft:')).map(r=>r.value),orders:m.result.filter(r=>r.key.startsWith('kd-v2-order-draft:')).map(r=>r.value)});tx.onabort=()=>reject(tx.error);tx.onerror=()=>reject(tx.error)})}finally{db.close()}
  });
  expect(saved.surveys).toBe(1);expect(saved.leads).toHaveLength(1);expect(saved.orders).toHaveLength(1);expect(saved.leads[0].id).toBe(id);
  expect(saved.orders[0]).toMatchObject({id,leadId:id,contractStatus:'draft',canIssueContract:false,canReleaseProduction:false,finance:{totalKop:null,actualPaidKop:null},fulfillmentPlan:{mode:'pickup',date:'2099-12-31'}});
  expect(writes).toEqual([]);await restored.screenshot({path:testInfo.outputPath('restored-order-flow.png'),fullPage:true});
  console.log('LIVE FLOW AUDIT: exact '+expected+'; one saved survey/lead/order; same stock and delivery ID; offline cold start with simulated +7 days; no API writes');
 }finally{await context.setOffline(false)}
});

test('owner sheet list shows draft sizes, unknown color and filters offline',async({page,context,request},testInfo)=>{
 test.setTimeout(120000);await verifyMarker(request);await protect(context);await page.goto(base);await login(page,'admin');
 const home=page.locator('#v2HomeScreen');await home.locator('[data-v2-action="ruler"]').click();await home.locator('[data-v2-action="catalog"]').click();await home.locator('[data-v2-action="profileFence"]').click();await home.locator('[data-basket-add]').click();await home.locator('[data-basket-save]').click();
 const detail=page.locator('#surveyDetailsDialog');await expect(detail).toBeVisible();await detail.evaluate(d=>d.close());await page.locator('.nav-btn[data-screen="v2Home"]:visible').click();
 await home.locator('[data-v2-action="sales"]').click();const sales=page.locator('[data-sales-board]');await sales.locator('[data-sales-new]').click();await sales.locator('[data-sales-field="description"]').fill('Учебный профнастил');
 const select=sales.locator('[data-sales-field="surveyId"]');await expect(select.locator('option')).toHaveCount(2);await select.selectOption({index:1});await sales.locator('[data-sales-save]').click();await sales.locator('[data-sales-edit]').click();await sales.locator('[data-sales-create-order]').click();
 await page.locator('[data-order-board] [data-order-close]').click();await home.locator('[data-v2-action="workspace"]').click();
 await home.locator('[data-v2-action="stock"]').click();const board=page.locator('[data-stock-board]');await board.locator('[data-stock-tab="sheets"]').click();
 const list=board.locator('[data-sheet-list]');await expect(list.locator('[data-sheet-row="fence-sheet"]')).toHaveCount(1);await expect(list.locator('[data-sheet-color]')).toHaveText('Цвет: Уточнить');await expect(list.locator('[data-sheet-length]')).toContainText('1,8 м');await expect(list.locator('[data-sheet-width]')).toContainText('1,2 м');await expect(board).toContainText('Оформление закупок заблокировано');
 await context.setOffline(true);try{
  await board.locator('[data-sheet-filter]').selectOption('polycarbonate');await expect(list).toContainText('Нет позиций');
  await board.locator('[data-sheet-filter]').selectOption('profileSheet');await expect(list.locator('[data-sheet-row]')).toHaveCount(1);
  await board.locator('[data-sheet-search]').fill('несуществующий адрес');await expect(list).toContainText('Нет позиций');
  await board.locator('[data-sheet-search]').fill('');await board.locator('[data-sheet-refresh]').click();await expect(list.locator('[data-sheet-row]')).toHaveCount(1);
  await page.screenshot({path:testInfo.outputPath('order-sheet-need.png'),fullPage:true});
 }finally{await context.setOffline(false)}
 const line=board.locator('[data-sheet-training-line="training-profile"]'),metric=k=>line.locator('[data-sheet-training-metric="'+k+'"]'),rub=n=>new Intl.NumberFormat('ru-RU',{style:'currency',currency:'RUB'}).format(n);
 const saved=()=>expect(board.locator('[data-stock-status]')).toHaveText('Сохранено');
 await board.getByText('Дополнительный учебный сценарий',{exact:true}).click();
 await board.locator('[data-stock-tab="sheetTraining"]').click();
 await expect(line.locator('[data-sheet-training-status]')).toHaveText('Черновик');
 await expect(line.locator('[data-sheet-training-order]')).toHaveCount(0);
 await line.locator('[data-sheet-training-rate]').fill('550');await line.locator('[data-sheet-training-estimate]').click();await saved();await expect(metric('estimate')).toHaveText(rub(6600));
 await line.locator('[data-sheet-training-review]').click();await saved();await line.locator('[data-sheet-training-order]').click();await saved();await expect(metric('actual')).toHaveText('Не указано');
 const batch=line.locator('[data-sheet-training-batch]');await batch.locator('summary').first().click();await batch.locator('[data-sheet-training-price-mode]').selectOption('unit');await batch.locator('[data-sheet-training-price]').fill('580');await batch.locator('[data-sheet-training-reason]').fill('Учебный счёт');await batch.locator('[data-sheet-training-actual]').click();await saved();
 await expect(metric('actual')).toHaveText(rub(6960));await expect(metric('variance')).toHaveText(rub(360));
 await line.locator('[data-sheet-training-quantity]').fill('5');await line.locator('[data-sheet-training-receive]').click();await saved();await expect(line.locator('[data-sheet-training-status]')).toHaveText('Частично получено');
 await page.screenshot({path:testInfo.outputPath('training-sheet-price.png'),fullPage:true});
 console.log('LIVE SHEET AUDIT: exact '+expected+'; draft order sheet list and filters; independent synthetic price estimate/actual/receipt; real purchasing blocked');
});
