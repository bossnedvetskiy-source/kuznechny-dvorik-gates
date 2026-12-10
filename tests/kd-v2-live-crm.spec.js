import {test,expect} from '@playwright/test';
const base='https://bossnedvetskiy-source.github.io/kuznechny-dvorik-gates/kd-v2/';
const expected='7fe02de35ff824fa9be167a24892a153decf8bc2';
test.use({viewport:{width:390,height:844},serviceWorkers:'block'});
test('published DEV: one CRM lead supplies marketing and assistant without false revenue or duplicates',async({page,request},testInfo)=>{
 test.setTimeout(120000);
 const marker=await request.get(base+'KD-V2-TEST.txt',{headers:{'Cache-Control':'no-cache'}});
 expect(marker.ok()).toBe(true);const markerText=await marker.text();expect(markerText).toContain('Source: '+expected);expect(markerText).toContain('no server API');
 // Verify the served build, not only the workflow log. Read-only public GETs.
 const [shell,app,sw]=await Promise.all(['index.html','app.js','sw.js'].map(name=>request.get(base+name,{headers:{'Cache-Control':'no-cache'}})));
 for(const response of [shell,app,sw])expect(response.ok()).toBe(true);
 expect(await shell.text()).toContain("connect-src 'none'");
 const appText=await app.text();
 expect(appText).toContain("const API_ENABLED = false;");
 expect(appText).toContain("const DB_NAME = 'kd-v2-phone-demo-v1';");
 expect(await sw.text()).toContain('kd-v2-phone-demo-shell-'+expected);
 console.log('LIVE ISOLATION: exact marker, no connect-src, API disabled, distinct DB and exact cache verified');

 await page.route('**/*',route=>{
  const req=route.request(),url=new URL(req.url());
  if(!['GET','HEAD'].includes(req.method())||url.origin!==new URL(base).origin||!url.pathname.startsWith('/kuznechny-dvorik-gates/'))return route.abort();
  return route.continue();
 });
 await page.goto(base);
 await expect(page.locator('#loginForm button[type=submit]')).toBeEnabled({timeout:20000});
 await page.locator('#loginInput').fill('admin');await page.locator('#passwordInput').fill('1234');await page.locator('#loginForm button[type=submit]').click();
 const home=page.locator('#v2HomeScreen');await expect(home).toBeVisible({timeout:20000});
 const crm=home.locator('[data-v2-action="sales"]');await expect(crm).toBeVisible();await page.screenshot({path:testInfo.outputPath('owner-crm-entry.png'),fullPage:true});
 await crm.click();const sales=page.locator('[data-sales-board]');await sales.locator('[data-sales-new]').click();
 const field=k=>sales.locator('[data-sales-field="'+k+'"]');
 await field('description').fill('QA Marketing synthetic');await field('source').fill('Авито');await field('nextContactDate').fill('2020-01-01');await field('nextAction').fill('Позвонить');
 await sales.locator('[data-sales-save]').click();
 const record=sales.locator('[data-sales-record]');await expect(record).toHaveCount(1);const id=await record.getAttribute('data-sales-record');expect(id).toBeTruthy();await expect(record).toContainText('QA Marketing synthetic');await expect(record.locator('[data-sales-contact-state]')).toHaveAttribute('data-sales-contact-state','overdue');await sales.locator('[data-sales-close]').click();
 await home.locator('.kd-v2-tile[data-v2-action="ads"]').click();const marketing=page.locator('[data-marketing-board]');
 await expect(marketing.locator('[data-marketing-totals]')).toHaveText('Обращения: 1 · Черновики заказов: 0');
 const row=marketing.locator('[data-marketing-source]');await expect(row).toHaveCount(1);await expect(row).toContainText('Авито');await expect(row).toContainText('Обращения: 1');await expect(marketing.locator('[data-marketing-unknown]')).toContainText('нет данных');
 await page.screenshot({path:testInfo.outputPath('source-report.png'),fullPage:true});await marketing.locator('[data-marketing-close]').click();
 await home.locator('.kd-v2-tile[data-v2-action="tasks"]').click();const assistant=page.locator('[data-assistant-board]');
 const task=assistant.locator('[data-assistant-task]');await expect(task).toHaveCount(1);await expect(task).toHaveAttribute('data-assistant-task','sales:contact:'+encodeURIComponent(id));await expect(task).toContainText('Позвонить');await expect(task).toContainText('2020-01-01');await task.locator('[data-assistant-open-source]').click();
 await expect(field('description')).toHaveValue('QA Marketing synthetic');await expect(field('source')).toHaveValue('Авито');await expect(field('nextContactDate')).toHaveValue('2020-01-01');await sales.locator('[data-sales-close]').click();
 await expect(assistant).toBeVisible();await assistant.locator('[data-assistant-tab="analytics"]').click();
 const leadMetric=assistant.locator('.kd-v2-card').filter({hasText:'Заявки (включая закрытые)'});await expect(leadMetric.locator('b')).toHaveText('1');
 for(const label of ['Фактическая выручка','Подтверждённая задолженность','Чистая прибыль'])await expect(assistant.locator('.kd-v2-card').filter({hasText:label}).locator('b')).toHaveText('Нет данных');
 await page.screenshot({path:testInfo.outputPath('analytics.png'),fullPage:true});await assistant.locator('[data-assistant-close]').click();
 await crm.click();await expect(record).toHaveCount(1);await expect(record).toHaveAttribute('data-sales-record',id);
 console.log('LIVE CRM AUDIT: exact '+expected+'; 1 lead; Avito 1; 0 orders; same overdue source; no duplicate; revenue/debt/profit unknown');
});


async function openPublishedRole(page,request,role,query=''){
 const marker=await request.get(base+'KD-V2-TEST.txt',{headers:{'Cache-Control':'no-cache'}});
 expect(marker.ok()).toBe(true);const body=await marker.text();expect(body).toContain('Source: '+expected);expect(body).toContain('no server API');
 await page.route('**/*',route=>{
  const req=route.request(),url=new URL(req.url());
  if(!['GET','HEAD'].includes(req.method())||url.origin!==new URL(base).origin||!url.pathname.startsWith('/kuznechny-dvorik-gates/'))return route.abort();
  return route.continue();
 });
 await page.goto(base+query);
 await expect(page.locator('#loginForm button[type=submit]')).toBeEnabled({timeout:20000});
 await page.locator('#loginInput').fill(role);await page.locator('#passwordInput').fill('1234');await page.locator('#loginForm button[type=submit]').click();
 const home=page.locator('#v2HomeScreen');await expect(home).toBeVisible({timeout:20000});return home;
}
test('published DEV: owner and all production training roles, finance advance and future report',async({page,request},testInfo)=>{
 test.setTimeout(180000);page.on('dialog',d=>d.accept());
 const home=await openPublishedRole(page,request,'admin');
 await home.locator('[data-v2-action="factory"]').click();
 const board=page.locator('[data-production-board]'),role=board.locator('[data-production-role]'),cards=board.locator('[data-production-task]');
 const card=k=>board.locator('[data-production-task="'+k+'"]'),action=(k,a)=>card(k).locator('[data-production-action="'+a+'"]');
 const create=async(s,keys)=>{
  await role.selectOption('owner');await board.locator('[data-production-scenario]').selectOption(s);
  await board.locator('[data-production-create]').click();await expect(cards).toHaveCount(keys.length);
  for(const k of keys){await expect(action(k,'assign')).toBeVisible();await action(k,'assign').click();await expect(card(k)).toHaveAttribute('data-production-state','assigned')}
 };
 const finish=async(k,who)=>{
  await role.selectOption(who);await expect(card(k)).toBeVisible();await expect(action(k,'start')).toBeEnabled();
  await action(k,'start').click();await expect(card(k)).toHaveAttribute('data-production-state','working');
  await action(k,'complete').click();await expect(card(k)).toHaveAttribute('data-production-state','completed');
  await expect(action(k,'accept')).toHaveCount(0);
  await role.selectOption('owner');if(k==='elements')await card(k).locator('[data-production-accepted-quantity]').fill('200');
  await action(k,'accept').click();await expect(card(k)).toHaveAttribute('data-production-state','accepted');
 };
 await create('painted',['welder','painter']);
 await expect(action('painter','start')).toBeDisabled();await role.selectOption('welder');await expect(cards).toHaveCount(1);await finish('welder','welder');
 await finish('painter','painter');
 await create('filledContractor',['swing','painter','sheather','contractor']);
 for(const [k,who] of [['swing','master'],['painter','painter'],['sheather','sheather'],['contractor','contractor']])await finish(k,who);
 for(const who of ['welder','painter','sheather','master','contractor']){
  await role.selectOption(who);
  const own=board.locator('[data-production-personal-settlement]');await expect(own).toBeVisible();await expect(own.locator('[data-personal-metric="totalAccruedKop"]')).toBeVisible();
  if(who==='contractor')await expect(own.locator('[data-personal-payroll-select]')).toHaveCount(0);
  await page.screenshot({path:testInfo.outputPath('role-'+who+'.png'),fullPage:true});
 }
 await create('masterBatch',['elements','truss','sliding','swing']);await role.selectOption('master');await expect(cards).toHaveCount(4);await expect(board.locator('[data-production-scenario]')).toHaveCount(0);
 await page.screenshot({path:testInfo.outputPath('master-four-operations.png'),fullPage:true});
 await role.selectOption('owner');await board.locator('[data-production-close]').click();
 await home.locator('.kd-v2-tile[data-v2-action="truck"]').click();
 const finance=page.locator('[data-finance-board]');await finance.locator('[data-finance-tab="payroll"]').click();
 const credit=finance.locator('[data-payroll-credit-form]');await expect(credit).toBeVisible();await credit.locator('summary').click();
 await credit.locator('[data-payroll-credit-payee]').selectOption('training-master');await credit.locator('[data-payroll-credit-amount]').fill('250');await credit.locator('[data-payroll-credit-submit]').click();
 await expect(finance.locator('[data-finance-status]')).toHaveText('Сохранено');const advance=finance.locator('[data-payroll-calendar-entry="advance"] [data-payroll-calendar-payee="training-master"]');
 const rub=n=>new Intl.NumberFormat('ru-RU',{style:'currency',currency:'RUB'}).format(n);
 await expect(advance.locator('[data-payroll-calendar-metric="cashAdvance"]')).toHaveText(rub(250));
 await page.screenshot({path:testInfo.outputPath('owner-payroll.png'),fullPage:true});
 await finance.locator('[data-finance-tab="plans"]').click();const period=finance.locator('[data-finance-period]');
 await period.locator('[data-finance-period-mode]').selectOption('year');await period.locator('[data-finance-period-year]').fill('2099');await period.locator('[data-finance-period-apply]').click();
 await expect(period.getByText('Будущий период: только планы, фактические данные ещё отсутствуют.')).toBeVisible();
 await expect(period.locator('[data-period-source-metric="profit"]')).toHaveText('Не определено');
 await page.screenshot({path:testInfo.outputPath('future-period.png'),fullPage:true});
 console.log('LIVE ROLE AUDIT: exact '+expected+'; owner, welder, painter, sheather, master, contractor; local advance; future report; all synthetic');
});
test('published DEV: surveyor entry, local saved measurement and owner controls absent',async({page,request},testInfo)=>{
 test.setTimeout(90000);const home=await openPublishedRole(page,request,'zamer');
 await expect(home.locator('[data-v2-action="workspace"]')).toHaveCount(0);await expect(home.locator('[data-v2-action="wallet"]')).toHaveCount(0);
 await page.locator('.kd-v2-nav[data-screen="surveys"]').click();await page.locator('#newSurveyBtn').click();await expect(page.locator('#surveyDialog')).toBeVisible();
 await page.locator('#saveSurveyBtn').click();await expect(page.locator('#surveyDetailsDialog')).toBeVisible();await expect(page.locator('[data-owner-detail-tab="finance"]')).toHaveCount(0);
 await page.screenshot({path:testInfo.outputPath('surveyor-local-measurement.png'),fullPage:true});console.log('LIVE SURVEYOR AUDIT: exact '+expected+'; owner controls absent; synthetic local measurement saved');
});

test('published DEV: explicit Art.6 reference, saved specification and changed dimensions',async({page,request},testInfo)=>{
 test.setTimeout(120000);
 const home=await openPublishedRole(page,request,'zamer','?artDemo=1');
 await home.locator('[data-v2-action="catalog"]').click();
 await home.locator('[data-v2-action="artGates"]').click();
 await home.locator('[data-art-article="Арт.6"]').click();
 await expect(home.locator('[data-art-reference-notice]')).toContainText('Не коммерческое предложение');
 await home.locator('[data-art-standard-kit]').click();
 await home.locator('[data-art-paint-color]').fill('чёрный');
 await home.locator('[data-sheet-spec-field="color"]').fill('шоколад');
 const button=home.locator('[data-art-calculate]'),result=home.locator('[data-art-result]');
 await button.click();await expect(result).toContainText('56 600');await expect(result).toContainText('Учебный эталон');
 await home.locator('[data-art-field="gateWidthMm"]').fill('3.8');
 await expect(result).toBeEmpty();await button.click();await expect(result).toContainText('61 300');
 await page.screenshot({path:testInfo.outputPath('art6-explicit-kit.png'),fullPage:true});
 await home.locator('[data-basket-add]').click();await home.locator('[data-basket-save]').click();
 const dialog=page.locator('#surveyDetailsDialog');
 await expect(dialog).toBeVisible();await dialog.getByText('Комплектация',{exact:true}).click();
 const proposal=dialog.locator('[data-basket-proposal]');
 await expect(proposal).toContainText('Профиль листа: С10');
 await expect(proposal).toContainText('Толщина листа: 0,5 мм');
 await expect(proposal).toContainText('Цвет листа: шоколад');
 await expect(proposal).toContainText('Стандартный комплект Excel');
 await proposal.locator('[data-proposal-quote]').click();
 await expect(proposal.locator('[data-proposal-price]')).toContainText('Учебный эталон: 61 300');
 await expect(dialog).toContainText('Итог сметы не рассчитан');
 await expect(dialog.locator('[data-owner-detail-tab="finance"]')).toHaveCount(0);
 await page.screenshot({path:testInfo.outputPath('art6-saved-reference.png'),fullPage:true});
 await dialog.locator('[data-restore-basket]').click();await home.locator('[data-basket-edit]').first().click();
 await expect(home.locator('[data-sheet-spec-field="color"]')).toHaveValue('шоколад');
 await home.locator('[data-art-field="gateWidthMm"]').fill('3.81');
 await home.locator('[data-basket-add]').click();await home.locator('[data-basket-save]').click();
 await expect(dialog).toBeVisible();await dialog.getByText('Комплектация',{exact:true}).click();
 await proposal.locator('[data-proposal-quote]').click();
 await expect(proposal.locator('[data-proposal-price]')).toContainText('нет учебного эталона');
 await expect(proposal.locator('[data-proposal-price]')).not.toContainText('61 300');
 console.log('LIVE ART6 AUDIT: exact '+expected+'; local saved explicit kit, reference recalculated, stale price cleared, no commercial total or owner controls');
});
