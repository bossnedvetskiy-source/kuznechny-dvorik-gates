import {test,expect} from '@playwright/test';
test.use({viewport:{width:390,height:844}});
test('published phone sandbox has separate database, cache and no API writes',async({page})=>{
  test.setTimeout(90000);
  const route='/kuznechny-dvorik-gates/kd-v2/';
  const requests=[];
  page.on('request',r=>requests.push({url:r.url(),method:r.method()}));
  await page.addInitScript(()=>{
    localStorage.setItem('kd-v2-home-theme','legacy-sentinel');
    localStorage.setItem('kd-surveyor-transfer-v1','legacy-sentinel');
    sessionStorage.setItem('kdSurveyorSession','legacy-sentinel');
  });
  await page.goto(route);
  await expect(page.locator('#loginForm button[type=submit]')).toBeEnabled({timeout:20000});
  await page.locator('#loginInput').fill('zamer');
  await page.locator('#passwordInput').fill('1234');
  // Reproduce the old 80ms autofocus window: it must not steal password focus.
  await page.waitForTimeout(120);
  await expect(page.locator('#passwordInput')).toBeFocused();
  await expect(page.locator('#loginInput')).toHaveValue('zamer');
  await expect(page.locator('#passwordInput')).toHaveValue('1234');
  await page.locator('#loginForm button[type=submit]').click();
  const home=page.locator('#v2HomeScreen');
  await expect(home).toBeVisible({timeout:20000});
  await home.locator('[data-v2-action="quick"]').click();
  await home.locator('[data-v2-action="sliding"]').click();
  await home.locator('[data-product-field="widthMm"]').fill('4.2');
  await expect(home.locator('[data-product-total]')).toContainText('₽');
  await expect(home.getByText('Ориентировочная стоимость · не цена заказа',{exact:true})).toBeVisible();
  await expect(home).toContainText('Тарифы КД 2.0 не подтверждены.');
  await home.locator('[data-product-add]').click();
  await expect(home.locator('[data-product-target] option')).toHaveCount(1);
  await home.locator('[data-product-confirm]').click();
  await expect(page.locator('#surveyDetailsDialog')).toBeVisible();
  await expect(page.locator('.calculation-card')).toHaveCount(1);
  const state=await page.evaluate(async()=>({
    databases:(await indexedDB.databases()).map(x=>x.name),
    theme:localStorage.getItem('kd-v2-home-theme'),
    transfer:localStorage.getItem('kd-surveyor-transfer-v1'),
    legacy:sessionStorage.getItem('kdSurveyorSession')
  }));
  expect(state.databases).toContain('kd-v2-phone-demo-v1');
  expect(state.databases).not.toContain('kd-surveyor-stage1');
  expect(state.theme).toBe('legacy-sentinel');
  expect(state.transfer).toBe('legacy-sentinel');
  expect(state.legacy).toBe('legacy-sentinel');
  expect(requests.filter(r=>r.method!=='GET'||/\/api\/(?:surveyor|leads)(?:[/?]|$)/.test(r.url))).toEqual([]);
  await expect.poll(()=>page.evaluate(async()=>{
    const reg=await navigator.serviceWorker.getRegistration('./');
    return reg?.scope.endsWith('/kd-v2/')&&Boolean(reg.active);
  }),{timeout:20000}).toBe(true);
});

test('phone swing preview supports real dimensions and isolates synthetic quote from customer actions',async({page})=>{
  test.setTimeout(90000);
  const route='/kuznechny-dvorik-gates/kd-v2/';
  const requests=[];
  page.on('request',r=>requests.push({url:r.url(),method:r.method()}));
  await page.goto(route+'?swingDemo=1');
  await expect(page.locator('#loginForm button[type=submit]')).toBeEnabled({timeout:20000});
  await page.locator('#loginInput').fill('zamer');
  await page.locator('#passwordInput').fill('1234');
  // Reproduce the old 80ms autofocus window: it must not steal password focus.
  await page.waitForTimeout(120);
  await expect(page.locator('#passwordInput')).toBeFocused();
  await expect(page.locator('#loginInput')).toHaveValue('zamer');
  await expect(page.locator('#passwordInput')).toHaveValue('1234');
  await page.locator('#loginForm button[type=submit]').click();
  const home=page.locator('#v2HomeScreen');
  await expect(home).toBeVisible({timeout:20000});
  await home.locator('[data-v2-action="catalog"]').click();
  await home.locator('[data-v2-action="frames"]').click();
  if(!await home.locator('[data-swing-advanced]').evaluate(el=>el.open))await home.locator('[data-swing-advanced]>summary').click();  await home.locator('[data-swing-field="profile"]').selectOption('60x40x2');
  if(!await home.locator('[data-swing-advanced]').evaluate(el=>el.open))await home.locator('[data-swing-advanced]>summary').click();  await home.locator('[data-swing-field="gapMode"]').selectOption('excel');
  await home.locator('[data-swing-field="wicketType"]').selectOption('builtIn');
  await home.locator('[data-swing-field="fill"]').selectOption('sheet');
  await expect(home.locator('[data-swing-fill-plan]')).toContainText('6,48');
  await home.locator('[data-swing-demo-quote]').click();
  await expect(home.locator('[data-swing-demo-result]')).toContainText('Условная цена:');
  await home.locator('[data-swing-demo-save]').click();
  const dialog=page.locator('#surveyDetailsDialog');
  await expect(dialog).toBeVisible({timeout:20000});
  await expect(dialog).toContainText('Не заказ и не коммерческое предложение.');
  await expect(dialog.locator('[data-v3-preview],[data-complete-survey],[data-edit-survey-data],[data-v3-calc],[data-add-calculation]')).toHaveCount(0);
  const state=await page.evaluate(async()=>{
    const databases=(await indexedDB.databases()).map(x=>x.name);
    const db=await new Promise((resolve,reject)=>{const q=indexedDB.open('kd-v2-phone-demo-v1');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});
    const surveys=await new Promise((resolve,reject)=>{const q=db.transaction('surveys').objectStore('surveys').getAll();q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});
    db.close();
    return {databases,survey:surveys.find(s=>s.configuration?.testOnly)};
  });
  expect(state.databases).not.toContain('kd-surveyor-stage1');
  expect(state.survey.configuration.testOnly).toBe(true);
  expect(state.survey.configuration.calculations[0].payload.test).toBe(true);
  expect(state.survey.clientPhone).toBe('');
  expect(requests.filter(r=>r.method!=='GET'||/\/api\/(?:surveyor|leads)(?:[/?]|$)/.test(r.url))).toEqual([]);
});

test('phone catalogue opens forged photos, picket sides and continuous profile sheets without API',async({page})=>{
  test.setTimeout(90000);
  const requests=[];
  page.on('request',r=>requests.push({url:r.url(),method:r.method()}));
  await page.goto('/kuznechny-dvorik-gates/kd-v2/');
  await expect(page.locator('#loginForm button[type=submit]')).toBeEnabled({timeout:20000});
  await page.locator('#loginInput').fill('zamer');
  await page.locator('#passwordInput').fill('1234');
  await page.locator('#loginForm button[type=submit]').click();
  const home=page.locator('#v2HomeScreen');
  await expect(home).toBeVisible({timeout:20000});
  await home.locator('[data-v2-action="catalog"]').click();
  await home.locator('[data-v2-action="artGates"]').click();
  await expect(home.locator('[data-art-article]')).toHaveCount(38);
  const photo=home.locator('[data-art-article="Арт.6"] img');
  await photo.scrollIntoViewIfNeeded();
  await expect.poll(()=>photo.evaluate(e=>e.complete&&e.naturalWidth>0)).toBe(true);
  await home.locator('[data-art-article="Арт.6"]').click();
  await expect(home.locator('[data-art-calculate]')).toBeDisabled();
  await home.locator('[data-art-back]').click();
  await home.locator('[data-v2-action="pickets"]').click();
  await home.locator('[data-picket-fit]').click();
  await expect(home.locator('[data-picket-plan]')).toContainText('Без подрезки');
  await home.locator('[data-picket-side="Б"]').click();
  await home.getByText('Общие угловые столбы',{exact:true}).click();
  await home.locator('[data-picket-corner="АБ"]').check();
  await expect(home.locator('[data-picket-site-summary]')).toContainText('Общие углы (вычтено)');
  await home.locator('[data-picket-back]').click();
  await home.locator('[data-v2-action="profileFence"]').click();
  await home.locator('[data-profile-field="sheetMode"]').selectOption('continuous');
  await expect(home.locator('[data-profile-plan]')).toContainText('23,76');
  await home.locator('[data-profile-back]').click();
  await home.locator('[data-v2-action="canopy"]').click();
  await expect(home.locator('[data-canopy-plan]')).toContainText('Поликарбонат к закупке, м24');
  await home.locator('[data-canopy-field="coverage"]').selectOption('Профнастил');
  await expect(home.locator('[data-canopy-plan]')).toContainText('Листы, шт.');

  expect(requests.filter(r=>r.method!=='GET'||/\/api\/(?:surveyor|leads)(?:[/?]|$)/.test(r.url))).toEqual([]);
});

test('phone multi-product basket remains local, restores same survey, and blocks prices and release',async({page})=>{
 test.setTimeout(90000);
 const requests=[];page.on('request',r=>requests.push({url:r.url(),method:r.method()}));
 await page.goto('/kuznechny-dvorik-gates/kd-v2/');
 await expect(page.locator('#loginForm button[type=submit]')).toBeEnabled({timeout:20000});
 await page.locator('#loginInput').fill('zamer');
 await page.locator('#passwordInput').fill('1234');
 await page.locator('#loginForm button[type=submit]').click();
 const home=page.locator('#v2HomeScreen');
 await expect(home).toBeVisible({timeout:20000});
 await home.locator('[data-v2-action="catalog"]').click();
 await home.locator('[data-v2-action="frames"]').click();
 await home.locator('[data-basket-add]').click();
 await home.locator('[data-basket-back]').click();
 await home.locator('[data-v2-action="canopy"]').click();
 await home.locator('[data-basket-add]').click();
 await expect(home.locator('[data-basket-line]')).toHaveCount(2);
 await home.locator('[data-basket-save]').click();
 const dialog=page.locator('#surveyDetailsDialog');
 await expect(dialog).toBeVisible();
 await dialog.getByText('Комплектация',{exact:true}).click();
 await expect(dialog.locator('[data-proposal-line]')).toHaveCount(2);
 await expect(dialog.locator('[data-proposal-quote]')).toBeDisabled();
 await expect(dialog.locator('[data-proposal-status]')).toContainText('Выпуск КП и ТЗ заблокирован');
 await dialog.locator('[data-restore-basket]').click();
 await home.locator('[data-basket-edit]').first().click();
 await home.locator('[data-swing-field="gateWidthMm"]').fill('3.7');
 await home.locator('[data-basket-add]').click();
 await home.locator('[data-basket-save]').click();
 await expect(dialog.locator('[data-saved-basket-line]').first()).toContainText('3,7');
 const rows=await page.evaluate(async()=>{
  const db=await new Promise((resolve,reject)=>{const q=indexedDB.open('kd-v2-phone-demo-v1');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});
  const rows=await new Promise((resolve,reject)=>{const q=db.transaction('surveys').objectStore('surveys').getAll();q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});db.close();return rows;
 });
 expect(rows).toHaveLength(1);
 expect(rows[0].configuration.basketDraft.items).toHaveLength(2);
 expect(rows[0].configuration.calculations).toBeUndefined();
 expect(requests.filter(r=>r.method!=='GET'||/\/api\/surveyor(?:[/?]|$)/.test(r.url))).toEqual([]);
});


test('phone acceptance: offline cold tab after simulated seven days retains one basket and edit',async({page,context})=>{
 test.setTimeout(90000);
 const route='/kuznechny-dvorik-gates/kd-v2/';
 await page.goto(route);
 await expect(page.locator('#loginForm button[type=submit]')).toBeEnabled({timeout:20000});
 await page.locator('#loginInput').fill('zamer');await page.locator('#passwordInput').fill('1234');
 await page.locator('#loginForm button[type=submit]').click();
 const home=page.locator('#v2HomeScreen');await expect(home).toBeVisible({timeout:20000});
 await expect.poll(()=>page.evaluate(async()=>Boolean((await navigator.serviceWorker.getRegistration('./'))?.active)),{timeout:20000}).toBe(true);
 await page.reload();await expect(home).toBeVisible({timeout:20000});
 await expect.poll(()=>page.evaluate(()=>Boolean(navigator.serviceWorker.controller)),{timeout:15000}).toBe(true);
 await home.locator('.kd-v2-start [data-v2-action="measure"]').click();
 await home.locator('[data-v2-action="frames"]').click();
 await home.locator('[data-swing-field="gateWidthMm"]').fill('3.65');
 await home.locator('[data-basket-add]').click();
 await home.locator('[data-basket-back]').click();await home.locator('[data-v2-action="profileFence"]').click();
 await home.locator('[data-profile-field="lengthMm"]').fill('14');await home.locator('[data-basket-add]').click();
 await home.locator('[data-basket-edit]').first().click();await home.locator('[data-swing-field="gateWidthMm"]').fill('3.75');
 const read=page=>page.evaluate(()=>JSON.parse(localStorage.getItem('kd-v2-phone-demo:kd-v2-basket-recovery-v2:emp_surveyor')));
 const before=await read(page);
 expect(before.items).toHaveLength(2);expect(before.edit.fields.gateWidthMm).toBe('3750');
 const future=await page.evaluate(()=>Date.now()+7*24*60*60*1000);
 await context.setOffline(true);
 try{
  // No opener: this new tab cannot reuse the old tab's sessionStorage.
  await page.close();
  const reopened=await context.newPage();
  await reopened.clock.setFixedTime(new Date(future));
  const requests=[];reopened.on('request',r=>requests.push({method:r.method(),url:r.url()}));
  await reopened.goto(route,{waitUntil:'domcontentloaded'});
  const restored=reopened.locator('#v2HomeScreen');
  await expect(restored).toBeVisible({timeout:20000});
  await expect(reopened.locator('#networkBadge')).toContainText('Офлайн');
  await expect(reopened.locator('#loginView')).toBeHidden();
  expect((await read(reopened)).id).toBe(before.id);
  await restored.locator('.kd-v2-start [data-v2-action="measure"]').click();
  await expect(restored.locator('[data-basket-line]')).toHaveCount(2);
  await restored.locator('[data-basket-resume-edit]').click();
  await expect(restored.locator('[data-swing-field="gateWidthMm"]')).toHaveValue('3.75');
  await restored.locator('[data-basket-add]').click();await restored.locator('[data-basket-save]').click();
  await expect(reopened.locator('#surveyDetailsDialog [data-saved-basket-line]')).toHaveCount(2);
  const rows=await reopened.evaluate(async()=>{
   const db=await new Promise((resolve,reject)=>{const q=indexedDB.open('kd-v2-phone-demo-v1');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});
   try{return await new Promise((resolve,reject)=>{const q=db.transaction('surveys').objectStore('surveys').getAll();q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)})}finally{db.close()}
  });
  expect(rows).toHaveLength(1);expect(rows[0].id).toBe('sv-basket-'+before.id);
  expect(Number(rows[0].configuration.basketDraft.items[0].draft.gateWidthMm)).toBe(3750);
  expect(Number(rows[0].configuration.basketDraft.items[1].draft.lengthMm)).toBe(14000);
  expect(requests.filter(r=>r.method!=='GET'||/\/api\/(?:surveyor|leads)(?:[/?]|$)/.test(r.url))).toEqual([]);
 }finally{await context.setOffline(false)}
});


test('phone marketing ledger survives a cold offline start after simulated seven days',async({page,context})=>{
 test.setTimeout(90000);
 const route='/kuznechny-dvorik-gates/kd-v2/';
 const writes=[];
 page.on('request',r=>{if(r.method()!=='GET'||/\/api\/(?:surveyor|leads)(?:[/?]|$)/.test(r.url()))writes.push(r.url())});
 await page.goto(route);
 await expect(page.locator('#loginForm button[type=submit]')).toBeEnabled({timeout:20000});
 await page.locator('#loginInput').fill('admin');await page.locator('#passwordInput').fill('1234');await page.locator('#loginForm button[type=submit]').click();
 const home=page.locator('#v2HomeScreen');await expect(home).toBeVisible({timeout:20000});
 await expect.poll(()=>page.evaluate(async()=>Boolean((await navigator.serviceWorker.getRegistration('./'))?.active)),{timeout:20000}).toBe(true);
 await page.reload();await expect(home).toBeVisible({timeout:20000});
 await expect.poll(()=>page.evaluate(()=>Boolean(navigator.serviceWorker.controller)),{timeout:15000}).toBe(true);
 await expect(home.locator('[data-owner-kpi]')).toHaveCount(4);
 await expect(home.locator('[data-owner-kpi] strong[aria-label="Нет подтверждённых данных"]')).toHaveCount(4);
 await expect(home.locator('[data-owner-kpi-status]')).toContainText('Знак «—» не означает ноль.');
 await expect(home.getByText('Требует внимания',{exact:true})).toHaveCount(0);
 await home.locator('.kd-v2-tile[data-v2-action="ads"]').click();
 const board=page.locator('[data-marketing-board]');await board.locator('[data-marketing-tab="quality"]').click();await board.locator('[data-marketing-create]').click();
 await expect(board.locator('[data-quality-counts]')).toContainText('Открытые: 0');
 await board.locator('[data-quality-new]').click();await board.locator('[data-quality-description]').fill('Учебная проверка покрытия');await board.locator('[data-quality-category]').selectOption('coating');await board.locator('[data-quality-save]').click();
 const ticket=board.locator('[data-quality-ticket]');await expect(ticket).toHaveCount(1);await ticket.locator('[data-quality-edit]').click();await ticket.locator('[data-quality-responsible]').fill('Учебный маляр');await ticket.locator('[data-quality-assign]').click();await expect(ticket).toContainText('В работе');
 await board.locator('[data-marketing-tab="reviews"]').click();await board.locator('[data-review-case="training-gate-1"] [data-review-action]').click();await expect(board.locator('[data-review-case="training-gate-1"]')).toContainText('Черновик подготовлен');
 const future=await page.evaluate(()=>Date.now()+7*24*60*60*1000);
 await context.setOffline(true);
 try{
  await page.close();
  const restored=await context.newPage();restored.on('request',r=>{if(r.method()!=='GET'||/\/api\/(?:surveyor|leads)(?:[/?]|$)/.test(r.url()))writes.push(r.url())});
  await restored.clock.setFixedTime(new Date(future));await restored.goto(route,{waitUntil:'domcontentloaded'});
  const rh=restored.locator('#v2HomeScreen');await expect(rh).toBeVisible({timeout:20000});await expect(restored.locator('#loginView')).toBeHidden();
  await expect(restored.locator('#networkBadge')).toContainText('Офлайн');
  await rh.locator('.kd-v2-tile[data-v2-action="ads"]').click();
  const rb=restored.locator('[data-marketing-board]');await rb.locator('[data-marketing-tab="quality"]').click();
  await expect(rb.locator('[data-quality-counts]')).toContainText('Просроченные: 1');
  const rt=rb.locator('[data-quality-ticket]');await expect(rt).toHaveCount(1);await expect(rt).toContainText('Учебная проверка покрытия');await rt.locator('[data-quality-edit]').click();
  await rt.locator('[data-quality-resolution]').fill('Учебное устранение');await rt.locator('[data-quality-resolve]').click();await expect(rt).toContainText('Устранена');
  await expect(rb.locator('[data-quality-history] summary')).toHaveText('История · 4');
  await rb.locator('[data-marketing-tab="reviews"]').click();await expect(rb.locator('[data-review-case="training-gate-1"]')).toContainText('Черновик подготовлен');await expect(rb.locator('[data-review-case="training-gate-1"]')).toContainText('Отправка отключена');
  expect(writes).toEqual([]);
 }finally{await context.setOffline(false)}
});


test('phone single order lifecycle and assistant survive cold offline start after seven simulated days',async({page,context})=>{
 test.setTimeout(120000);
 const route='/kuznechny-dvorik-gates/kd-v2/',writes=[];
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
  expect(writes).toEqual([]);
 }finally{await context.setOffline(false)}
});


test('two similar orders have distinct stable labels across local boards',async({page})=>{
 test.setTimeout(120000);
 await page.goto('/kuznechny-dvorik-gates/kd-v2/');
 await expect(page.locator('#loginForm button[type=submit]')).toBeEnabled({timeout:20000});
 await page.locator('#loginInput').fill('admin');await page.locator('#passwordInput').fill('1234');await page.locator('#loginForm button[type=submit]').click();
 const home=page.locator('#v2HomeScreen');await expect(home).toBeVisible({timeout:20000});
 await home.locator('[data-v2-action="ruler"]').click();
 const ids=[];
 for(let i=0;i<2;i++){
  await home.locator('[data-v2-action="catalog"]').click();await home.locator('[data-v2-action="frames"]').click();await home.locator('[data-basket-add]').click();await home.locator('[data-basket-save]').click();
  const detail=page.locator('#surveyDetailsDialog');await expect(detail).toBeVisible();await detail.evaluate(d=>d.close());await page.locator('.nav-btn[data-screen="v2Home"]:visible').click();
  await home.locator('[data-v2-action="sales"]').click();const sales=page.locator('[data-sales-board]');await sales.locator('[data-sales-new]').click();await sales.locator('[data-sales-field="description"]').fill('Учебный каркас '+i);
  const select=sales.locator('[data-sales-field="surveyId"]');await expect(select.locator('option')).toHaveCount(i+2);const values=await select.locator('option').evaluateAll(es=>es.map(e=>e.value).filter(Boolean));const surveyId=values.find(v=>!ids.some(x=>x.surveyId===v));await select.selectOption(surveyId);
  await sales.locator('[data-sales-save]').click();const lead=sales.locator('[data-sales-record]').filter({hasText:'Учебный каркас '+i});await expect(lead).toHaveCount(1);const id=await lead.getAttribute('data-sales-record');await lead.locator('[data-sales-edit]').click();await sales.locator('[data-sales-create-order]').click();
  const order=page.locator('[data-order-board]');await expect(order.locator('[data-order-identity]')).toBeVisible();await order.getByText('Номер договора · не назначен',{exact:true}).click();await expect(order.locator('[data-order-save-number]')).toHaveCount(0);await expect(order.locator('[data-order-workflow]')).toHaveCount(0);await expect(order.locator('[data-order-numbering]')).toContainText('в рабочем пространстве собственника');
  await order.locator('[data-order-close]').click();await home.locator('[data-v2-action="workspace"]').click();await home.locator('.kd-v2-tile[data-v2-action="orders"]').click();await order.locator('[data-order-record="'+id+'"] [data-order-edit]').click();await expect(order.locator('[data-order-numbering]')).toHaveAttribute('open','');await expect(order.locator('[data-order-contract-date]')).toBeVisible();await order.locator('[data-order-contract-date]').fill('2026-12-01');await order.locator('[data-order-save-number]').click();await expect(order.locator('[data-order-status]')).toHaveText('Сохранено');await expect(order.locator('[data-order-identity]')).toContainText(i===0?'№001-КД26':'№002-КД26');if(i===1){await order.getByText('Номер договора · №002-КД26 · Изменить',{exact:true}).click();await order.locator('[data-order-contract-number]').fill('№001-КД26');await order.locator('[data-order-save-number]').click();await expect(order.locator('[data-order-status]')).toContainText('уже использован');await order.locator('[data-order-contract-number]').fill('№005-КД26');await order.locator('[data-order-save-number]').click();await expect(order.locator('[data-order-status]')).toHaveText('Сохранено');await expect(order.locator('[data-order-identity]')).toContainText('№005-КД26');}const label=(await order.locator('[data-order-identity]').innerText()).split(' · версия ')[0];ids.push({id,surveyId,label});await order.locator('[data-order-close]').click();if(i===0)await home.locator('[data-v2-action="workspace"]').click();
 }
 expect(ids[0].label).not.toBe(ids[1].label);
 for(const [action,board,rowAttr,close] of [['orders','order-board','order-record','order-close'],['factory','production-board','production-blocked-order','production-close'],['stock','stock-board','stock-demand-order','stock-close'],['truck','finance-board','delivery-order','finance-close']]){
  await home.locator('.kd-v2-tile[data-v2-action="'+action+'"]').click();const b=page.locator('[data-'+board+']');
  if(action==='factory'){await b.locator('[data-production-blocked-orders]>summary').click();}
  for(const {id,label} of ids)await expect(b.locator('[data-'+rowAttr+'="'+id+'"] [data-order-identity]')).toContainText(label);
  if(action==='truck'){await b.locator('[data-finance-tab="plans"]').click();for(const {id,label} of ids)await expect(b.locator('[data-finance-order="'+id+'"] [data-order-identity]')).toContainText(label)}
  await b.locator('[data-'+close+']').click();
 }
 await home.locator('.kd-v2-tile[data-v2-action="orders"]').click();const order=page.locator('[data-order-board]');const selected=ids[1];await order.locator('[data-order-record="'+selected.id+'"] [data-order-edit]').click();await expect(order.locator('[data-order-workflow]')).toHaveAttribute('data-order-workflow',selected.id);
 for(const [section,board,rowAttr,close] of [['production','production-board','production-blocked-order','production-close'],['stock','stock-board','stock-demand-order','stock-close'],['delivery','finance-board','delivery-order','finance-close'],['plans','finance-board','finance-order','finance-close']]){
  await order.locator('[data-order-open-section="'+section+'"]').click();const b=page.locator('[data-'+board+']');
  await expect(b.locator('[data-'+rowAttr+']')).toHaveCount(1);await expect(b.locator('[data-'+rowAttr+']')).toHaveAttribute('data-'+rowAttr,selected.id);
  await expect(b.locator('[data-'+rowAttr+'] [data-order-identity]')).toContainText(selected.label);
  await expect(b.locator('[data-production-create],[data-stock-tab="training"],[data-stock-tab="sheetTraining"],[data-finance-tab="economics"],[data-finance-tab="training"],[data-finance-period-sources]')).toHaveCount(0);
  if(section==='delivery'){await b.locator('[data-delivery-mode]').selectOption('pickup');await b.locator('[data-delivery-date]').fill('2099-12-30');await b.locator('[data-delivery-save]').click();await expect(b.locator('[data-finance-status]')).toHaveText('Сохранено');}
  await b.locator('[data-'+close+']').click();await expect(order.locator('[data-order-workflow]')).toHaveAttribute('data-order-workflow',selected.id);
 }
 await expect(order).toContainText('2099-12-30');await order.locator('[data-order-close]').click();
 await home.locator('.kd-v2-tile[data-v2-action="tasks"]').click();const assistant=page.locator('[data-assistant-board]');for(const {label} of ids)await expect(assistant.locator('[data-assistant-task]').filter({hasText:'Проверить допуск в производство'}).filter({hasText:label})).toHaveCount(1);
});


test('saved survey opens contextual lead without duplicate or repeated selection',async({page})=>{
 test.setTimeout(120000);
 await page.goto('/kuznechny-dvorik-gates/kd-v2/');
 await expect(page.locator('#loginForm button[type=submit]')).toBeEnabled({timeout:20000});
 await page.locator('#loginInput').fill('admin');await page.locator('#passwordInput').fill('1234');await page.locator('#loginForm button[type=submit]').click();
 const home=page.locator('#v2HomeScreen');await expect(home).toBeVisible({timeout:20000});await home.locator('[data-v2-action="ruler"]').click();
 await home.locator('[data-v2-action="catalog"]').click();await home.locator('[data-v2-action="frames"]').click();await home.locator('[data-basket-add]').click();await home.locator('[data-basket-save]').click();
 const detail=page.locator('#surveyDetailsDialog');await expect(detail).toBeVisible();await detail.locator('[data-survey-sales]').click();
 const sales=page.locator('[data-sales-board]');await expect(sales.locator('[data-sales-save]')).toBeVisible();await expect(detail).not.toBeVisible();
 const survey=sales.locator('[data-sales-field="surveyId"]'),client=sales.locator('[data-sales-field="clientId"]');const surveyId=await survey.inputValue();expect(surveyId).not.toBe('');await expect(survey).toBeDisabled();await expect(client).toBeDisabled();await expect(client).toHaveValue('');await expect(sales.locator('[data-sales-field="stage"]')).toHaveValue('measurement');
 await sales.locator('[data-sales-field="description"]').fill('QA контекстный замер');await sales.locator('[data-sales-save]').click();await expect(sales.locator('[data-sales-create-order]')).toBeVisible();await expect(sales.locator('[data-sales-field="surveyId"]')).toHaveValue(surveyId);
 await sales.locator('[data-sales-open-survey]').click();await expect(detail).toBeVisible();await expect(sales).not.toBeVisible();await detail.locator('[data-survey-sales]').click();await expect(sales.locator('[data-sales-create-order]')).toBeVisible();await expect(sales.locator('[data-sales-field="description"]')).toHaveValue('QA контекстный замер');await sales.locator('[data-sales-back]').click();await expect(sales.locator('[data-sales-record]')).toHaveCount(1);await expect(sales.locator('[data-sales-new]')).toHaveCount(0);
 await sales.locator('[data-sales-record] [data-sales-edit]').click();await sales.locator('[data-sales-create-order]').click();const order=page.locator('[data-order-board]');await expect(order.locator('[data-order-identity]')).toBeVisible();await expect(order.locator('[data-order-save-number]')).toHaveCount(0);
});


test('contextual lead creation across two browser tabs commits exactly one record',async({page,context})=>{
 test.setTimeout(90000);
 const route='/kuznechny-dvorik-gates/kd-v2/';
 await page.goto(route);
 const other=await context.newPage();await other.goto(route);
 const name=await page.evaluate(async()=>{
  const name='kd-context-race-'+crypto.randomUUID();
  const db=await new Promise((resolve,reject)=>{const req=indexedDB.open(name,1);req.onupgradeneeded=()=>{for(const n of ['meta','clients','surveys'])req.result.createObjectStore(n,{keyPath:n==='meta'?'key':'id'})};req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)});
  try{await new Promise((resolve,reject)=>{const tx=db.transaction(['clients','surveys'],'readwrite');tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);tx.objectStore('clients').put({id:'qa-client'});tx.objectStore('surveys').put({id:'qa-survey',clientId:'qa-client',createdBy:'qa-surveyor',status:'draft',configuration:{basketDraft:{version:1,items:[{id:'qa-item'}]}}})})}finally{db.close()}
  return name;
 });
 try{
  const save=(tab,id,actor)=>tab.evaluate(async({name,id,actor})=>{
   const {createLocalSalesStore}=await import('./v2-sales-store.js');
   const db=await new Promise((resolve,reject)=>{const req=indexedDB.open(name);req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)});
   try{const result=await createLocalSalesStore(db,actor,()=>true).save({id,expectedRevision:0,fromSurveyId:'qa-survey',now:'2026-11-29T17:51:00.000Z',patch:{clientId:'qa-client',surveyId:'qa-survey',stage:'measurement',description:'synthetic contextual race'}});return {ok:true,id:result.id}}
   catch(e){return {ok:false,error:e.message}}finally{db.close()}
  },{name,id,actor});
  const actor={id:'qa-surveyor',role:'surveyor'};
  const results=await Promise.all([save(page,'qa-lead-one',actor),save(other,'qa-lead-two',actor)]);
  expect(results.filter(x=>x.ok)).toHaveLength(1);
  expect(results.find(x=>!x.ok)?.error).toContain('уже существует');
  const outsider=await save(other,'qa-foreign',{id:'qa-other',role:'surveyor'});expect(outsider.ok).toBe(false);expect(outsider.error).toContain('Замер недоступен');
  const rows=await other.evaluate(async name=>{
   const {createLocalSalesStore}=await import('./v2-sales-store.js');const db=await new Promise((resolve,reject)=>{const req=indexedDB.open(name);req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)});
   try{return {owner:await createLocalSalesStore(db,{id:'qa-owner',role:'owner'},()=>true).list(),foreign:await createLocalSalesStore(db,{id:'qa-other',role:'surveyor'},()=>true).list()}}finally{db.close()}
  },name);
  expect(rows.owner).toHaveLength(1);expect(rows.owner[0].id).toBe(results.find(x=>x.ok).id);expect(rows.owner[0].revision).toBe(1);expect(rows.foreign).toHaveLength(0);
 }finally{await other.close();await page.evaluate(name=>new Promise((resolve,reject)=>{const req=indexedDB.deleteDatabase(name);req.onsuccess=resolve;req.onerror=()=>reject(req.error)}),name)}
});


test('identical survey resave preserves order payment plan and warns before losing edited number',async({page})=>{
 test.setTimeout(120000);
 await page.goto('/kuznechny-dvorik-gates/kd-v2/');
 await expect(page.locator('#loginForm button[type=submit]')).toBeEnabled({timeout:20000});
 await page.locator('#loginInput').fill('admin');await page.locator('#passwordInput').fill('1234');await page.locator('#loginForm button[type=submit]').click();
 const home=page.locator('#v2HomeScreen');await expect(home).toBeVisible({timeout:20000});await home.locator('[data-v2-action="ruler"]').click();
 await home.locator('[data-v2-action="catalog"]').click();await home.locator('[data-v2-action="frames"]').click();await home.locator('[data-basket-add]').click();await home.locator('[data-basket-save]').click();
 const detail=page.locator('#surveyDetailsDialog');await expect(detail).toBeVisible();await detail.locator('[data-survey-sales]').click();
 const sales=page.locator('[data-sales-board]');await expect(sales.locator('[data-sales-save]')).toBeVisible();
 const surveyId=await sales.locator('[data-sales-field="surveyId"]').inputValue();expect(surveyId).not.toBe('');
 await sales.locator('[data-sales-field="description"]').fill('QA unchanged survey');await sales.locator('[data-sales-save]').click();await sales.locator('[data-sales-create-order]').click();
 const order=page.locator('[data-order-board]');await expect(order.locator('[data-order-identity]')).toBeVisible();
 await order.locator('[data-order-add-payment]').click();await order.locator('[data-order-field="label"]').fill('Аванс');await order.locator('[data-order-field="amountKop"]').fill('50000');await order.locator('[data-order-save-payments]').click();await expect(order.locator('[data-order-status]')).toHaveText('Сохранено');
 const read=()=>page.evaluate(async id=>{
  const db=await new Promise((resolve,reject)=>{const req=indexedDB.open('kd-v2-phone-demo-v1');req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)});
  try{return await new Promise((resolve,reject)=>{const req=db.transaction('surveys').objectStore('surveys').get(id);req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)})}finally{db.close()}
 },surveyId);
 const before=await read();
 await order.locator('[data-order-close]').click();await home.locator('[data-v2-action="sales"]').click();await sales.locator('[data-sales-record] [data-sales-edit]').click();await sales.locator('[data-sales-open-survey]').click();
 await expect(detail).toBeVisible();await detail.locator('[data-restore-basket]').click();await home.locator('[data-basket-save]').click();await expect(detail).toBeVisible();
 expect(await read()).toEqual(before);
 await detail.locator('[data-survey-sales]').click();await sales.locator('[data-sales-create-order]').click();await expect(order.locator('[data-order-field="amountKop"]')).toHaveValue('50000');
 page.once('dialog',d=>d.accept());await order.locator('[data-order-refresh]').click();await expect(order.locator('[data-order-status]')).toHaveText('Сохранено');await expect(order.locator('[data-order-field="amountKop"]')).toHaveValue('50000');await expect(order.locator('[data-order-identity]')).toContainText('версия 1');
 await order.locator('[data-order-close]').click();await home.locator('[data-v2-action="workspace"]').click();await home.locator('.kd-v2-tile[data-v2-action="orders"]').click();await order.locator('[data-order-record] [data-order-edit]').click();
 await order.locator('[data-order-contract-number]').fill('№005-КД26');let warning='';page.once('dialog',d=>{warning=d.message();return d.dismiss()});await order.locator('[data-order-refresh]').click();expect(warning).toContain('номер договора');await expect(order.locator('[data-order-contract-number]')).toHaveValue('№005-КД26');await expect(order.locator('[data-order-field="amountKop"]')).toHaveValue('50000');
});


test('stale recovered survey basket cannot overwrite a newer saved version',async({page})=>{
 test.setTimeout(120000);
 await page.goto('/kuznechny-dvorik-gates/kd-v2/');
 await expect(page.locator('#loginForm button[type=submit]')).toBeEnabled({timeout:20000});
 await page.locator('#loginInput').fill('admin');await page.locator('#passwordInput').fill('1234');await page.locator('#loginForm button[type=submit]').click();
 const home=page.locator('#v2HomeScreen');await expect(home).toBeVisible({timeout:20000});await home.locator('[data-v2-action="ruler"]').click();
 await home.locator('[data-v2-action="catalog"]').click();await home.locator('[data-v2-action="frames"]').click();await home.locator('[data-basket-add]').click();await home.locator('[data-basket-save]').click();
 const detail=page.locator('#surveyDetailsDialog');await expect(detail).toBeVisible();await detail.locator('[data-restore-basket]').click();await expect(home.locator('[data-basket-save]')).toBeVisible();
 const saved=await page.evaluate(async()=>{
  const key=Object.keys(localStorage).find(k=>k.includes('kd-v2-basket-recovery-v2:'));const basket=JSON.parse(localStorage.getItem(key));const id='sv-basket-'+basket.id;
  const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('kd-v2-phone-demo-v1');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
  try{return await new Promise((resolve,reject)=>{const tx=db.transaction('surveys','readwrite'),store=tx.objectStore('surveys'),r=store.get(id);let result;tx.oncomplete=()=>resolve(result);tx.onabort=()=>reject(tx.error);r.onsuccess=()=>{const old=r.result;const updated={...old,updatedAt:new Date(Date.parse(old.updatedAt)+1000).toISOString(),note:'QA newer source'};result={id,base:basket.baseUpdatedAt,oldTimestamp:old.updatedAt,updated};store.put(updated)}})}finally{db.close()}
 });
 expect(saved.base).toBe(saved.oldTimestamp);
 await home.locator('[data-basket-save]').click();await expect(home).toContainText('Замер изменился или версия черновика неизвестна');await expect(detail).not.toBeVisible();
 const current=await page.evaluate(async id=>{
  const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('kd-v2-phone-demo-v1');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
  try{return await new Promise((resolve,reject)=>{const r=db.transaction('surveys').objectStore('surveys').get(id);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})}finally{db.close()}
 },saved.id);
 expect(current).toEqual(saved.updated);
 await expect(home.locator('[data-basket-save]')).toBeVisible();
 const recovered=await page.evaluate(()=>JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k=>k.includes('kd-v2-basket-recovery-v2:')))));
 expect(recovered.id).toBe(saved.id.slice('sv-basket-'.length));expect(recovered.baseUpdatedAt).toBe(saved.base);
});


test('metre inputs accept comma and dot and persist exact millimetres',async({page})=>{
 await page.goto('/kuznechny-dvorik-gates/kd-v2/');
 await expect(page.locator('#loginForm button[type=submit]')).toBeEnabled({timeout:20000});
 await page.locator('#loginInput').fill('zamer');await page.locator('#passwordInput').fill('1234');await page.locator('#loginForm button[type=submit]').click();
 const home=page.locator('#v2HomeScreen');await expect(home).toBeVisible({timeout:20000});
 await home.locator('[data-v2-action="catalog"]').click();await home.locator('[data-v2-action="frames"]').click();
 const w=home.locator('[data-swing-field="gateWidthMm"]'),h=home.locator('[data-swing-field="gateHeightMm"]');
 await expect(w).toHaveValue('3.4');await expect(w).toHaveAttribute('inputmode','decimal');await expect(w.locator('..')).toContainText('Проём ворот, м');
 await w.fill('3,651');await h.fill('1.8');await expect(home.locator('[data-swing-errors]')).toHaveText('');
 await w.fill('3.6519');await expect(home.locator('[data-swing-errors]')).not.toHaveText('');
 await w.fill('3,651');await home.locator('[data-basket-add]').click();await home.locator('[data-basket-save]').click();
 const detail=page.locator('#surveyDetailsDialog');await expect(detail).toBeVisible();
 const stored=await page.evaluate(async()=>{const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('kd-v2-phone-demo-v1');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});try{return await new Promise((resolve,reject)=>{const r=db.transaction('surveys').objectStore('surveys').getAll();r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})}finally{db.close()}});
 expect(stored).toHaveLength(1);expect(Number(stored[0].configuration.basketDraft.items[0].draft.gateWidthMm)).toBe(3651);
 await detail.locator('[data-restore-basket]').click();await home.locator('[data-basket-edit]').first().click();await expect(w).toHaveValue('3.651');
});


test('receiver rule survives saving in isolated phone editor and remains non-priceable',async({page})=>{
 test.setTimeout(90000);
 await page.goto('/kuznechny-dvorik-gates/kd-v2/');
 await expect(page.locator('#loginForm button[type=submit]')).toBeEnabled({timeout:20000});
 await page.locator('#loginInput').fill('zamer');await page.locator('#passwordInput').fill('1234');await page.locator('#loginForm button[type=submit]').click();
 const home=page.locator('#v2HomeScreen');await expect(home).toBeVisible({timeout:20000});
 await home.locator('[data-v2-action="catalog"]').click();await home.locator('[data-v2-action="frames"]').click();
 if(!await home.locator('[data-swing-advanced]').evaluate(el=>el.open))await home.locator('[data-swing-advanced]>summary').click();
 await home.locator('[data-swing-field="gapMode"]').selectOption('receiverV1');
 await expect(home.locator('[data-swing-live-leaf="1"]')).toHaveAttribute('data-width-mm','1665');
 await expect(home.locator('[data-swing-live-leaf="3"]')).toHaveAttribute('data-width-mm','940');
 await expect(home.locator('[data-swing-receiver-summary]')).toContainText('4 шт.');
 await home.locator('[data-swing-field="includeReceivers"]').uncheck();
 await expect(home.locator('[data-swing-receiver-summary]')).toContainText('Не входят');
 await expect(home.locator('[data-swing-live-leaf="1"]')).toHaveAttribute('data-width-mm','1690');
 await expect(home.locator('[data-swing-live-leaf="3"]')).toHaveAttribute('data-width-mm','990');
 await home.locator('[data-swing-field="includeRearClosure"]').uncheck();
 await expect(home.locator('[data-swing-rear-summary]')).toContainText('Не входит');
 await home.locator('[data-swing-field="hinges"]').check();
 await home.locator('[data-swing-field="profile"]').selectOption('60x40x2');
 await expect(home.locator('[data-swing-live-leaf="1"]')).toHaveAttribute('data-width-mm','1690');
 await expect(home.locator('[data-swing-live-leaf="3"]')).toHaveAttribute('data-width-mm','990');
 await home.locator('[data-swing-field="gateWidthMm"]').fill('3,651');
 await expect(home.locator('[data-swing-live-leaf="1"]')).toHaveAttribute('data-width-mm','1815.5');
 await home.locator('[data-basket-add]').click();await home.locator('[data-basket-save]').click();
 const dialog=page.locator('#surveyDetailsDialog');await expect(dialog).toBeVisible({timeout:20000});
 const stored=await page.evaluate(async()=>{const db=await new Promise((resolve,reject)=>{const q=indexedDB.open('kd-v2-phone-demo-v1');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});const rows=await new Promise((resolve,reject)=>{const q=db.transaction('surveys').objectStore('surveys').getAll();q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});db.close();return JSON.stringify(rows);});
 expect(stored).toContain('receiverV1');expect(stored).toContain('3651');expect(stored).toContain('"includeReceivers":false');expect(stored).toContain('"includeRearClosure":false');expect(stored).toContain('"hinges":true');
});


test('serial purpose selects compatible profiles and persists universal gate and wicket',async({page})=>{
 test.setTimeout(90000);
 await page.goto('/kuznechny-dvorik-gates/kd-v2/');
 await expect(page.locator('#loginForm button[type=submit]')).toBeEnabled({timeout:20000});
 await page.locator('#loginInput').fill('zamer');await page.locator('#passwordInput').fill('1234');await page.locator('#loginForm button[type=submit]').click();
 const home=page.locator('#v2HomeScreen');await expect(home).toBeVisible({timeout:20000});
 await home.locator('[data-v2-action="catalog"]').click();await home.locator('[data-v2-action="frames"]').click();
 if(!await home.locator('[data-swing-advanced]').evaluate(el=>el.open))await home.locator('[data-swing-advanced]>summary').click();
 await home.locator('[data-swing-field="gapMode"]').selectOption('serialConstructionV2');
 await home.locator('[data-swing-field="purpose"]').selectOption('chess');
 await expect(home.locator('[data-swing-field="profile"]')).toHaveValue('60x40x2');
 await expect(home.locator('[data-swing-field="profile"] option')).toHaveCount(1);
 await expect(home.locator('[data-swing-field="profile"] option[value="40x25x2"]')).toHaveCount(0);
 await expect(home.locator('[data-swing-plan]')).toContainText('Внутренняя рамка');
 await home.locator('[data-swing-field="purpose"]').selectOption('sheet');
 await expect(home.locator('[data-swing-field="profile"] option')).toHaveCount(2);
 await home.locator('[data-swing-field="profile"]').selectOption('40x25x2');
 await expect(home.locator('[data-swing-live-leaf="1"]')).toHaveAttribute('data-width-mm','1665');
 await home.locator('[data-swing-field="bolts"]').check();
 await expect(home.locator('[data-swing-plan]')).toContainText('Задний комплект (закрывашка включена)');
 await expect(home.locator('[data-swing-plan]')).not.toContainText('Задняя закрывашка · 40×20×2');
 const cutDetails=home.locator('[data-swing-live-details]');
 await cutDetails.locator(':scope > summary').click();
 await home.locator('[data-serial-cut-register]>summary').click();
 await expect(home.locator('[data-serial-rear-kit]')).toContainText('4,04 м всего');
 await expect(home.locator('[data-serial-cut-role="rear-closure"]')).toContainText(/4\s?040/);
 const innerStock=home.locator('[data-serial-inner-stock]');
 await expect(innerStock).toBeVisible();
 await expect(innerStock).toContainText('хлысты 6 м — 5 шт.');
 await expect(innerStock).toContainText('рез 0,057 м');
 await expect(innerStock).toContainText('остаток 4,063 м');
 await expect(innerStock).toContainText('не заказ поставщику');
 await expect(home.locator('[data-serial-cut-register]')).toContainText('НЕ ДЛЯ ПРОИЗВОДСТВА');
 expect(await home.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
 await cutDetails.locator(':scope > summary').click();
 await home.locator('[data-swing-field="purpose"]').selectOption('louver');
 await expect(home.locator('[data-serial-inner-stock]')).toHaveCount(0);
 await expect(home.locator('[data-swing-plan]')).not.toContainText('Внутренняя рамка');
 await home.locator('[data-swing-field="purpose"]').selectOption('universal');
 await expect(home.locator('[data-swing-field="profile"]')).toHaveValue('40x20x2');
 await expect(home.locator('[data-swing-field="profile"] option')).toHaveCount(1);
 await expect(home.locator('[data-swing-field="includeReceivers"]')).not.toBeVisible();
 await expect(home.locator('[data-swing-live-leaf="1"]')).toHaveAttribute('data-width-mm','1690');
 await expect(home.locator('[data-swing-live-leaf="3"]')).toHaveAttribute('data-width-mm','990');
 await home.locator('[data-swing-live-details]>summary').click();await expect(home.locator('[data-serial-bracing]')).toHaveCount(3);
 await home.locator('[data-serial-cut-register]>summary').click();
 await expect(home.locator('[data-serial-cut-role="brace-diagonal"]')).toHaveCount(3);
 await expect(home.locator('[data-serial-cut-register]')).toContainText('НЕ ДЛЯ ПРОИЗВОДСТВА');
 await expect(home.locator('[data-serial-cut-register]')).toContainText('по оси');
 await home.locator('[data-basket-add]').click();await home.locator('[data-basket-save]').click();
 const dialog=page.locator('#surveyDetailsDialog');await expect(dialog).toBeVisible({timeout:20000});
 const stored=await page.evaluate(async()=>{const db=await new Promise((resolve,reject)=>{const q=indexedDB.open('kd-v2-phone-demo-v1');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});const rows=await new Promise((resolve,reject)=>{const q=db.transaction('surveys').objectStore('surveys').getAll();q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});db.close();return JSON.stringify(rows);});
 expect(stored).toContain('serialConstructionV2');expect(stored).toContain('universal');expect(stored).toContain('40x20x2');expect(stored).toContain('"includeReceivers":false');
});


test('serial built-in wicket placement stays within one leaf and saves without a complete cut list',async({page})=>{
 test.setTimeout(90000);
 await page.goto('/kuznechny-dvorik-gates/kd-v2/');
 await expect(page.locator('#loginForm button[type=submit]')).toBeEnabled({timeout:20000});
 await page.locator('#loginInput').fill('zamer');await page.locator('#passwordInput').fill('1234');await page.locator('#loginForm button[type=submit]').click();
 const home=page.locator('#v2HomeScreen');await expect(home).toBeVisible({timeout:20000});
 await home.locator('[data-v2-action="catalog"]').click();await home.locator('[data-v2-action="frames"]').click();
 if(!await home.locator('[data-swing-advanced]').evaluate(el=>el.open))await home.locator('[data-swing-advanced]>summary').click();
 await home.locator('[data-swing-field="gapMode"]').selectOption('serialConstructionV2');
 await home.locator('[data-swing-field="wicketHeightMm"]').fill('1,6');
 await home.locator('[data-swing-field="wicketType"]').selectOption('builtIn');
 await home.locator('[data-swing-field="wicketSide"]').selectOption('right');
 await home.locator('[data-swing-field="wicketPositionMode"]').selectOption('manual');
 await home.locator('[data-swing-field="wicketOffsetMm"]').fill('0,15');
 await expect(home.locator('[data-swing-live-leaf]')).toHaveCount(2);
 await expect(home.locator('[data-swing-live-leaf="2"] [data-built-in-preview]')).toHaveCount(1);
 await expect(home.locator('[data-built-in-pending]')).toContainText('Материал всей конструкции не рассчитан');
 await home.locator('[data-swing-live-details]>summary').click();
 await expect(home.locator('[data-built-in-zone]')).toHaveAttribute('data-left-mm','515');
 await home.locator('[data-serial-cut-register]>summary').click();
 await expect(home.locator('[data-serial-cut-register]')).toContainText('НЕПОЛНАЯ');
 await home.locator('[data-basket-add]').click();await home.locator('[data-basket-save]').click();
 const dialog=page.locator('#surveyDetailsDialog');await expect(dialog).toBeVisible({timeout:20000});
 const stored=await page.evaluate(async()=>{const db=await new Promise((resolve,reject)=>{const q=indexedDB.open('kd-v2-phone-demo-v1');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});const rows=await new Promise((resolve,reject)=>{const q=db.transaction('surveys').objectStore('surveys').getAll();q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});db.close();return JSON.stringify(rows);});
 // Basket input deliberately preserves numeric strings as well as numbers.
 const saved=JSON.parse(stored);
 expect(saved).toHaveLength(1);
 const items=saved[0].configuration.basketDraft.items;
 expect(items).toHaveLength(1);
 expect(items[0].kind).toBe('frames');
 const draft=items[0].draft;
 expect(draft.wicketSide).toBe('right');
 expect(draft.wicketPositionMode).toBe('manual');
 expect(draft.wicketType).toBe('builtIn');
 expect([150,'150']).toContain(draft.wicketOffsetMm);
 await dialog.locator('[data-restore-basket]').click();
 await home.locator('[data-basket-edit]').first().click();
 await expect(home.locator('[data-swing-field="wicketSide"]')).toHaveValue('right');
 await expect(home.locator('[data-swing-field="wicketPositionMode"]')).toHaveValue('manual');
 await expect(home.locator('[data-swing-field="wicketOffsetMm"]')).toHaveValue('0.15');
 await expect(home.locator('[data-swing-live-leaf="2"] [data-built-in-preview]')).toHaveCount(1);
});


// QA-01: use actual element hit-testing, not Playwright's automatic scrolling
// to the CTA, which can hide the original fixed-nav overlap.
test('frame editor primary action stays above fixed navigation at phone and desktop widths',async({page})=>{
 test.setTimeout(90000);
 await page.goto('/kuznechny-dvorik-gates/kd-v2/');
 await expect(page.locator('#loginForm button[type=submit]')).toBeEnabled({timeout:20000});
 await page.locator('#loginInput').fill('zamer');await page.locator('#passwordInput').fill('1234');await page.locator('#loginForm button[type=submit]').click();
 const home=page.locator('#v2HomeScreen');await expect(home).toBeVisible({timeout:20000});
 await home.locator('[data-v2-action="catalog"]').click();await home.locator('[data-v2-action="frames"]').click();
 const add=home.locator('[data-basket-add]');
 for(const [width,height] of [[320,640],[390,844],[430,932],[768,1024],[1363,936]]){
  await page.setViewportSize({width,height});
  await expect.poll(()=>page.evaluate(()=>{
   const nav=document.querySelector('#mainView .bottom-nav');
   return Math.abs(parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--kd-v2-nav-height'))-Math.ceil(nav.getBoundingClientRect().height));
  })).toBe(0);
  // Check intermediate scrolling and the end of the editor. No automatic
  // scrolling of the CTA before verifying that its center receives the hit.
  for(const fraction of [0.25,0.65,1]){
   await page.evaluate(f=>{
    const sc=document.scrollingElement;sc.scrollTop=(sc.scrollHeight-sc.clientHeight)*f;
   },fraction);
   await expect.poll(()=>add.evaluate(button=>{
    const r=button.getBoundingClientRect(),nav=document.querySelector('#mainView .bottom-nav').getBoundingClientRect();
    const hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
    return r.top>=0&&r.bottom<=nav.top+1&&!!hit&&button.contains(hit);
   }),{message:'Unobstructed primary action at '+width+'px, scroll '+fraction}).toBe(true);
  }
 }
 await page.setViewportSize({width:390,height:844});
 await add.focus();await expect(add).toBeFocused();
 await expect.poll(()=>add.evaluate(button=>{
  const r=button.getBoundingClientRect(),nav=document.querySelector('#mainView .bottom-nav').getBoundingClientRect();
  return r.top>=0&&r.bottom<=nav.top+1;
 })).toBe(true);
 await add.press('Enter');
 await expect(home.locator('[data-basket-line]')).toHaveCount(1);
});


test('full height built-in wicket drawing shows three symbolic zones and the same 3D placement',async({page})=>{
 test.setTimeout(90000);
 await page.goto('/kuznechny-dvorik-gates/kd-v2/');
 await expect(page.locator('#loginForm button[type=submit]')).toBeEnabled({timeout:20000});
 await page.locator('#loginInput').fill('zamer');await page.locator('#passwordInput').fill('1234');await page.locator('#loginForm button[type=submit]').click();
 const home=page.locator('#v2HomeScreen');await expect(home).toBeVisible({timeout:20000});
 await home.locator('[data-v2-action="catalog"]').click();await home.locator('[data-v2-action="frames"]').click();
 if(!await home.locator('[data-swing-advanced]').evaluate(el=>el.open))await home.locator('[data-swing-advanced]>summary').click();
 await home.locator('[data-swing-field="gapMode"]').selectOption('serialConstructionV2');
 await home.locator('[data-swing-field="purpose"]').selectOption('chess');
 await home.locator('[data-swing-field="wicketType"]').selectOption('builtIn');
 await home.locator('[data-swing-field="wicketSide"]').selectOption('right');
 await home.locator('[data-swing-field="wicketPositionMode"]').selectOption('manual');
 await home.locator('[data-swing-field="wicketOffsetMm"]').fill('0,15');
 await home.locator('[data-swing-field="wicketHeightMm"]').fill('1,8');
 await expect(home.locator('[data-swing-live-leaf]')).toHaveCount(2);
 await home.locator('[data-swing-live-details]>summary').click();
 const diagram=home.locator('[data-built-in-topology]');
 await expect(diagram).toBeVisible();await expect(diagram).toHaveAttribute('data-leaf-index','2');
 await expect(diagram).toContainText('без масштаба');
 await expect(diagram.locator('[data-existing-boundary]')).toHaveCount(2);
 await expect(diagram.locator('[data-built-in-inner-zone]')).toHaveCount(3);
 await expect(diagram.locator('[data-independent-middle]')).toHaveCount(3);
 await expect(diagram.locator('[data-unknown-jamb]')).toHaveCount(2);
 await expect(home.locator('[data-built-in-zone]')).toHaveAttribute('data-left-mm','500');
 await home.locator('[data-swing-view="volume"]').click();
 const zone=home.locator('[data-swing-envelope-leaf="2"] [data-built-in-volume-zone]');
 await expect(zone).toBeVisible();await expect(zone).toHaveAttribute('data-left-mm','500');
 await expect(zone).toHaveAttribute('data-width-mm','1000');
 await expect(home.locator('[data-swing-envelope-leaf="1"] [data-built-in-volume-zone]')).toHaveCount(0);
 await home.locator('[data-swing-field="wicketHeightMm"]').fill('1,6');
 await expect(home.locator('[data-built-in-topology]')).toHaveCount(0);
});


test('built-in field errors identify the actual dimension and saved line describes placement',async({page})=>{
 test.setTimeout(90000);
 await page.goto('/kuznechny-dvorik-gates/kd-v2/');
 await expect(page.locator('#loginForm button[type=submit]')).toBeEnabled({timeout:20000});
 await page.locator('#loginInput').fill('zamer');await page.locator('#passwordInput').fill('1234');await page.locator('#loginForm button[type=submit]').click();
 const home=page.locator('#v2HomeScreen');await expect(home).toBeVisible({timeout:20000});
 await home.locator('[data-v2-action="catalog"]').click();await home.locator('[data-v2-action="frames"]').click();
 if(!await home.locator('[data-swing-advanced]').evaluate(el=>el.open))await home.locator('[data-swing-advanced]>summary').click();
 await home.locator('[data-swing-field="gapMode"]').selectOption('serialConstructionV2');
 await home.locator('[data-swing-field="purpose"]').selectOption('chess');
 await home.locator('[data-swing-field="wicketType"]').selectOption('builtIn');
 await home.locator('[data-swing-field="wicketSide"]').selectOption('right');
 await home.locator('[data-swing-field="wicketPositionMode"]').selectOption('manual');
 await home.locator('[data-swing-field="wicketOffsetMm"]').fill('0,15');
 const width=home.locator('[data-swing-field="wicketWidthMm"]'),height=home.locator('[data-swing-field="wicketHeightMm"]'),offset=home.locator('[data-swing-field="wicketOffsetMm"]');
 await width.fill('1,7');await expect(width).toHaveAttribute('aria-invalid','true');await expect(home.locator('[data-swing-field-error="wicketWidthMm"]')).toContainText('1,57 м');
 await width.fill('1');await expect(width).not.toHaveAttribute('aria-invalid','true');
 await height.fill('1,81');await expect(height).toHaveAttribute('aria-invalid','true');await expect(home.locator('[data-swing-field-error="wicketHeightMm"]')).toContainText('1,72 м');
 await height.fill('1,8');await expect(height).not.toHaveAttribute('aria-invalid','true');
 await offset.fill('0,7');await expect(offset).toHaveAttribute('aria-invalid','true');await expect(home.locator('[data-swing-field-error="wicketOffsetMm"]')).toContainText('0,04–0,61 м');
 await offset.fill('0,15');await expect(offset).not.toHaveAttribute('aria-invalid','true');
 await home.locator('[data-basket-add]').click();
 const line=home.locator('[data-basket-line]');await expect(line).toHaveCount(1);await expect(line).toContainText('встроенная калитка');await expect(line).toContainText('правая створка');await expect(line).toContainText('0,15 м');
});


test('centered ornament survives phone basket recovery and saved configuration without release',async({page})=>{
 test.setTimeout(90000);
 const route='/kuznechny-dvorik-gates/kd-v2/';
 const requests=[];page.on('request',r=>requests.push({method:r.method(),url:r.url()}));
 await page.goto(route);
 await expect(page.locator('#loginForm button[type=submit]')).toBeEnabled({timeout:20000});
 await page.locator('#loginInput').fill('zamer');await page.locator('#passwordInput').fill('1234');await page.locator('#loginForm button[type=submit]').click();
 const home=page.locator('#v2HomeScreen');await expect(home).toBeVisible({timeout:20000});
 await home.locator('[data-v2-action="catalog"]').click();await home.locator('[data-v2-action="artGates"]').click();
 const position=home.locator('[data-art-pattern-position]');
 await home.locator('[data-art-article="Арт.6"]').click();await expect(position).toHaveValue('standard');
 await position.selectOption('center-v1');
 await expect(home.locator('[data-art-calculate]')).toBeDisabled();
 await home.locator('[data-art-live-details]>summary').click();
 await expect(home.locator('[data-art-live-sheet]')).toContainText('По центру внутренней высоты у петель');
 await home.locator('[data-art-article="Арт.18"]').click();await expect(position).toHaveValue('standard');
 await position.selectOption('center-v1');await home.locator('[data-art-article="Арт.6"]').click();await expect(position).toHaveValue('standard');
 await position.selectOption('center-v1');await home.locator('[data-basket-add]').click();
 await expect(home.locator('[data-basket-line]')).toContainText('узор по центру');
 await home.locator('[data-basket-back]').click();await home.locator('[data-v2-action="artGates"]').click();
 await home.locator('[data-art-article="Арт.18"]').click();await expect(position).toHaveValue('standard');
 await position.selectOption('center-v1');await home.locator('[data-basket-add]').click();
 await expect(home.locator('[data-basket-line]')).toHaveCount(2);
 await home.locator('[data-basket-edit]').last().click();await expect(position).toHaveValue('center-v1');
 await page.reload();await expect(home).toBeVisible({timeout:20000});
 await home.locator('.kd-v2-start [data-v2-action="measure"]').click();
 await expect(home.locator('[data-basket-line]')).toHaveCount(2);
 await home.locator('[data-basket-resume-edit]').click();await expect(position).toHaveValue('center-v1');
 await home.locator('[data-basket-add]').click();await home.locator('[data-basket-save]').click();
 const detail=page.locator('#surveyDetailsDialog');await expect(detail).toBeVisible();
 await expect(detail.locator('[data-saved-basket-line]')).toHaveCount(2);
 await detail.getByText('Комплектация',{exact:true}).click();
 await expect(detail.locator('[data-proposal-quote]')).toBeDisabled();
 await expect(detail.locator('[data-proposal-status]')).toContainText('Выпуск КП и ТЗ заблокирован');
 const rows=await page.evaluate(async()=>{
  const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('kd-v2-phone-demo-v1');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
  try{return await new Promise((resolve,reject)=>{const r=db.transaction('surveys').objectStore('surveys').getAll();r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})}finally{db.close()}
 });
 expect(rows).toHaveLength(1);
 expect(rows[0].configuration.basketDraft.items.map(x=>[x.draft.article,x.draft.patternPosition])).toEqual([['Арт.6','center-v1'],['Арт.18','center-v1']]);
 await detail.locator('[data-restore-basket]').click();await home.locator('[data-basket-edit]').first().click();await expect(position).toHaveValue('center-v1');
 await position.selectOption('standard');await home.locator('[data-basket-add]').click();
 await expect(home.locator('[data-basket-line]').first()).not.toContainText('узор по центру');
 await expect(home.locator('[data-basket-line]').last()).toContainText('узор по центру');
 expect(requests.filter(r=>r.method!=='GET'||/\/api\/(?:surveyor|leads)(?:[/?]|$)/.test(r.url))).toEqual([]);
});
