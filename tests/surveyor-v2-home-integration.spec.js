import {test,expect} from '@playwright/test';
test.use({viewport:{width:390,height:844}});

async function login(page,user,mode='v2'){
  await page.goto('/surveyor-app/index.html?ui='+mode);
  // Explicitly select dark for existing theme-switch regression scenarios.
  await page.evaluate(()=>{if(!localStorage.getItem('kd-v2-home-theme'))localStorage.setItem('kd-v2-home-theme','dark')});
  await expect(page.locator('#loginForm button[type="submit"]')).toBeEnabled({timeout:20000});
  await page.locator('#loginInput').fill(user);
  await page.locator('#passwordInput').fill('1234');
  await page.locator('#loginForm button[type="submit"]').click();
  await expect(page.locator('#mainView')).toBeVisible({timeout:20000});
}

test('owner local v2 home uses existing screens and no fabricated KPIs',async({page})=>{
  await login(page,'admin');
  const home=page.locator('#v2HomeScreen');
  await expect(home).toBeVisible();
  await expect(home.locator('.kd-v2-tile')).toHaveCount(12);
  await expect(home.locator('.kd-v2-grid.two strong')).toHaveText(['—','—','—','—']);
  await home.locator('[data-v2-action="clients"]').click();
  await expect(page.locator('#clientsScreen')).toBeVisible();
  await page.locator('.nav-btn[data-screen="v2Home"]').click();
  await home.locator('[data-v2-action="ruler"]').click();
  await expect(home.locator('h2')).toHaveText('КД ЗАМЕРЩИК');
  await home.locator('[data-v2-action="quick"]').click();
  await expect(page.locator('#ownerQuickScreen')).toBeVisible();
});

test('surveyor local v2 home retains legacy new survey through list, owner controls absent',async({page})=>{
  await login(page,'zamer');
  const home=page.locator('#v2HomeScreen');
  await expect(home).toBeVisible();
  await expect(home.locator('h2')).toHaveText('КД ЗАМЕРЩИК');
  await expect(home.locator('[data-v2-action="workspace"]')).toHaveCount(0);
  await expect(home.locator('[data-v2-action="wallet"]')).toHaveCount(0);
  await page.locator('.kd-v2-nav[data-screen="surveys"]').click();
  await page.locator('#newSurveyBtn').click();
  await expect(page.locator('#surveyDialog')).toBeVisible();
  await page.locator('#saveSurveyBtn').click();
  await expect(page.locator('#surveyDetailsDialog')).toBeVisible();
  await expect(page.locator('.v3-product-tile')).toHaveCount(4);
  await expect(page.locator('[data-owner-detail-tab="finance"]')).toHaveCount(0);
});

test('legacy remains default without preview opt-in',async({page})=>{
  await login(page,'zamer','legacy');
  await expect(page.locator('#surveysScreen')).toBeVisible();
  await expect(page.locator('#v2HomeScreen')).toHaveCount(0);
});

test('v2 unified navigation is role-aware and theme follows existing screens',async({page})=>{
  await login(page,'admin');
  const home=page.locator('#v2HomeScreen');
  await expect(home).toBeVisible();
  const nav=page.locator('#mainView .bottom-nav');
  await expect(nav.locator('button:visible')).toHaveCount(5);
  await expect(nav.locator('button:visible b')).toHaveText(['Главная','Заказы','Клиенты','Цех','Ещё']);
  await home.locator('[data-v2-action="theme"]').click();
  await expect(page.locator('html')).toHaveAttribute('data-kd-theme','light');
  await nav.locator('[data-screen="clients"]:visible').click();
  await expect(page.locator('#clientsScreen')).toBeVisible();
  await expect(nav.locator('[aria-current="page"]')).toHaveText('Клиенты');
  await expect(page.locator('#mainView')).toHaveCSS('background-color','rgb(243, 245, 248)');
  await nav.locator('[data-screen="v2Home"]').click();
  await home.locator('[data-v2-action="ruler"]').click();
  await expect(nav.locator('button:visible b')).toHaveText(['Главная','Расчёты','Клиенты','Ещё']);
  await nav.locator('[data-screen="surveys"]:visible').click();
  await expect(page.locator('#surveysScreen')).toBeVisible();
  await expect(nav.locator('[aria-current="page"]')).toHaveText('Расчёты');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
});

test('v2 compact survey card and forms follow both themes without losing fields',async({page})=>{
  await login(page,'zamer');
  const home=page.locator('#v2HomeScreen');
  await expect(home).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-kd-theme','dark');
  await page.locator('.kd-v2-nav[data-screen="surveys"]').click();
  await page.locator('#newSurveyBtn').click();
  await expect(page.locator('#surveyDialog .sheet')).toHaveCSS('background-color','rgb(22, 28, 37)');
  await page.locator('#surveyAddress').fill('Тестовый объект');
  await page.locator('#saveSurveyBtn').click();
  await expect(page.locator('#surveyDetailsDialog')).toBeVisible();
  await expect(page.locator('#surveyDetailsDialog .sheet')).toHaveCSS('background-color','rgb(22, 28, 37)');
  await expect(page.locator('.v3-product-tile')).toHaveCount(4);
  await expect(page.locator('.v3-product-tile').first()).toHaveCSS('min-height','86px');
  await page.locator('#closeDetailsBtn').click();
  await page.locator('.kd-v2-nav[data-screen="v2Home"]').click();
  await home.locator('[data-v2-action="theme"]').click();
  await page.locator('.kd-v2-nav[data-screen="surveys"]').click();
  await page.locator('.survey-card').first().click();
  await expect(page.locator('#surveyDetailsDialog .sheet')).toHaveCSS('background-color','rgb(243, 245, 248)');
  await expect(page.locator('#surveyDetailsContent')).toContainText('Тестовый объект');
  await expect(page.locator('.v3-product-tile')).toHaveCount(4);
  expect(await page.locator('#surveyDetailsDialog .sheet').evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
});

test('v2 catalogue separates forged gate and fence articles and preserves existing gate entry',async({page})=>{
  await login(page,'zamer');
  const home=page.locator('#v2HomeScreen');
  await expect(home).toBeVisible();
  await home.locator('[data-v2-action="catalog"]').click();
  await expect(home.locator('[data-v2-action="artGates"]')).toContainText('Кованые ворота Арт.');
  await expect(home.locator('[data-v2-action="artFences"]')).toContainText('Кованые заборы Арт.');
  await expect(home.locator('[data-v2-action="pickets"]')).toContainText('Евроштакетник');
  await home.locator('[data-v2-action="artFences"]').click();
  await expect(home.getByText('Артикул и цена требуют подтверждения. Площадь предварительная.',{exact:true})).toBeVisible();
  await expect(page.locator('#surveyDialog')).not.toBeVisible();
  await home.locator('[data-art-fence-back]').click();
  await home.locator('[data-v2-action="artGates"]').click();
  await home.locator('[role="status"] [data-v2-action="measure"]').click();
  await expect(page.locator('#surveyDialog')).toBeVisible();
  await page.locator('#saveSurveyBtn').click();
  await expect(page.locator('#surveyDetailsDialog [data-v3-calc="gates"]')).toBeVisible();
});

test('v2 catalogue keeps corrugated sheet fencing separate from pickets and forged sections',async({page})=>{
  await login(page,'zamer');
  const home=page.locator('#v2HomeScreen');
  await expect(home).toBeVisible();
  await home.locator('[data-v2-action="catalog"]').click();
  await expect(home.locator('[data-v2-action="profileFence"]')).toContainText('Забор из профнастила');
  await expect(home.locator('[data-v2-action="pickets"]')).toBeVisible();
  await expect(home.locator('[data-v2-action="artFences"]')).toBeVisible();
  await home.locator('[data-v2-action="profileFence"]').click();
  await expect(home.locator('[data-profile-plan]')).toContainText('Листы, шт.');
  await expect(page.locator('#surveyDialog')).not.toBeVisible();
});

test('v2 owner quick calculator shares theme and retains editable dimensions',async({page})=>{
  await login(page,'admin');
  const home=page.locator('#v2HomeScreen');
  await expect(home).toBeVisible();
  await home.locator('[data-v2-action="theme"]').click();
  await home.locator('[data-v2-action="ruler"]').click();
  await home.locator('[data-v2-action="quick"]').click();
  const quick=page.locator('#ownerQuickScreen');
  await expect(quick).toBeVisible();
  await expect(quick.locator('.ownerq-heading')).toHaveCSS('background-color','rgb(255, 255, 255)');
  await expect(quick.locator('[data-oq-field="width"]')).toBeEditable();
  await quick.locator('[data-oq-field="width"]').fill('4.2');
  await quick.locator('[data-oq-field="width"]').dispatchEvent('change');
  await expect(quick.locator('[data-oq-field="width"]')).toHaveValue('4.2');
  await expect(quick.locator('.ownerq-price')).toBeVisible();
});

test('downloadable static preview opens the v2 home in a local browser',async({page})=>{
  await page.goto('/kuznechny-dvorik-gates/surveyor-test/?ui=v2');
  await expect(page.locator('#loginForm button[type="submit"]')).toBeEnabled({timeout:20000});
  await page.locator('#loginInput').fill('zamer');
  await page.locator('#passwordInput').fill('1234');
  await page.locator('#loginForm button[type="submit"]').click();
  await expect(page.locator('#v2HomeScreen')).toBeVisible({timeout:20000});
  await expect(page.locator('#v2HomeScreen h2')).toHaveText('КД ЗАМЕРЩИК');
  await page.locator('[data-v2-action="catalog"]').click();
  await expect(page.locator('[data-v2-action="profileFence"]')).toBeVisible();
});

test('v2 test PWA reopens authenticated offline and retains a locally saved survey',async({page,context})=>{
  await page.goto('/kuznechny-dvorik-gates/surveyor-test/?ui=v2');
  await expect(page.locator('#loginForm button[type="submit"]')).toBeEnabled({timeout:20000});
  await page.locator('#loginInput').fill('zamer');
  await page.locator('#passwordInput').fill('1234');
  await page.locator('#loginForm button[type="submit"]').click();
  await expect(page.locator('#v2HomeScreen')).toBeVisible({timeout:20000});
  await expect.poll(()=>page.evaluate(async()=>Boolean((await navigator.serviceWorker.getRegistration('./'))?.active)),{timeout:20000}).toBe(true);
  await page.reload();
  await expect(page.locator('#v2HomeScreen')).toBeVisible({timeout:20000});
  await expect.poll(()=>page.evaluate(()=>Boolean(navigator.serviceWorker.controller)),{timeout:15000}).toBe(true);
  await expect.poll(()=>page.evaluate(async()=>Boolean(await caches.match(new URL('./v2-home.js',location.href).href))),{timeout:10000}).toBe(true);
  await context.setOffline(true);
  try {
    await page.reload({waitUntil:'domcontentloaded'});
    await expect(page.locator('#v2HomeScreen')).toBeVisible({timeout:20000});
    await expect(page.locator('#networkBadge')).toContainText('Офлайн');
    await page.locator('.kd-v2-nav[data-screen="surveys"]').click();
    await page.locator('#newSurveyBtn').click();
    await page.locator('#surveyAddress').fill('Тест офлайн v2');
    await page.locator('#saveSurveyBtn').click();
    await expect(page.locator('#surveyDetailsDialog')).toBeVisible();
    await expect(page.locator('#surveyDetailsContent')).toContainText('Тест офлайн v2');
    await page.locator('#closeDetailsBtn').click();
    await page.reload({waitUntil:'domcontentloaded'});
    await expect(page.locator('#v2HomeScreen')).toBeVisible({timeout:20000});
    await page.locator('.kd-v2-nav[data-screen="surveys"]').click();
    await expect(page.locator('.survey-card')).toContainText('Тест офлайн v2');
  } finally {await context.setOffline(false)}
});

test('v2 theme can be changed on existing screens without returning home',async({page})=>{
  await login(page,'zamer');
  const home=page.locator('#v2HomeScreen');
  await expect(home).toBeVisible();
  await expect(page.locator('#kdV2GlobalTheme')).toBeHidden();
  await home.locator('[data-v2-action="clients"]').click();
  await expect(page.locator('#clientsScreen')).toBeVisible();
  await page.getByRole('button',{name:'Включить светлую тему'}).click();
  await expect(page.locator('html')).toHaveAttribute('data-kd-theme','light');
  await expect(page.locator('#mainView')).toHaveCSS('background-color','rgb(243, 245, 248)');
  await expect(page.locator('#clientsScreen')).toBeVisible();
  await page.getByRole('button',{name:'Включить тёмную тему'}).click();
  await expect(page.locator('html')).toHaveAttribute('data-kd-theme','dark');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
  await page.locator('.kd-v2-nav[data-screen="v2Home"]').click();
  await expect(page.locator('#kdV2GlobalTheme')).toBeHidden();
});
test('v2 3D controls follow palette without replacing the drawing canvas',async({page})=>{
  test.setTimeout(90000);
  await page.goto('/kuznechny-dvorik-gates/surveyor-test/?ui=v2');
  await page.evaluate(()=>localStorage.setItem('kd-v2-home-theme','dark'));
  await expect(page.locator('#loginForm button[type="submit"]')).toBeEnabled({timeout:20000});
  await page.locator('#loginInput').fill('zamer');
  await page.locator('#passwordInput').fill('1234');
  await page.locator('#loginForm button[type="submit"]').click();
  await expect(page.locator('#v2HomeScreen')).toBeVisible({timeout:20000});
  await page.locator('[data-v2-action="threeD"]').click();
  await expect(page.locator('#threeDScreen')).toBeVisible();
  await expect(page.locator('#kd3dRoot [data-stats]')).toContainText('Пролётов',{timeout:20000});
  await expect(page.locator('#kd3dRoot .kd3d-top')).toHaveCSS('background-color','rgb(34, 44, 57)');
  await page.getByRole('button',{name:'Включить светлую тему'}).click();
  await expect(page.locator('#kd3dRoot .kd3d-top')).toHaveCSS('background-color','rgb(255, 255, 255)');
  await expect(page.locator('#threeDScreen')).toBeVisible();
  await expect(page.locator('#kd3dRoot [data-stats]')).toContainText('Пролётов');
});

test('v2 visual acceptance at 320, 390 and 1280 pixels with named controls',async({page},testInfo)=>{
  test.setTimeout(90000);
  await page.setViewportSize({width:320,height:740});
  await login(page,'admin');
  const home=page.locator('#v2HomeScreen');
  await expect(home).toBeVisible();
  for(const [width,height] of [[320,740],[390,844],[1280,900]]){
    await page.setViewportSize({width,height});
    for(const theme of ['dark','light']){
      if(await page.locator('html').getAttribute('data-kd-theme')!==theme)
        await home.getByRole('button',{name:'Переключить тему'}).click();
      await expect(page.locator('html')).toHaveAttribute('data-kd-theme',theme);
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
      const buttons=await home.locator('button:visible').evaluateAll(els=>els.map(e=>({name:(e.getAttribute('aria-label')||e.textContent||'').trim(),height:e.getBoundingClientRect().height})));
      expect(buttons.filter(b=>!b.name||b.height<44), 'Inadequate touch targets at '+width+'px / '+theme).toEqual([]);
      await page.screenshot({path:testInfo.outputPath('owner-'+width+'-'+theme+'.png'),fullPage:true,animations:'disabled'});
    }
  }
  await page.setViewportSize({width:320,height:740});
  await home.getByRole('button',{name:'Переключить рабочее пространство'}).click();
  await expect(home.locator('h2')).toHaveText('КД ЗАМЕРЩИК');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.screenshot({path:testInfo.outputPath('surveyor-320.png'),fullPage:true,animations:'disabled'});
  await home.locator('[data-v2-action="catalog"]').click();
  for(const id of ['artGates','artFences','profileFence','frames','sliding','pickets','canopy'])
    await expect(home.locator('[data-v2-action="'+id+'"]')).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.screenshot({path:testInfo.outputPath('catalog-320.png'),fullPage:true,animations:'disabled'});
});

test('v2 customer quick calculation uses existing sliding engine without creating a survey',async({page})=>{
  await login(page,'zamer');
  const home=page.locator('#v2HomeScreen');
  await expect(home).toBeVisible();
  await home.locator('[data-v2-action="quick"]').click();
  await home.locator('[data-v2-action="sliding"]').click();
  const editor=home.locator('.kd-product-editor');
  await expect(editor).toBeVisible();
  await expect(editor.locator('[data-product-field="widthMm"]')).toHaveValue('4');
  const original=await editor.locator('[data-product-total]').textContent();
  await expect(editor.locator('[data-product-total]')).toContainText('₽');
  await editor.locator('[data-product-field="widthMm"]').fill('4.2');
  await expect(editor.locator('[data-product-total]')).not.toHaveText(original);
  await expect(editor.locator('[data-product-sketch] small')).toContainText('Проём 4,2 м · рама 6 × 1,94 м · хвост 1,8 м');
  await home.getByRole('button',{name:'Переключить тему'}).click();
  await expect(editor.locator('[data-product-field="widthMm"]')).toHaveValue('4.2');
  await editor.locator('[data-product-field="widthMm"]').fill('0.499');
  await expect(editor.locator('[data-product-total]')).toHaveText('—');
  await expect(editor.locator('[data-product-errors]')).not.toHaveText('');
  await editor.locator('[data-product-field="widthMm"]').fill('4');
  await expect(editor.locator('[data-product-total]')).toHaveText(original);
  await expect(home.locator('[data-product-rows]')).not.toContainText(/Себестоимость|Прибыль|Зарплата/);
  await page.locator('.kd-v2-nav[data-screen="surveys"]').click();
  await expect(page.locator('#surveyList .survey-card')).toHaveCount(0);
});
test('millimetre adapter agrees with existing sliding price engine and rejects invalid input',async({page})=>{
  await page.goto('/surveyor-app/index.html?ui=v2');
  const comparisons=await page.evaluate(async()=>{
    const {slidingQuoteMm,SLIDING_DEFAULTS}=await import('/surveyor-app/v2-product-editor.js');
    const {calculateSlidingQuote}=await import('/surveyor-app/sliding-gates/pricing.js');
    const states=[{}, {widthMm:4200,paint:false,fill:false}, {frame:'vertical',picket:'double',widthMm:3600}, {builtInWicket:true,heightMm:1800}, {frame:'jalousie'}, {tail:'triangle',distance:15,discount:500}];
    return {matches:states.map(s=>{const q=slidingQuoteMm(s);return q.total!==null&&q.total===calculateSlidingQuote(q.configuration).total}),
      invalid:[slidingQuoteMm({widthMm:'',heightMm:1800}).total,slidingQuoteMm({widthMm:499}).total,slidingQuoteMm({widthMm:4000.5}).total,slidingQuoteMm({frame:'unknown'}).total],
      defaults:SLIDING_DEFAULTS.widthMm};
  });
  expect(comparisons.matches).toEqual([true,true,true,true,true,true]);
  expect(comparisons.invalid).toEqual([null,null,null,null]);
  expect(comparisons.defaults).toBe(4000);
});

test('v2 local quick draft survives reload, reset and explicit logout without creating orders',async({page})=>{
  test.setTimeout(90000);
  await login(page,'zamer');
  const home=page.locator('#v2HomeScreen');
  const open=async()=>{
    await expect(home).toBeVisible({timeout:20000});
    await home.locator('[data-v2-action="quick"]').click();
    await home.locator('[data-v2-action="sliding"]').click();
    await expect(home.locator('.kd-product-editor')).toBeVisible();
  };
  await open();
  const width=home.locator('[data-product-field="widthMm"]');
  await width.fill('4.1');
  await page.reload();
  await open();
  await expect(width).toHaveValue('4.1');
  page.once('dialog',dialog=>dialog.accept());
  await home.locator('[data-editor-clear]').click();
  await expect(width).toHaveValue('4');
  await width.fill('4.25');
  await page.locator('#profileBtn').click();
  await page.locator('#logoutBtn').click();
  await expect(page.locator('#loginView')).toBeVisible();
  expect(await page.evaluate(()=>Object.keys(sessionStorage).filter(k=>k.startsWith('kd-v2-sliding-draft-v1:')))).toEqual([]);
  await login(page,'zamer');
  await open();
  await expect(width).toHaveValue('4');
  await page.locator('.kd-v2-nav[data-screen="surveys"]').click();
  await expect(page.locator('#surveyList .survey-card')).toHaveCount(0);
});

test('quick quote explicitly creates one survey and saves a second variant into it',async({page})=>{
  test.setTimeout(90000);
  await login(page,'zamer');
  const home=page.locator('#v2HomeScreen');
  const open=async()=>{
    await expect(home).toBeVisible({timeout:20000});
    await home.locator('[data-v2-action="quick"]').click();
    await home.locator('[data-v2-action="sliding"]').click();
    await expect(home.locator('.kd-product-editor')).toBeVisible();
  };
  await open();
  await home.locator('[data-product-field="widthMm"]').fill('4.2');
  await home.locator('[data-product-field="paint"]').uncheck();
  await home.locator('[data-product-add]').click();
  await expect(home.locator('[data-product-target] option')).toHaveCount(1);
  await home.locator('[data-product-confirm]').click();
  await expect(page.locator('#surveyDetailsDialog')).toBeVisible();
  await expect(page.locator('.calculation-card')).toHaveCount(1);
  await page.locator('#closeDetailsBtn').click();
  await expect(page.locator('#surveyList .survey-card')).toHaveCount(1);
  await page.locator('.kd-v2-nav[data-screen="v2Home"]').click();
  await open();
  await home.locator('[data-product-field="widthMm"]').fill('4.3');
  await home.locator('[data-product-add]').click();
  await expect(home.locator('[data-product-target] option')).toHaveCount(2);
  await home.locator('[data-product-target]').selectOption({index:1});
  await home.locator('[data-product-confirm]').click();
  await expect(page.locator('#surveyDetailsDialog')).toBeVisible();
  await expect(page.locator('.calculation-card')).toHaveCount(2);
  const saved=await page.evaluate(async()=>{
    const db=await new Promise((resolve,reject)=>{const req=indexedDB.open('kd-surveyor-stage1');req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)});
    const rows=await new Promise((resolve,reject)=>{const req=db.transaction('surveys').objectStore('surveys').getAll();req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)});
    db.close();
    return rows.map(s=>({workTypes:s.workTypes,calculations:s.configuration.calculations}));
  });
  expect(saved).toHaveLength(1);
  expect(saved[0].workTypes).toEqual(['gates']);
  const [first,second]=saved[0].calculations;
  expect(first.payload.configuration.width).toBe(4.2);
  expect(first.payload.configuration.paint).toBe(false);
  expect(first.estimateRole).toBe('included');
  expect(second.payload.configuration.width).toBe(4.3);
  expect(second.estimateRole).toBe('alternative');
  expect(JSON.stringify(saved)).not.toMatch(/ownerCosts|wageRates|profit/);
});

test('v2 owner retains staff and estimate economy routes with correct labels',async({page})=>{
  await login(page,'admin');
  const home=page.locator('#v2HomeScreen');
  await expect(home).toBeVisible();
  await home.getByRole('button',{name:'Финансы',exact:true}).click();
  await expect(home.locator('.kd-v2-detail')).toContainText('Реальные оплаты и расходы не подтверждены');
  await home.locator('[data-v2-action="estimateEconomy"]').click();
  await expect(page.locator('#ownerScreen')).toBeVisible();
  await expect(page.locator('#screenTitle')).toHaveText('Расчётная экономика');
  await page.locator('.kd-v2-nav[data-screen="settings"]').click();
  await expect(page.locator('#settingsScreen')).toBeVisible();
  await expect(page.locator('#openTeamBtn')).toBeVisible();
  await page.locator('#openTeamBtn').click();
  await expect(page.locator('#teamScreen')).toBeVisible();
  await expect(page.locator('.kd-v2-nav[data-screen="settings"]')).toHaveAttribute('aria-current','page');
});
test('v2 navigation retains keyboard focus and surveyor has no staff controls',async({page})=>{
  await login(page,'zamer');
  await expect(page.locator('#v2HomeScreen')).toBeVisible();
  const clients=page.locator('.kd-v2-nav[data-screen="clients"]');
  await clients.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#clientsScreen')).toBeVisible();
  await expect(clients).toBeFocused();
  await page.locator('.kd-v2-nav[data-screen="settings"]').click();
  await expect(page.locator('#openTeamBtn')).toBeHidden();
});

test('v2 headings follow workspace and catalogue rather than duplicating the brand',async({page})=>{
  await login(page,'admin');
  const home=page.locator('#v2HomeScreen');
  await expect(home).toBeVisible();
  await expect(page.locator('#screenTitle')).toHaveText('Главная');
  await expect(page.locator('#mainView .topbar .eyebrow')).toHaveText('Тестовая версия · DEV');
  await home.locator('[data-v2-action="workspace"]').click();
  await expect(home.locator('h2')).toHaveText('КД ЗАМЕРЩИК');
  await home.locator('[data-v2-action="catalog"]').click();
  await expect(page.locator('#screenTitle')).toHaveText('Каталог изделий');
  // The forged-frame preset is a separate approved catalogue entry.
  // Keep the uniqueness invariant and verify the exact eight destinations.
  const entries=home.locator('.kd-v2-catalog-grid button');
  const ids=await entries.evaluateAll(els=>els.map(el=>el.dataset.v2Action));
  expect(ids.sort()).toEqual(['artFences','artFrames','artGates','canopy','frames','pickets','profileFence','sliding'].sort());
  const icons=await entries.locator('svg path').evaluateAll(els=>els.map(el=>el.getAttribute('d')));
  expect(icons).toHaveLength(8);
  expect(new Set(icons).size).toBe(8);
  await page.locator('.kd-v2-nav[data-screen="clients"]').click();
  await expect(page.locator('#mainView .topbar .eyebrow')).toHaveText('КД Замерщик · DEV');
  await expect(page.locator('#clientsScreen')).toBeVisible();
  await page.locator('.kd-v2-nav[data-screen="v2Home"]').click();
  await expect(page.locator('#screenTitle')).toHaveText('Главная');
});

test('phone home and catalogue avoid roadmap clutter and label unfinished modules',async({page})=>{
  await login(page,'zamer');
  const home=page.locator('#v2HomeScreen');
  await expect(home).toBeVisible();
  await expect(home.locator('[data-v2-action="calendar"]')).not.toContainText('Скоро');
  await home.locator('[data-v2-action="calendar"]').click();
  await expect(page.locator('[data-sales-board]')).toContainText('Нет контактов в выбранной группе');
  await page.locator('[data-sales-close]').click();
  await expect(home.locator('[data-v2-action="check"]')).not.toContainText('Скоро');
  await home.locator('[data-v2-action="check"]').click();
  await expect(page.locator('[data-order-board]')).toContainText('Договор и производство заблокированы');
  await page.locator('[data-order-close]').click();
  await home.locator('[data-v2-action="file"]').click();
  await expect(page.locator('[data-sales-board]')).toContainText('Нет связанных черновиков предложений');
  await page.locator('[data-sales-close]').click();
  await expect(home).not.toContainText('Тестовая оболочка');
  await home.locator('[data-v2-action="catalog"]').click();
  await expect(page.locator('#screenTitle')).toHaveText('Каталог изделий');
  await expect(home.locator('h3')).toHaveCount(0);
  await expect(home.locator('[data-v2-action="frames"]')).toContainText('Распашные');
  await expect(home.locator('.kd-v2-catalog-grid button')).toHaveCount(8);
  await expect(home.locator('[data-v2-action="catalogBack"]')).toHaveText('← Назад');
});

test('serial frame geometry uses clear openings, preserves sliding draft, never publishes unverified price',async({page})=>{
  await login(page,'zamer');
  const home=page.locator('#v2HomeScreen');
  await home.locator('[data-v2-action="catalog"]').click();
  await home.locator('[data-v2-action="frames"]').click();
  const plan=home.locator('[data-swing-plan]');
  await expect(plan).toContainText('1 670 × 1 800 мм');
  await expect(plan).toContainText('960 × 1 800 мм');
  await home.locator('[data-swing-field="hinges"]').check();
  await expect(plan).toContainText('Петли');
  await home.locator('[data-swing-field="product"]').selectOption('wicket');
  await expect(plan).not.toContainText('Створка ворот');
  await home.locator('[data-swing-field="wicketWidthMm"]').fill('0.02');
  await expect(home.locator('[data-swing-errors]')).not.toBeEmpty();
  await expect(plan).toBeEmpty();
  await home.locator('[data-swing-field="wicketWidthMm"]').fill('1.1');
  await expect(plan).toContainText('1 060 × 1 800 мм');
  await expect(home).toContainText('Цена — после утверждения тарифов');
  await expect(home.locator('[data-product-confirm]')).toHaveCount(0);
  await home.locator('[data-swing-back]').click();
  await home.locator('[data-v2-action="sliding"]').click();
  await expect(home.locator('[data-product-field="widthMm"]')).toHaveValue('4');
});

test('Excel geometry modes and three profiles preserve the source lengths and stock allocation',async({page})=>{
  await login(page,'zamer');
  const result=await page.evaluate(async()=>{
    const {simpleGateGeometry,simpleGateUnfilledQuote,packStock}=await import('./simple-gate-engine.js');
    const a=simpleGateGeometry(),b=simpleGateGeometry({profile:'40x40x2'}),c=simpleGateGeometry({profile:'40x25x2'}),d=simpleGateGeometry({gapMode:'sideClearance'});
    // Synthetic tariffs only: no business purchase prices or wages in the repository.
    const rates=Object.fromEntries(['mainPrice','innerPrice','stripPrice','hingePrice','lockPrice','paintPrice','cutDisc','grindDisc','wire','gas','rent','rearPrice','rearPaintArea','pins','mainPaintArea','innerPaintArea','hingePlate','wageGate','wageWicket','wageRound','frameMarkup'].map(k=>[k,1]));
    const quote=simpleGateUnfilledQuote({paint:false},rates);
    const painted=simpleGateUnfilledQuote({paint:true},rates);
    let invalid=false,missing=false,tooLong=false;
    try{simpleGateGeometry({wicketType:'builtIn',wicketWidthMm:2000})}catch{invalid=true}
    try{simpleGateUnfilledQuote({},null)}catch{missing=true}
    try{packStock([6001])}catch{tooLong=true}
    return {a,b,c,d,quote,painted,invalid,missing,tooLong};
  });
  const {a,b,c,d,quote,painted}=result;
  expect(a.leafWidthMm).toBe(1690);
  expect(a.wicketLeafWidthMm).toBe(990);
  expect(a.main.actualMm).toBeCloseTo(24940,6);
  expect(a.inner.actualMm).toBeCloseTo(27510,6);
  expect(a.main.count).toBe(5);
  expect(a.inner.count).toBe(6);
  expect(a.rearActualMm).toBe(4200);
  expect(a.rearPurchaseMm).toBe(6000);
  expect(b.main).toEqual(a.main);
  expect(b.inner).toEqual(a.inner);
  expect(c.inner.count).toBe(0);
  expect(c.main.actualMm).toBeCloseTo(30902.34449566787,6);
  expect(d.leafWidthMm).toBe(1670);
  expect(d.wicketLeafWidthMm).toBe(960);
  expect(quote.cost).toBeCloseTo(quote.bare,6);
  expect(painted.cost-quote.cost).toBeCloseTo(painted.paint,6);
  expect(painted.profit).toBeCloseTo(0,6);
  expect(result.invalid&&result.missing&&result.tooLong).toBe(true);
  const home=page.locator('#v2HomeScreen');
  await home.locator('[data-v2-action="catalog"]').click();
  await home.locator('[data-v2-action="frames"]').click();
  if(!await home.locator('[data-swing-advanced]').evaluate(el=>el.open))await home.locator('[data-swing-advanced]>summary').click();  await home.locator('[data-swing-field="profile"]').selectOption('60x40x2');
  if(!await home.locator('[data-swing-advanced]').evaluate(el=>el.open))await home.locator('[data-swing-advanced]>summary').click();  await home.locator('[data-swing-field="gapMode"]').selectOption('excel');
  await expect(home.locator('[data-swing-plan]')).toContainText('1 690 × 1 800 мм');
  await expect(home.locator('[data-swing-plan]')).toContainText('20×20×1.5');
  await expect(home.locator('[data-swing-plan]')).toContainText('6 хл.');
  await expect(home).toContainText('Цена — после утверждения тарифов');
});

test('workbook infill and extras preserve panel counts, shared reserves and rounding',async({page})=>{
  await login(page,'zamer');
  const result=await page.evaluate(async()=>{
    const {simpleGateFill,simpleGateExtras,simpleGateCompleteQuote}=await import('./simple-gate-engine.js');
    const fill=Object.fromEntries(['none','single','chess','horizontal','sheet'].map(t=>[t,simpleGateFill({fill:t})]));
    const built=simpleGateFill({fill:'sheet',wicketType:'builtIn'});
    const builtChess=simpleGateFill({fill:'chess',wicketType:'builtIn',wicketHeightMm:1600});
    const extras=[simpleGateExtras({postType:'80x80',link:true}),simpleGateExtras({postType:'80x80',wicketPosition:'separate'}),simpleGateExtras({postType:'80x80',wicketType:'builtIn',link:true}),simpleGateExtras({postType:'80x80',manualPosts:0})];
    const rates=Object.fromEntries(['mainPrice','innerPrice','stripPrice','hingePrice','lockPrice','paintPrice','cutDisc','grindDisc','wire','gas','rent','rearPrice','rearPaintArea','pins','mainPaintArea','innerPaintArea','hingePlate','wageGate','wageWicket','wageRound','frameMarkup'].map(k=>[k,1]));
    const q=simpleGateCompleteQuote({fill:'sheet',postType:'80x80',link:true,installation:'set'},rates,{sheetPrice:10,sheetScrewPrice:1,sheetGateLabor:2,sheetWicketLabor:3,fillMarkup:1.2},{post80x80:100,linkBase:500,installset:200});
    let rejected=0;for(const fn of [()=>simpleGateFill({profile:'40x40x2',fill:'chess'}),()=>simpleGateExtras({wicketType:'builtIn',installation:'set'}),()=>simpleGateExtras({manualPosts:2.5}),()=>simpleGateCompleteQuote({fill:'sheet'},rates,{}, {})])try{fn()}catch{rejected++}
    return {fill,built,builtChess,extras,q,rejected};
  });
  const {fill,built,builtChess,extras,q,rejected}=result;
  expect(fill.none.total.screws).toBe(0);
  expect(fill.single.total.front).toBe(29);
  expect(fill.single.total.back).toBe(0);
  expect(fill.single.total.picketMm).toBe(52200);
  expect(fill.single.total.screws).toBe(116);
  expect(fill.chess.total.front).toBe(26);
  expect(fill.chess.total.back).toBe(23);
  expect(fill.chess.total.spare).toBe(4);
  expect(fill.chess.total.picketMm).toBe(95400);
  expect(fill.chess.total.screws).toBe(196);
  expect(fill.horizontal.total.spare).toBe(8);
  expect(fill.horizontal.total.picketMm).toBe(102490);
  expect(fill.horizontal.total.screws).toBe(378);
  expect(fill.sheet.total.sheets).toBe(4);
  expect(fill.sheet.total.areaM2).toBeCloseTo(8.64,8);
  expect(fill.sheet.total.screws).toBe(72);
  expect(built.total.sheets).toBe(3);
  expect(built.total.areaM2).toBeCloseTo(6.48,8);
  expect(built.total.screws).toBe(54);
  expect(builtChess.panels).toHaveLength(5);
  expect(extras.map(x=>x.postCount)).toEqual([3,4,2,0]);
  expect(extras.map(x=>x.linkMm)).toEqual([4400,0,3400,0]);
  expect(q.fillEconomics.cost).toBeCloseTo(8.64*10+72+5,8);
  expect(q.total).toBe(q.productRetail+1000);
  expect(q.gateRetail+q.wicketRetail).toBe(q.productRetail);
  expect(q.extrasProfit).toBeNull();
  expect(q.netProfit).toBeNull();
  expect(rejected).toBe(4);
  const home=page.locator('#v2HomeScreen');
  await home.locator('[data-v2-action="catalog"]').click();
  await home.locator('[data-v2-action="frames"]').click();
  if(!await home.locator('[data-swing-advanced]').evaluate(el=>el.open))await home.locator('[data-swing-advanced]>summary').click();  await home.locator('[data-swing-field="gapMode"]').selectOption('excel');
  await home.locator('[data-swing-field="fill"]').selectOption('sheet');
  await home.locator('[data-swing-field="postType"]').selectOption('80x80');
  await home.locator('[data-swing-field="link"]').check();
  const plan=home.locator('[data-swing-fill-plan]');
  await expect(plan).toContainText('8,64');
  await expect(plan).toContainText('72');
  await expect(plan).toContainText('4400');
  if(!await home.locator('[data-swing-advanced]').evaluate(el=>el.open))await home.locator('[data-swing-advanced]>summary').click();  await home.locator('[data-swing-field="profile"]').selectOption('40x40x2');
  await home.locator('[data-swing-field="fill"]').selectOption('chess');
  await expect(home.locator('[data-swing-errors]')).toContainText('недопустимо');
  await expect(plan).toBeEmpty();
});

test('built-in swing wicket follows workbook dimensions and restores its own draft',async({page})=>{
  await login(page,'zamer');
  const home=page.locator('#v2HomeScreen');
  const open=async()=>{await home.locator('[data-v2-action="catalog"]').click();await home.locator('[data-v2-action="frames"]').click();};
  await open();
  if(!await home.locator('[data-swing-advanced]').evaluate(el=>el.open))await home.locator('[data-swing-advanced]>summary').click();  await home.locator('[data-swing-field="profile"]').selectOption('60x40x2');
  if(!await home.locator('[data-swing-advanced]').evaluate(el=>el.open))await home.locator('[data-swing-advanced]>summary').click();  await home.locator('[data-swing-field="gapMode"]').selectOption('excel');
  await home.locator('[data-swing-field="installation"]').selectOption('set');
  await home.locator('[data-swing-field="wicketType"]').selectOption('builtIn');
  await expect(home.locator('[data-swing-field="installation"]')).toHaveValue('none');
  await expect(home.locator('[data-swing-position]')).toBeHidden();
  expect(await home.locator('[data-swing-field="installation"] option[value="set"]').evaluate(option=>option.disabled&&option.hidden)).toBe(true);
  await home.locator('[data-swing-field="installation"]').selectOption('builtIn');
  await home.locator('[data-swing-field="postType"]').selectOption('80x80');
  await home.locator('[data-swing-field="link"]').check();
  await home.locator('[data-swing-field="fill"]').selectOption('sheet');
  const plan=home.locator('[data-swing-fill-plan]');
  await expect(plan).toContainText('6,48');
  await expect(plan).toContainText('54');
  await expect(plan).toContainText('3400');
  await expect(home.locator('[data-swing-plan]')).toContainText('Встроенная калитка');
  await expect(home.locator('[data-swing-sketch] svg')).toBeVisible();
  await home.locator('[data-swing-field="wicketWidthMm"]').fill('1.69');
  await expect(home.locator('[data-swing-errors]')).not.toBeEmpty();
  await expect(plan).toBeEmpty();
  await home.locator('[data-swing-field="wicketWidthMm"]').fill('0.9');
  await home.locator('[data-swing-field="wicketHeightMm"]').fill('1.9');
  await expect(home.locator('[data-swing-errors]')).not.toBeEmpty();
  await home.locator('[data-swing-field="wicketHeightMm"]').fill('1.6');
  await expect(home.locator('[data-swing-errors]')).toBeEmpty();
  await page.reload();
  await expect(home).toBeVisible({timeout:20000});
  await open();
  await expect(home.locator('[data-swing-field="wicketType"]')).toHaveValue('builtIn');
  await expect(home.locator('[data-swing-field="wicketWidthMm"]')).toHaveValue('0.9');
  await expect(home.locator('[data-swing-field="wicketHeightMm"]')).toHaveValue('1.6');
  await expect(home.locator('[data-swing-field="installation"]')).toHaveValue('builtIn');
  await expect(home.locator('[data-swing-field="fill"]')).toHaveValue('sheet');
  await home.locator('[data-swing-field="wicketType"]').selectOption('separate');
  await expect(home.locator('[data-swing-field="installation"]')).toHaveValue('none');
  await expect(home.locator('[data-swing-position]')).toBeVisible();
  await home.locator('[data-swing-back]').click();
  await home.locator('[data-v2-action="sliding"]').click();
  await expect(home.locator('[data-product-field="widthMm"]')).toHaveValue('4');
  await page.locator('#profileBtn').click();
  await page.locator('#logoutBtn').click();
  await expect(page.locator('#loginView')).toBeVisible();
  expect(await page.evaluate(()=>Object.keys(sessionStorage).filter(k=>k.startsWith('kd-v2-swing-draft-v1:')))).toEqual([]);
});

test('synthetic swing quotes separate owner economics and save only an allowlisted test snapshot',async({page})=>{
  await login(page,'zamer','v2&swingDemo=1');
  const home=page.locator('#v2HomeScreen');
  const result=await page.evaluate(async()=>{
    const {makeSwingDemoQuote,buildSwingCalculation}=await import('./simple-gate-quote.js');
    const input={widthMm:3400,heightMm:1800,wicketWidthMm:1000,wicketHeightMm:1800,profile:'60x40x2',wicketType:'separate',gapMode:'excel',fill:'sheet',postType:'none',wicketPosition:'adjacent',installation:'none',paint:true,link:false,manualPosts:null,privateRate:123456};
    const owner=makeSwingDemoQuote(input,'owner'),surveyor=makeSwingDemoQuote(input,'surveyor');
    const item=buildSwingCalculation({...owner,customer:{...owner.customer,configuration:{...owner.customer.configuration,secret:999},prices:{...owner.customer.prices,wage:999}}},'test');
    let rejected=false;try{buildSwingCalculation({...surveyor,customer:{...surveyor.customer,prices:{...surveyor.customer.prices,total:1}}},'bad')}catch{rejected=true}
    return {owner,surveyor,item,rejected};
  });
  expect(result.owner.owner.productCost).toBeGreaterThan(0);
  expect(result.surveyor.owner).toBeUndefined();
  expect(result.owner.customer).toEqual(result.surveyor.customer);
  expect(result.item.payload.test).toBe(true);
  expect(result.item.payload.configuration.secret).toBeUndefined();
  expect(result.item.payload.configuration.privateRate).toBeUndefined();
  expect(result.item.payload.prices.wage).toBeUndefined();
  expect(result.rejected).toBe(true);
  await home.locator('[data-v2-action="catalog"]').click();
  await home.locator('[data-v2-action="frames"]').click();
  await home.locator('[data-swing-demo-quote]').click();
  await expect(home.locator('[data-swing-demo-result]')).toContainText('Условная цена:');
  await expect(home.locator('[data-swing-demo-result]')).not.toContainText('Себестоимость');
  await home.locator('[data-swing-field="gateWidthMm"]').fill('3.5');
  await expect(home.locator('[data-swing-demo-save]')).toBeHidden();
  await home.locator('[data-swing-demo-quote]').click();
  await home.locator('[data-swing-demo-save]').click();
  const dialog=page.locator('#surveyDetailsDialog');
  await expect(dialog).toBeVisible({timeout:20000});
  await expect(dialog.locator('.calculation-card')).toHaveCount(1);
  await expect(dialog.locator('.calculation-card')).toContainText('Тест ·');
  await expect(dialog.locator('.calculation-card')).toContainText('3500 × 1800 мм');
  await expect(dialog.locator('.calculation-card [data-show-calculation]')).toHaveCount(0);
  await expect(dialog.locator('[data-v3-preview]')).toHaveCount(0);
  await expect(dialog.locator('[data-complete-survey]')).toHaveCount(0);
  await expect(dialog.locator('[data-v3-calc]')).toHaveCount(0);
  await expect(dialog.locator('[data-add-calculation]')).toHaveCount(0);
  await expect(dialog.locator('[data-edit-survey-data]')).toHaveCount(0);
  await expect(dialog).toContainText('Не заказ и не коммерческое предложение.');

  const snapshot=await page.evaluate(async()=>{
    const db=await new Promise((resolve,reject)=>{const req=indexedDB.open('kd-surveyor-stage1');req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)});
    const surveys=await new Promise((resolve,reject)=>{const req=db.transaction('surveys').objectStore('surveys').getAll();req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)});
    db.close();
    const survey=surveys.find(s=>s.configuration?.calculations?.some(c=>c.type==='simpleSwing'));
    return {...survey.configuration.calculations.find(c=>c.type==='simpleSwing'),testOnly:survey.configuration.testOnly};
  });
  expect(snapshot.payload.test).toBe(true);
  expect(snapshot.testOnly).toBe(true);
  expect(snapshot.payload.tariffRevision).toBe('synthetic-preview-v1');
  expect(snapshot.payload.configuration.widthMm).toBe(3500);
  expect(snapshot.payload.prices.wage).toBeUndefined();
  expect(snapshot.owner).toBeUndefined();
});

test('sliding materials and built-in wicket variants agree with existing engine and persist customer-only quote',async({page})=>{
  await login(page,'zamer');
  const result=await page.evaluate(async()=>{
    const {slidingQuoteMm,slidingMaterialSummary,buildSlidingCalculation}=await import('./v2-product-editor.js');
    const {calculateSlidingQuote}=await import('./sliding-gates/pricing.js');
    const {basketMaterialQuantities}=await import('./v2-material-quantities.js');
    const {preliminaryOrderDemand}=await import('./v2-stock-training.js');
    const {purchaseScenarioCost}=await import('./v2-scenario-pricing.js');
    const materialReference=(draft,m)=>{
      const item={id:'sliding',kind:'sliding',draft},line=basketMaterialQuantities([item]).lines[0];
      const byKey=new Map(line.rows.map(r=>[r.key,r]));
      const expected=[['sliding-frame60',m.tube60,null],...(m.tube20>0?[['sliding-frame20',m.tube20,null]]:[]),['sliding-beam',null,m.beamMm/1000],...(m.wicket?[['sliding-wicket60',m.wicket.tube60,null],...(m.wicket.tube20>0?[['sliding-wicket20',m.wicket.tube20,null]]:[]),['sliding-wicket-hinges',m.wicket.hinges,null],['sliding-wicket-lock',m.wicket.locks,null]]:[])];
      const stock=preliminaryOrderDemand([{id:'sliding-test',configurationRevision:1,source:{items:[item]}}],{id:'owner-test',role:'owner'})[0];
      return !line.complete&&line.missing.length>0&&line.rows.length===expected.length&&line.rows.every(r=>r.referenceOnly&&purchaseScenarioCost(r,100)===null)&&expected.every(([k,used,buy])=>byKey.get(k)?.used===used&&byKey.get(k)?.buy===buy)&&stock.lines[0].rows.length===0&&!stock.canPurchase&&!stock.canIssue;
    };
    const rows=[];
    for(const frame of ['prof','vertical','horizontal','jalousie'])for(const tail of ['square','triangle'])for(const widthMm of [3600,4500,5000])for(const paint of [true,false]){
      const q=slidingQuoteMm({frame,tail,widthMm,paint,fill:frame!=='jalousie'});
      const m=slidingMaterialSummary(q);
      rows.push(q.total!==null&&q.total===calculateSlidingQuote(q.configuration).total&&m.fullMm===Math.round(q.geometry.full*1000)&&m.stock60===Math.ceil(q.geometry.tube60/6)&&m.stock20===Math.ceil(q.geometry.tube20/6)&&materialReference({frame,tail,widthMm,paint,fill:frame!=='jalousie'},m));
    }
    const base={builtInWicket:true,heightMm:1800,builtInWidthMm:1000};
    const variants=['prof','vertical','horizontal'].flatMap(frame=>['center','left','right'].map(builtInMode=>{
      const q=slidingQuoteMm({...base,frame,builtInMode,builtInOffsetMm:200});
      const m=slidingMaterialSummary(q);
      return {price:q.rows[0][1],left:m.wicket.leftMm,right:m.wicket.rightMm,hinges:m.wicket.hinges,locks:m.wicket.locks,materialReference:materialReference({...base,frame,builtInMode,builtInOffsetMm:200},m)};
    }));
    const invalid=[{auto:true},{frame:'jalousie'},{centerPost:'yes'},{builtInWidthMm:1300},{builtInMode:'left',builtInOffsetMm:0}].map(s=>slidingQuoteMm({...base,...s}).total);
    return {rows,variants,invalid,snapshot:buildSlidingCalculation({...base,builtInMode:'right',builtInOffsetMm:200},'test')};
  });
  expect(result.rows).toHaveLength(48);
  expect(result.rows.every(Boolean)).toBe(true);
  expect(result.variants).toHaveLength(9);
  for(const v of result.variants){expect(v.price).toBe(13000);expect(v.left+v.right).toBe(3000);expect(v.hinges).toBe(2);expect(v.locks).toBe(1);expect(v.materialReference).toBe(true)}
  expect(result.invalid).toEqual([null,null,null,null,null]);
  expect(result.snapshot.payload.configuration.builtInThreshold).toBe('step-over');
  expect(result.snapshot.payload.configuration.builtInOffset).toBe(.2);
  const home=page.locator('#v2HomeScreen');
  await home.locator('[data-v2-action="quick"]').click();
  await home.locator('[data-v2-action="sliding"]').click();
  await home.locator('[data-product-field="heightMm"]').fill('1.8');
  await home.locator('[data-product-field="builtInWicket"]').check();
  await expect(home.locator('[data-product-field="builtInOffsetMm"]')).toBeHidden();
  await home.locator('[data-product-field="builtInMode"]').selectOption('right');
  await home.locator('[data-product-field="builtInOffsetMm"]').fill('0.2');
  await expect(home.locator('[data-product-materials]')).toContainText('Калитка: петли, шт');
  await home.locator('[data-product-field="auto"]').check();
  await expect(home.locator('[data-product-add]')).toBeDisabled();
  await home.locator('[data-product-field="auto"]').uncheck();
  await home.locator('[data-product-add]').click();
  await home.locator('[data-product-confirm]').click();
  await expect(page.locator('#surveyDetailsDialog')).toBeVisible();
  await expect(page.locator('.calculation-card')).toContainText('Встроенная калитка 1 м · справа');
});

test('forged catalogue uses 38 active articles and original photos without treating fallback prices as quotes',async({page})=>{
  await login(page,'zamer');
  const home=page.locator('#v2HomeScreen');
  await home.locator('[data-v2-action="catalog"]').click();
  await home.locator('[data-v2-action="artGates"]').click();
  await expect(home.locator('[data-art-article]')).toHaveCount(38);
  await expect(home.locator('[data-art-article="Арт.39"],[data-art-article="Арт.40"]')).toHaveCount(0);
  await expect(home.locator('[data-art-article="Арт.6"]')).toContainText('56 600');
  const picture=home.locator('[data-art-article="Арт.6"] img');
  await expect.poll(()=>picture.evaluate(el=>el.complete&&el.naturalWidth>0)).toBe(true);
  await home.locator('[data-art-search]').fill('17C');
  await expect(home.locator('[data-art-article]')).toHaveCount(1);
  await home.locator('[data-art-article="Арт.17С"]').click();
  await expect(home.locator('[data-art-selection] img')).toHaveCount(3);
  await expect(home.locator('[data-art-price]')).toContainText('90 000');
  await expect(home.locator('[data-art-price]')).toContainText('не подтверждена');
  await home.locator('[data-art-field="gateWidthMm"]').fill('3.8');
  await expect(home.locator('[data-art-price]')).toContainText('Цена не подставляется');
  await home.locator('[data-art-field="gateWidthMm"]').fill('0');
  await expect(home.locator('[data-art-price]')).toContainText('Проверьте размеры');
  await home.locator('[data-art-field="gateWidthMm"]').fill('3.4');
  await expect(home.locator('[data-art-price]')).toContainText('90 000');
  await home.locator('[data-art-back]').click();
  await home.locator('[data-v2-action="artGates"]').click();
  await expect(home.locator('[data-art-selection]')).toContainText('Арт.17С');
  await expect(page.locator('#surveyDialog')).not.toBeVisible();
  const check=await page.evaluate(async()=>{
    const {ART_GATE_CATALOG,artGateSnapshot}=await import('./v2-art-gates.js');
    const q=artGateSnapshot('Арт.6',{gateWidthMm:3800});
    let rejected=false;try{artGateSnapshot('Арт.40')}catch{rejected=true}
    return {unique:new Set(ART_GATE_CATALOG.map(x=>x.article)).size,reference:q.referenceRub,verified:q.verified,rejected};
  });
  expect(check).toEqual({unique:38,reference:null,verified:false,rejected:true});
});

test('forged quote contract validates server amounts, options and changed dimensions without private fields',async({page})=>{
  await login(page,'zamer');
  const result=await page.evaluate(async()=>{
    const {artGateRequest,artGateVerifiedQuote,buildArtGateCalculation}=await import('./v2-art-gates.js');
    const request=artGateRequest('Арт.6',{gateWidthMm:3800},{installation:true,posts:true});
    const {article,...configuration}=request;
    const response={quote:{version:1,kind:'artGate',article,configuration:{...configuration,secret:1},prices:{product:61300,installation:8000,posts:25000,total:94300,privateCost:1},deliveryPending:true,tariffRevision:'a'.repeat(64),calculatedAt:'2026-09-01T00:00:00Z',owner:{cost:1}}};
    const q=artGateVerifiedQuote(request,response),snapshot=buildArtGateCalculation(request,response,'fixture');
    let rejected=0;
    for(const modify of [q=>({...q,article:'Арт.18'}),q=>({...q,configuration:{...q.configuration,gateWidthMm:3400}}),q=>({...q,prices:{...q.prices,total:1}}),q=>({...q,deliveryPending:false})]){
      try{artGateVerifiedQuote(request,{quote:modify(response.quote)})}catch{rejected++}
    }
    return {q,snapshot,rejected};
  });
  expect(result.q.prices.total).toBe(94300);
  expect(result.snapshot.payload.deliveryPending).toBe(true);
  expect(result.snapshot.payload.configuration.gateWidthMm).toBe(3800);
  expect(result.rejected).toBe(4);
  expect(JSON.stringify(result.snapshot)).not.toMatch(/privateCost|secret|owner/);
  const home=page.locator('#v2HomeScreen');
  await home.locator('[data-v2-action="catalog"]').click();
  await home.locator('[data-v2-action="artGates"]').click();
  await home.locator('[data-art-article="Арт.6"]').click();
  await home.locator('[data-art-option="installation"]').check();
  await home.locator('[data-art-option="posts"]').check();
  await expect(home.locator('[data-art-calculate]')).toBeDisabled();
  await expect(home.locator('[data-art-calculate]')).toContainText('Сервер расчёта не подключён');
  await home.locator('[data-art-back]').click();
  await home.locator('[data-v2-action="artGates"]').click();
  await expect(home.locator('[data-art-option="installation"]')).toBeChecked();
  await expect(home.locator('[data-art-option="posts"]')).toBeChecked();
});

test('article reference demo is explicit, offline, exact-match and cannot issue a price for unknown dimensions',async({page,context})=>{
 await login(page,'zamer','v2&artDemo=1');
 const home=page.locator('#v2HomeScreen');
 await expect(home).toBeVisible();
 await expect.poll(()=>page.evaluate(()=>Boolean(navigator.serviceWorker.controller)),{timeout:20000}).toBe(true);
 await context.setOffline(true);
 try{
  await page.reload({waitUntil:'domcontentloaded'});
  await expect(home).toBeVisible({timeout:20000});
  await home.locator('[data-v2-action="catalog"]').click();
  await home.locator('[data-v2-action="artGates"]').click();
  await expect(home.locator('[data-art-reference-notice]')).toContainText('Не коммерческое предложение');
  await home.locator('[data-art-article="Арт.6"]').click();
  const field=home.locator('[data-art-field="gateWidthMm"]'),button=home.locator('[data-art-calculate]'),result=home.locator('[data-art-result]');
  await button.click();
  await expect(result).toContainText('56 600');
  await expect(result).toContainText('Учебный эталон');
  await field.fill('3.8');
  await expect(result).toBeEmpty();
  await button.click();await expect(result).toContainText('61 300');
  await field.fill('3.81');await button.click();
  await expect(result).toContainText('нет учебного эталона');
  await expect(result).not.toContainText('61 300');
  await field.fill('3.8');await home.locator('[data-art-option="installation"]').check();
  await button.click();await expect(result).toContainText('Не задан тариф');
  await home.locator('[data-art-option="installation"]').uncheck();
  await home.locator('[data-artFill], [data-art-fill]').selectOption('open');
  await expect(button).toBeDisabled();
  await home.locator('[data-art-fill]').selectOption('unknown');
  await button.click();await expect(result).toContainText('61 300');
  await home.locator('[data-art-standard-kit]').click();
  await expect(home.locator('[data-art-fill]')).toHaveValue('sheet');
  await expect(home.locator('[data-art-hardware-spec]')).toHaveValue('standard');
  await expect(home.locator('[data-art-paint-mode]')).toHaveValue('lacquer');
  await expect(home.locator('[data-sheet-spec-field="profile"]')).toHaveValue('С10');
  await expect(home.locator('[data-sheet-spec-field="thicknessMm"]')).toHaveValue('0.5');
  await home.locator('[data-art-paint-color]').fill('чёрный');
  await home.locator('[data-sheet-spec-field="color"]').fill('шоколад');
  await button.click();await expect(result).toContainText('61 300');
  await home.locator('[data-sheet-spec-field="thicknessMm"]').fill('0.4');
  await expect(button).toBeDisabled();await expect(result).toBeEmpty();
  await home.locator('[data-sheet-spec-field="thicknessMm"]').fill('0.5');
  await button.click();await expect(result).toContainText('61 300');
  await home.locator('[data-art-paint-mode]').selectOption('paint');
  await expect(button).toBeDisabled();
  await home.locator('[data-art-paint-mode]').selectOption('lacquer');
  await button.click();await expect(result).toContainText('61 300');
  const check=await page.evaluate(async()=>{
   const {createArtGateQuoteProvider,makeArtReferenceEstimate,requestEstimate,validateEstimateReply}=await import('./v2-estimate-quote.js');
   const {artGateRequest,buildArtGateCalculation,ART_GATE_STANDARD}=await import('./v2-art-gates.js');
   const input=artGateRequest('Арт.6'),items=[{id:'ref',kind:'artGates',draft:{article:input.article,dimensions:{...ART_GATE_STANDARD},options:{installation:false,posts:false}}}];
   const fixture=makeArtReferenceEstimate({items});
   const reference=await createArtGateQuoteProvider(makeArtReferenceEstimate,{referenceOnly:true})(input);
   const safe=await requestEstimate(items,makeArtReferenceEstimate,{referenceOnly:true});
   let denied=0;
   for(const fn of [()=>createArtGateQuoteProvider(makeArtReferenceEstimate)(input),()=>requestEstimate(items,makeArtReferenceEstimate),()=>validateEstimateReply(items,fixture),()=>buildArtGateCalculation(input,reference,'test')]){try{await fn()}catch{denied++}}
   const kit={fill:'sheet',sheetSpec:{material:'profileSheet',profile:'С10',thicknessMm:0.5,color:'шоколад'},paintSpec:{mode:'lacquer',color:'чёрный'},hardwareSpec:'standard'};
   const selected={...items[0].draft,...kit},selectedItems=[{...items[0],draft:selected}];
   const selectedQuote=await createArtGateQuoteProvider(makeArtReferenceEstimate,{referenceOnly:true})(input,selected);
   if(selectedQuote.quote.prices.total!==56600||selectedQuote.pricingBasis?.policy!=='art6-standard-v1')return false;
   for(const mutate of [r=>delete r.estimate.rows[0].pricingBasis,r=>r.estimate.rows[0].pricingBasis.sheetSpec.thicknessMm=0.4]){
    let rejected=false;try{const r=makeArtReferenceEstimate({items:selectedItems});mutate(r);validateEstimateReply(selectedItems,r,{referenceOnly:true})}catch{rejected=true}
    if(!rejected)return false;
   }
   return denied===4&&safe.referenceOnly===true&&safe.calculatedSubtotalRub===56600&&!safe.canIssue;
  });expect(check).toBe(true);
  await home.locator('[data-basket-add]').click();
  await home.locator('[data-basket-save]').click();
  const dialog=page.locator('#surveyDetailsDialog');
  await expect(dialog).toBeVisible();
  await dialog.getByText('Комплектация',{exact:true}).click();
  const proposal=dialog.locator('[data-basket-proposal]');
  await expect(proposal).toContainText('Профиль листа: С10');
  await expect(proposal).toContainText('Толщина листа: 0,5 мм');
  await expect(proposal).toContainText('Цвет листа: шоколад');
  await expect(proposal).toContainText('чёрный · с лаком');
  await expect(proposal).toContainText('Фурнитура: Стандартный комплект');
  await expect(proposal).toContainText('Стандартный комплект Excel');
  await proposal.locator('[data-proposal-quote]').click();
  await expect(proposal.locator('[data-proposal-price]')).toContainText('Учебный эталон: 61 300');
  await expect(proposal.locator('[data-proposal-quote-status]')).toContainText('Общий итог не утверждён');
  await expect(dialog).toContainText('Итог сметы не рассчитан');
  await dialog.locator('[data-restore-basket]').click();
  await home.locator('[data-basket-edit]').first().click();
  await expect(home.locator('[data-art-field="gateWidthMm"]')).toHaveValue('3.8');
  await expect(home.locator('[data-sheet-spec-field="color"]')).toHaveValue('шоколад');
  await home.locator('[data-art-field="gateWidthMm"]').fill('3.81');
  await home.locator('[data-basket-add]').click();await home.locator('[data-basket-save]').click();
  await expect(dialog).toBeVisible();
  await dialog.getByText('Комплектация',{exact:true}).click();
  await proposal.locator('[data-proposal-quote]').click();
  await expect(proposal.locator('[data-proposal-price]')).toContainText('нет учебного эталона');
  await expect(proposal.locator('[data-proposal-price]')).not.toContainText('61 300');
  const persisted=await page.evaluate(async()=>{
   const db=await new Promise((resolve,reject)=>{const q=indexedDB.open('kd-surveyor-stage1');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});
   const rows=await new Promise((resolve,reject)=>{const q=db.transaction('surveys').objectStore('surveys').getAll();q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});
   db.close();return rows;
  });
  expect(persisted).toHaveLength(1);
  expect(persisted[0].configuration.basketDraft.items[0].draft.dimensions.gateWidthMm).toBe(3810);
  expect(persisted[0].configuration.basketDraft.items[0].draft.sheetSpec.color).toBe('шоколад');
  expect(JSON.stringify(persisted[0].configuration)).not.toContain('61300');
  expect(persisted[0].status).toBe('draft');
 }finally{await context.setOffline(false)}
});

test('forged fence measures sections and shared supports without inventing a catalogue or price',async({page})=>{
 await login(page,'zamer');
 const home=page.locator('#v2HomeScreen');
 await home.locator('[data-v2-action="catalog"]').click();
 await home.locator('[data-v2-action="artFences"]').click();
 const field=k=>home.locator('[data-art-fence-field="'+k+'"]');
 const plan=home.locator('[data-art-fence-plan]');
 await expect(field('sectionWidthMm')).toHaveValue('1');
 await expect(field('heightMm')).toHaveValue('1.7');
 await field('count').fill('5');
 await field('supportMode').selectOption('new');
 await expect(plan).toContainText('5,48');
 await expect(home.locator('[data-art-fence-sketch] svg')).toContainText('Показано 4 из 5 секц.');
 await expect(plan).toContainText('8,5');
 await expect(plan.locator('.kd-product-row').filter({hasText:'Новых столбов'})).toContainText('6');
 await field('supportMode').selectOption('mixed');
 await field('manualNewPosts').fill('7');
 await expect(home.locator('[data-art-fence-errors]')).toContainText('0 до 6');
 await expect(plan).toBeEmpty();
 await field('manualNewPosts').fill('2');
 await expect(plan.locator('.kd-product-row').filter({hasText:'Готовых опор, шт.'})).toContainText('4');
 await field('article').fill('Образец клиента');
 await field('fill').selectOption('open');
 await home.locator('[data-art-fence-back]').click();
 await home.locator('[data-v2-action="artFences"]').click();
 await expect(field('article')).toHaveValue('Образец клиента');
 await expect(field('count')).toHaveValue('5');
 await expect(field('fill')).toHaveValue('open');
 await expect(home.getByText('Артикул и цена требуют подтверждения. Площадь предварительная.',{exact:true})).toBeVisible();
 await expect(page.locator('#surveyDialog')).not.toBeVisible();
 const test=await page.evaluate(async()=>{
  const {artFencePlan}=await import('./v2-art-fences.js');
  const p=artFencePlan({count:5,supportMode:'new'});
  return {plan:p.plan,total:p.total,invalid:artFencePlan({count:0}).plan,unknown:artFencePlan({supportMode:'existing'}).plan.outerLengthMm};
 });
 expect(test.plan.openingSumMm).toBe(5000);
 expect(test.plan.outerLengthMm).toBe(5480);
 expect(test.plan.sectionAreaM2).toBe(8.5);
 expect(test.total).toBeNull();
 expect(test.invalid).toBeNull();
 expect(test.unknown).toBeNull();
});

test('picket editor uses whole strips, explicit gap fitting and correct two-row hardware',async({page})=>{
 await login(page,'zamer');
 const data=await page.evaluate(async()=>{
  const {picketPlan}=await import('./v2-pickets.js');
  const opts={lengthMm:12000,heightMm:1800,type:'vertical-double'};
  const raw=picketPlan(opts).plan,fit=picketPlan({...opts,fit:true}).plan;
  const horizontal=picketPlan({...opts,type:'horizontal-double',fit:true}).plan;
  const single=picketPlan({...opts,type:'vertical-single',gapMm:50,fit:true}).plan;
  const narrow=picketPlan({lengthMm:310,post:'80x80x3',type:'vertical-single',gapMm:50,fit:true}).plan;
  return {raw,fit,horizontal,single,narrow,invalid:picketPlan({lengthMm:0}).plan,total:picketPlan(opts).total};
 });
 expect(data.raw.spans).toBe(5);
 expect(data.raw.posts).toBe(6);
 expect(data.fit.front).toBe(70);
 expect(data.fit.back).toBe(65);
 expect(data.fit.screws).toBe(540);
 expect(data.fit.reserve).toBe(4);
 expect(data.fit.gapMm).toBeCloseTo(48,2);
 expect(data.horizontal.screws).toBe((data.horizontal.front+data.horizontal.back)*6);
 expect(data.single.back).toBe(0);
 expect(data.single.reserve).toBe(0);
 expect(data.narrow.approved).toBe(false);
 expect(data.invalid).toBeNull();
 expect(data.total).toBeNull();
 const home=page.locator('#v2HomeScreen');
 await home.locator('[data-v2-action="catalog"]').click();
 await home.locator('[data-v2-action="pickets"]').click();
 await expect(home.locator('[data-picket-fit]')).toBeVisible();
 await home.locator('[data-picket-fit]').click();
 await expect(home.locator('[data-picket-plan]')).toContainText('Без подрезки');
 await home.locator('[data-picket-field="lengthMm"]').fill('13');
 await home.locator('[data-picket-back]').click();
 await home.locator('[data-v2-action="pickets"]').click();
 await expect(home.locator('[data-picket-field="lengthMm"]')).toHaveValue('13');
 await expect(page.locator('#surveyDialog')).not.toBeVisible();
});

test('picket site handles independent sides, positioned openings, and shared purchase reserve',async({page})=>{
 await login(page,'zamer');
 const data=await page.evaluate(async()=>{
  const {picketPlan,picketSitePlan}=await import('./v2-pickets.js');
  const a={lengthMm:12000,heightMm:1800,fit:true,gateMm:3400,wicketMm:1000,openingStartMm:1000};
  const b={lengthMm:12000,heightMm:1800,fit:true};
  return {a:picketPlan(a),site:picketSitePlan({'А':a,'Б':b}),bad:picketPlan({...a,openingStartMm:11000}),separate:picketPlan({...a,shareOpeningPost:false,betweenMm:2000})};
 });
 expect(data.a.errors).toEqual([]);
 expect(data.a.plan.openingPosts).toBe(3);
 expect(data.a.plan.openingNodeMm).toBeCloseTo(4700,6);
 expect(data.a.plan.openingBeforeMm).toBeCloseTo(1000,6);
 expect(data.a.plan.openingAfterMm).toBeCloseTo(6300,6);
 expect(data.a.plan.spans).toBe(4);
 expect(data.a.plan.segments.map(g=>g.key)).toEqual(['before-opening','after-opening']);
 expect(data.a.plan.approved).toBe(true);
 expect(data.site.summary.sides).toBe(2);
 expect(data.site.summary.spans).toBe(9);
 expect(data.site.summary.reserve).toBe(4);
 expect(data.site.summary.openingPosts).toBe(3);
 expect(data.bad.plan).toBeNull();
 expect(data.separate.plan.openingPosts).toBe(4);
 expect(data.separate.plan.segments.some(g=>g.key==='between-openings')).toBe(true);
 const home=page.locator('#v2HomeScreen');
 await home.locator('[data-v2-action="catalog"]').click();
 await home.locator('[data-v2-action="pickets"]').click();
 await home.locator('[data-picket-side="Б"]').click();
 await home.locator('[data-picket-field="lengthMm"]').fill('15');
 await home.locator('[data-picket-side="А"]').click();
 await expect(home.locator('[data-picket-field="lengthMm"]')).toHaveValue('12');
 await home.locator('details').filter({hasText:'Ворота и калитка на этой стороне'}).locator('summary').click();
 await home.locator('[data-picket-field="gateMm"]').fill('3.4');
 await home.locator('[data-picket-field="wicketMm"]').fill('1');
 await home.locator('[data-picket-field="openingStartMm"]').fill('1');
 await expect(home.locator('[data-picket-plan]')).toContainText('До проёмов');
 await home.locator('[data-picket-side="Б"]').click();
 await expect(home.locator('[data-picket-field="lengthMm"]')).toHaveValue('15');
 await expect(home.locator('[data-picket-field="gateMm"]')).toHaveValue('0');
 await home.locator('[data-picket-back]').click();
 await home.locator('[data-v2-action="pickets"]').click();
 await expect(home.locator('[data-picket-field="lengthMm"]')).toHaveValue('15');
 await expect(home.locator('[data-picket-site-summary]')).toContainText('Опоры проёмов отдельно');
});

test('picket common corners deduplicate only compatible posts and price corrected quantities',async({page})=>{
 await login(page,'zamer');
 const data=await page.evaluate(async()=>{
  const {picketSitePlan}=await import('./v2-pickets.js');
  const {picketSiteQuote}=await import('./v2-picket-quote.js');
  const a={lengthMm:12000,heightMm:1800,fit:true};
  const sides={'А':a,'Б':a},corners={'АБ':true};
  const rates=Object.fromEntries(['picketSinglePrice','picketDoublePrice','tube40Price','post60Price','post80Price','post100Price','postMetalMarkupPercent','postPaintMarkupPercent','paintPrice','workVerticalSingle','workVerticalDouble','workHorizontalDouble','postInstallPrice','screwPrice','markupPercent','measurerPercent'].map(k=>[k,0]));
  Object.assign(rates,{picketDoublePrice:100,tube40Price:10,post80Price:10,postInstallPrice:5,screwPrice:1});
  const raw=picketSiteQuote(sides,{},rates),shared=picketSiteQuote(sides,corners,rates);
  const existing={...a,includeNewPosts:false};
  let blocked=0;
  try{picketSiteQuote({'А':{...a,fit:false}}, {},rates)}catch{blocked++}
  try{picketSiteQuote(sides,corners,{})}catch{blocked++}
  return {raw,shared,blocked,existing:picketSitePlan({'А':existing,'Б':existing},corners),badProfile:picketSitePlan({'А':a,'Б':{...a,post:'60x60x2'}},corners),mixed:picketSitePlan({'А':{...a,existingPostsCount:1},'Б':a},corners),opening:picketSitePlan({'А':a,'Б':{...a,gateMm:3400,openingStartMm:0}},corners)};
 });
 expect(data.raw.quantities.posts).toBe(12);
 expect(data.shared.quantities.posts).toBe(11);
 expect(data.shared.quantities.newPostsByProfile['80x80x3']).toBe(11);
 expect(data.shared.quantities.front).toBe(140);
 expect(data.shared.quantities.back).toBe(130);
 expect(data.shared.quantities.reserve).toBe(4);
 expect(data.shared.costs.picket).toBe(49320);
 expect(data.shared.costs.screws).toBe(1080);
 expect(data.raw.costs.total-data.shared.costs.total).toBe(35);
 expect(data.shared.openingsExcluded).toBe(true);
 expect(data.shared.netProfit).toBeNull();
 expect(data.existing.summary.existingPosts).toBe(11);
 expect(data.badProfile.summary).toBeNull();
 expect(data.mixed.summary).toBeNull();
 expect(data.opening.summary).toBeNull();
 expect(data.blocked).toBe(2);
 const home=page.locator('#v2HomeScreen');
 await home.locator('[data-v2-action="catalog"]').click();
 await home.locator('[data-v2-action="pickets"]').click();
 await home.locator('[data-picket-side="Б"]').click();
 await home.getByText('Общие угловые столбы',{exact:true}).click();
 await home.locator('[data-picket-corner="АБ"]').check();
 const sum=home.locator('[data-picket-site-summary]');
 await expect(sum.locator('.kd-product-row').filter({has:page.getByText('Опоры забора',{exact:true})})).toContainText('11');
 await home.locator('[data-picket-field="post"]').selectOption('60x60x2');
 await expect(sum).toContainText('разные профили');
 await home.locator('[data-picket-field="post"]').selectOption('80x80x3');
 await expect(sum).toContainText('Общие углы (вычтено)');
});

test('profile fence uses working sheet width, exact purchase area and kerf-aware rail cutting',async({page})=>{
 await login(page,'zamer');
 const data=await page.evaluate(async()=>{
  const {profileFencePlan,profileFenceCut}=await import('./v2-profile-fence.js');
  return {base:profileFencePlan(),three:profileFencePlan({rails:3}),open:profileFencePlan({gateMm:3400,wicketMm:1000,openingStartMm:1000}),bad:profileFencePlan({workingMm:1300}),badOffset:profileFencePlan({gateMm:3400,openingStartMm:11000}),cut:profileFenceCut([2999,2999],3)};
 });
 expect(data.base.errors).toEqual([]);
 const p=data.base.plan;
 expect(p.spans).toBe(5);
 expect(p.posts).toBe(6);
 expect(p.sheets).toBe(15);
 expect(p.overlapMm).toBe(60);
 expect(p.purchaseAreaM2).toBeCloseTo(32.4,6);
 expect(p.coveredAreaM2).toBeCloseTo(20.736,6);
 expect(p.screws).toBe(270);
 expect(p.pieces).toBe(10);
 expect(p.tubeUsedM).toBeCloseTo(23.04,6);
 expect(p.tubeStocks).toBe(5);
 expect(p.cut.bins.every(b=>b.remaining>=0)).toBe(true);
 expect(data.three.plan.tubeStocks).toBe(8);
 expect(data.open.plan.openingPosts).toBe(3);
 expect(data.open.plan.spans).toBe(4);
 expect(data.bad.plan).toBeNull();
 expect(data.badOffset.plan).toBeNull();
 expect(data.cut.stocks).toBe(2);
 expect(data.base.total).toBeNull();
 const home=page.locator('#v2HomeScreen');
 await home.locator('[data-v2-action="catalog"]').click();
 await home.locator('[data-v2-action="profileFence"]').click();
 await home.locator('[data-profile-field="rails"]').selectOption('3');
 await expect(home.locator('[data-profile-plan]')).toContainText('Хлысты 6 м, шт.8');
 await home.getByText('Листы и крепёж',{exact:true}).click();
 await home.locator('[data-profile-field="workingMm"]').fill('1300');
 await expect(home.locator('[data-profile-errors]')).not.toBeEmpty();
 await home.locator('[data-profile-field="workingMm"]').fill('1140');
 await home.locator('[data-profile-back]').click();
 await home.locator('[data-v2-action="profileFence"]').click();
 await expect(home.locator('[data-profile-field="rails"]')).toHaveValue('3');
 await expect(page.locator('#surveyDialog')).not.toBeVisible();
});

test('continuous profile sheets cover regular posts but do not cross gate or wicket openings',async({page})=>{
 await login(page,'zamer');
 const result=await page.evaluate(async()=>{
  const {profileFencePlan}=await import('./v2-profile-fence.js');
  const base=profileFencePlan({sheetMode:'continuous'}).plan;
  const withOpening=profileFencePlan({sheetMode:'continuous',gateMm:3400,wicketMm:1000,openingStartMm:1000}).plan;
  const split=profileFencePlan({sheetMode:'continuous',gateMm:3400,wicketMm:1000,openingStartMm:1000,shareOpeningPost:false,betweenMm:2000}).plan;
  const edge=profileFencePlan({sheetMode:'continuous',lengthMm:11400}).plan;
  return {base,withOpening,split,edge,invalid:profileFencePlan({sheetMode:'invalid'}).plan};
 });
 expect(result.base.sheets).toBe(11);
 expect(result.base.betweenSheets).toBe(15);
 expect(result.base.continuousSheets).toBe(11);
 expect(result.base.coveredWidthMm).toBeCloseTo(12000,6);
 expect(result.base.coveredAreaM2).toBeCloseTo(21.6,6);
 expect(result.base.purchaseAreaM2).toBeCloseTo(23.76,6);
 expect(result.base.screws).toBe(198);
 expect(result.base.tubeStocks).toBe(5);
 expect(result.withOpening.coveredWidthMm).toBeCloseTo(7300,6);
 expect(result.withOpening.segments.map(g=>g.key)).toEqual(['before-opening','after-opening']);
 expect(result.withOpening.sheets).toBe(7);
 expect(result.split.coveredWidthMm).toBeCloseTo(7200,6);
 expect(result.split.segments.some(g=>g.key==='between-openings')).toBe(true);
 expect(result.edge.sheets).toBe(10);
 expect(result.invalid).toBeNull();
 const home=page.locator('#v2HomeScreen');
 await home.locator('[data-v2-action="catalog"]').click();
 await home.locator('[data-v2-action="profileFence"]').click();
 const field=home.locator('[data-profile-field="sheetMode"]');
 await field.selectOption('continuous');
 const plan=home.locator('[data-profile-plan]');
 await expect(plan.locator('.kd-product-row').filter({has:page.getByText('Листы, шт.',{exact:true})})).toContainText('11');
 await expect(plan).toContainText('23,76');
 await home.locator('[data-profile-back]').click();
 await home.locator('[data-v2-action="profileFence"]').click();
 await expect(field).toHaveValue('continuous');
});

test('canopy editor reuses geometry and purchase reference with no cost disclosure',async({page})=>{
 await login(page,'zamer');
 const data=await page.evaluate(async()=>{
  const {canopyPlan}=await import('./v2-canopy.js');
  return {base:canopyPlan(),prof:canopyPlan({coverage:'Профнастил'}),none:canopyPlan({coverage:'Без покрытия'}),vertical:canopyPlan({trussType:'Вертикальная'}),strong:canopyPlan({trussType:'Усиленная'}),existing:canopyPlan({existingPosts:2,beamsExisting:true}),bad:canopyPlan({riseMm:100}),zero:canopyPlan({overhangMm:0}),tooMany:canopyPlan({existingPosts:99})};
 });
 expect(data.base.errors).toEqual([]);
 const p=data.base.plan;
 expect(p.trusses).toBe(6);
 expect(p.posts).toBe(8);
 expect(p.roof.buyMeters).toBe(24);
 expect(p.roof.connectors).toBe(4);
 expect(p.roof.endProfiles).toBe(10);
 expect(p.spec.geometry.upperArcMm).toBe(3928);
 expect(p.spec.membersTotal).toBe(84);
 expect(p.materials.reduce((n,r)=>n+r.sticks,0)).toBeGreaterThan(13);
 expect(data.base.total).toBeNull();
 expect(JSON.stringify(p)).not.toMatch(/"cost"|"profit"|"price"/);
 expect(data.prof.plan.lagLines).toBe(5);
 expect(data.prof.plan.roof.parts).toBe(3);
 expect(data.none.plan.roof.type).toBe('Без покрытия');
 expect(data.vertical.plan.spec.rows.some(r=>r.id.startsWith('D'))).toBe(false);
 expect(data.strong.plan.spec.rows.some(r=>r.id.startsWith('V'))).toBe(true);
 expect(data.existing.plan.newPosts).toBe(6);
 expect(data.existing.plan.beams).toBe(0);
 expect(data.bad.plan).toBeNull();
 expect(data.zero.plan).toBeNull();
 expect(data.tooMany.plan).toBeNull();
 const home=page.locator('#v2HomeScreen');
 await home.locator('[data-v2-action="catalog"]').click();
 await home.locator('[data-v2-action="canopy"]').click();
 await expect(home.locator('[data-canopy-plan]')).toContainText('Поликарбонат к закупке, м24');
 await home.locator('[data-canopy-field="coverage"]').selectOption('Профнастил');
 await expect(home.locator('[data-canopy-plan]')).toContainText('Листы, шт.');
 await home.locator('[data-canopy-back]').click();
 await home.locator('[data-v2-action="canopy"]').click();
 await expect(home.locator('[data-canopy-field="coverage"]')).toHaveValue('Профнастил');
 await expect(page.locator('#surveyDialog')).not.toBeVisible();
});

test('multi-product basket preserves input-only lines, independent editing and tab restoration',async({page})=>{
 await login(page,'zamer');
 const home=page.locator('#v2HomeScreen');
 await home.locator('[data-v2-action="catalog"]').click();
 await home.locator('[data-v2-action="frames"]').click();
 await home.locator('[data-swing-field="gateWidthMm"]').fill('3.5');
 await home.locator('[data-basket-add]').click();
 await expect(home.locator('[data-basket-line]')).toHaveCount(1);
 await expect(home.locator('[data-basket-total]')).toContainText('Итог сметы не рассчитан');
 await home.locator('[data-basket-back]').click();
 await home.locator('[data-v2-action="sliding"]').click();
 await home.locator('[data-basket-add]').click();
 await expect(home.locator('[data-basket-line]')).toHaveCount(2);
 await expect(home.locator('[data-basket-total]')).toContainText('Без цены: 1');
 await home.locator('[data-basket-back]').click();
 await home.locator('[data-v2-action="profileFence"]').click();
 await home.locator('[data-profile-field="sheetMode"]').selectOption('continuous');
 await home.locator('[data-basket-add]').click();
 await expect(home.locator('[data-basket-line]')).toHaveCount(3);
 await home.locator('[data-basket-edit]').first().click();
 await home.locator('[data-swing-field="gateWidthMm"]').fill('3.6');
 await home.locator('[data-basket-add]').click();
 await expect(home.locator('[data-basket-line]').first()).toContainText('3,6');
 await home.locator('[data-basket-edit]').first().click();
 await home.locator('[data-swing-field="gateWidthMm"]').fill('3.7');
 await home.locator('[data-swing-back]').click();
 await expect(home.locator('[data-basket-line]').first()).toContainText('3,6');
 await page.reload();
 await expect(home).toBeVisible({timeout:20000});
 await home.locator('[data-v2-action="basket"]').click();
 await expect(home.locator('[data-basket-line]')).toHaveCount(3);
 const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k=>k.startsWith('kd-v2-basket-recovery-v2:')))).items);
 expect(saved.every(x=>Object.keys(x).sort().join(',')==='draft,id,kind')).toBe(true);
 expect(saved[0].draft.gateWidthMm).toBe('3600');
 expect(JSON.stringify(saved)).not.toMatch(/"price"|"total"|"profit"|"owner"/);
 page.once('dialog',d=>d.accept());
 await home.locator('[data-basket-remove]').last().click();
 await expect(home.locator('[data-basket-line]')).toHaveCount(2);
 await home.locator('[data-basket-back]').click();
 await home.locator('[data-v2-action="frames"]').click();
 await expect(home.locator('[data-swing-field="gateWidthMm"]')).toHaveValue('3.5');
 await page.locator('#profileBtn').click();
 await page.locator('#logoutBtn').click();
 await expect(page.locator('#loginView')).toBeVisible();
 expect(await page.evaluate(()=>Object.keys(sessionStorage).filter(k=>k.startsWith('kd-v2-basket-v1:')))).toEqual([]);
 expect(await page.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('kd-v2-basket-recovery-v2:')))).toEqual([]);
});
test('basket validates all seven editor inputs and never restores a supplied quote',async({page})=>{
 await login(page,'zamer');
 const data=await page.evaluate(async()=>{
  const {basketLine,readBasket,basketSummary}=await import('./v2-basket.js');
  const kinds=['sliding','frames','artGates','artFences','pickets','profileFence','canopy'];
  const lines=kinds.map((kind,i)=>({id:'item-'+i,...basketLine(kind,kind==='artGates'?{article:'Арт.6'}:{})}));
  const restored=readBasket(lines.map(l=>({...l,referenceRub:1,total:1,owner:{profit:999},draft:{...l.draft,privateCost:999}})));
  return {restored,summary:basketSummary(restored),bad:readBasket([{id:'bad',kind:'frames',draft:{gateWidthMm:0}}])};
 });
 expect(data.restored).toHaveLength(7);
 expect(data.summary.total).toBeNull();
 expect(data.summary.unconfirmed).toBe(7);
 expect(data.summary.unpriced).toBe(6);
 expect(data.summary.referenceSubtotal).toBeGreaterThan(1);
 expect(data.bad).toEqual([]);
 expect(JSON.stringify(data.restored)).not.toMatch(/privateCost|profit|referenceRub|"total"/);
});

test('basket saves a single local survey linked to a test client and restores without final price',async({page})=>{
 await login(page,'zamer');
 const home=page.locator('#v2HomeScreen');
 await page.evaluate(async()=>{
  const db=await new Promise((resolve,reject)=>{const q=indexedDB.open('kd-surveyor-stage1');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});
  await new Promise((resolve,reject)=>{const tx=db.transaction('clients','readwrite');tx.objectStore('clients').put({id:'basket-test-client',name:'Тестовый клиент',phone:'',address:'Тестовый объект',syncState:'local',updatedAt:new Date().toISOString()});tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error)});
  db.close();
 });
 await home.locator('[data-v2-action="catalog"]').click();
 await home.locator('[data-v2-action="frames"]').click();
 await home.locator('[data-basket-add]').click();
 await home.locator('[data-basket-back]').click();
 await home.locator('[data-v2-action="sliding"]').click();
 await home.locator('[data-basket-add]').click();
 await home.locator('[data-basket-client]').selectOption('basket-test-client');
 await home.locator('[data-basket-save]').click();
 const dialog=page.locator('#surveyDetailsDialog');
 await expect(dialog).toBeVisible();
 await expect(dialog).toContainText('Тестовый клиент');
 await expect(dialog.locator('[data-saved-basket-line]')).toHaveCount(2);
 await expect(dialog).toContainText('Итог сметы не рассчитан');
 await dialog.getByText('Комплектация',{exact:true}).click();
 await expect(dialog.locator('[data-proposal-line]')).toHaveCount(2);
 await expect(dialog.locator('[data-proposal-status]')).toContainText('Выпуск КП и ТЗ заблокирован');
 await expect(dialog.locator('[data-proposal-checks]')).toContainText('Заключить договор');

 await expect(dialog.locator('[data-complete-survey],[data-v3-preview],[data-add-calculation],[data-edit-survey-data]')).toHaveCount(0);
 await dialog.locator('[data-restore-basket]').click();
 await expect(home.locator('[data-basket-line]')).toHaveCount(2);
 await expect(home.locator('[data-basket-client]')).toHaveValue('basket-test-client');
 await home.locator('[data-basket-edit]').first().click();
 await home.locator('[data-swing-field="gateWidthMm"]').fill('3.7');
 await home.locator('[data-basket-add]').click();
 await home.locator('[data-basket-save]').click();
 await expect(dialog.locator('[data-saved-basket-line]').first()).toContainText('3,7');
 const data=await page.evaluate(async()=>{
  const db=await new Promise((resolve,reject)=>{const q=indexedDB.open('kd-surveyor-stage1');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});
  const all=store=>new Promise((resolve,reject)=>{const q=db.transaction(store).objectStore(store).getAll();q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});
  const [surveys,clients]=await Promise.all([all('surveys'),all('clients')]);db.close();return {surveys,clients};
 });
 expect(data.surveys).toHaveLength(1);
 const survey=data.surveys[0];
 expect(survey.clientId).toBe('basket-test-client');
 expect(survey.status).toBe('draft');
 expect(survey.syncState).toBe('local');
 expect(survey.configuration.calculations).toBeUndefined();
 expect(survey.configuration.basketDraft.items).toHaveLength(2);
 expect(JSON.stringify(survey.configuration)).not.toMatch(/"total"|"referenceRub"|"profit"/);
 expect(data.clients).toHaveLength(1);
});

test('internal proposal preparation uses seven configurations, excludes all price and release claims',async({page})=>{
 await login(page,'zamer');
 const data=await page.evaluate(async()=>{
  const {basketLine}=await import('./v2-basket.js');
  const {prepareProposal}=await import('./v2-proposal-preparation.js');
  const kinds=['artGates','artFences','frames','sliding','pickets','profileFence','canopy'];
  const rows=kinds.map((kind,i)=>({id:'item-'+i,...basketLine(kind,kind==='artGates'?{article:'Арт.6'}:{})}));
  const result=prepareProposal(rows.map(x=>({...x,total:1,priceRub:1,draft:{...x.draft,privateCost:999},contractSigned:true})));
  let rejected=false;try{prepareProposal([...rows,rows[0]])}catch{rejected=true}
  return {result,rejected};
 });
 expect(data.result.lines).toHaveLength(7);
 expect(data.result.lines.every(x=>x.priceRub===null&&x.details.length>=4)).toBe(true);
 expect(data.result.lines[0].imageName).toMatch(/^art-6-/);
 expect(data.result.totalRub).toBeNull();
 expect(data.result.canIssue).toBe(false);
 expect(data.result.canReleaseProduction).toBe(false);
 expect(data.result.status).toBe('internalDraft');
 expect(data.rejected).toBe(true);
 expect(JSON.stringify(data.result)).not.toMatch(/privateCost|contractSigned|referenceRub/);
});

test('internal proposal preserves measured opening placement and selected support and canopy options',async({page})=>{
 await login(page,'zamer');
 const result=await page.evaluate(async()=>{
  const {prepareProposal}=await import('./v2-proposal-preparation.js');
  const {basketLine}=await import('./v2-basket.js');
  const opening={lengthMm:14000,gateMm:3400,wicketMm:1000,openingStartMm:2000,shareOpeningPost:false,betweenMm:1000,openingOrder:'wicketFirst',existingPostsCount:2};
  const inputs=[['profileFence',opening],['pickets',opening],['canopy',{existingPosts:2,beamsExisting:true}],['canopy',{postsNeeded:false}],['artFences',{count:3,supportMode:'mixed',manualNewPosts:2,postSizeMm:100}]];
  const items=inputs.map(([kind,draft],i)=>({id:'s-'+i,...basketLine(kind,draft)}));
  const before=JSON.stringify(items),p=prepareProposal(items);
  return {details:p.lines.map(x=>Object.fromEntries(x.details)),unchanged:before===JSON.stringify(items),canIssue:p.canIssue,total:p.totalRub};
 });
 const [f,p,c,b,a]=result.details;
 expect(f).toMatchObject({'Начало группы проёмов':'2 м','Порядок от начала':'Калитка, затем ворота','Общий столб проёмов':'Нет','Между проёмами':'1 м','Готовые опоры забора (ввод)':'2'});
 expect(p).toMatchObject({'Начало группы проёмов А':'2 м','Порядок от начала А':'Калитка, затем ворота','Между проёмами А':'1 м'});
 expect(c).toMatchObject({'Готовые столбы (ввод)':'2','Балки уже имеются':'Да','Подъём дуги':'567 мм','Высота фермы':'250 мм'});
 expect(b['Столбы']).toBe('Нет');expect(b['Установка опор']).toBeUndefined();expect(b['Готовые столбы (ввод)']).toBeUndefined();
 expect(a).toMatchObject({'Сечение новых опор':'100 × 100 мм','Новые опоры (ввод)':'2'});
 expect(result.unchanged).toBe(true);expect(result.canIssue).toBe(false);expect(result.total).toBeNull();
});

test('estimate reply validates every line, rejects changed configuration and never issues an order',async({page})=>{
 await login(page,'zamer');
 const result=await page.evaluate(async()=>{
  const {basketLine}=await import('./v2-basket.js');
  const {estimateRequest,validateEstimateReply,requestEstimate,createArtGateQuoteProvider}=await import('./v2-estimate-quote.js');
  const {mountProposalPreparation}=await import('./v2-proposal-preparation.js');
  const rows=[{id:'art-1',...basketLine('artGates',{article:'Арт.6',dimensions:{gateWidthMm:3800},options:{installation:true,posts:true}})},{id:'fence-1',...basketLine('pickets',{})}];
  const req=estimateRequest(rows);
  const d=req.items[0].draft;
  const response={estimate:{version:1,totalRub:null,deliveryPending:true,canIssue:false,canReleaseProduction:false,rows:[
   {id:'art-1',kind:'artGates',status:'calculated',reason:null,importedAt:'2026-11-20T00:00:00+00:00',quote:{version:1,kind:'artGate',article:d.article,configuration:{...d.dimensions,...d.options},prices:{product:61300,installation:8000,posts:25000,total:94300,privateCost:1},deliveryPending:true,tariffRevision:'a'.repeat(64),calculatedAt:'2026-11-28T00:00:00+00:00'}},
   {id:'fence-1',kind:'pickets',status:'unavailable',reason:'pricing_not_connected',quote:null}]}};
  const q=await requestEstimate(rows,async input=>{if(JSON.stringify(input)!==JSON.stringify(req))throw Error('request mismatch');return response});
  let rejected=0;
  for(const alter of [
   x=>x.estimate.rows[0].quote.configuration.gateWidthMm=3500,
   x=>x.estimate.rows[0].quote.prices.total=1,
   x=>x.estimate.rows[1].id='art-1',
   x=>x.estimate.rows[1].quote={total:1},
   x=>x.estimate.canReleaseProduction=true,
   x=>x.estimate.totalRub=94300,
   x=>x.estimate.rows.pop()
  ]){const copy=structuredClone(response);alter(copy);try{validateEstimateReply(rows,copy)}catch{rejected++}}
  // Mixed estimates must retain the supported row, but never transmit or
  // accept a standard price for selected filling, coating or hardware.
  const extras=[{fill:'sheet'},{fill:'open'},{fill:'other'},{paintSpec:{mode:'none'}},{paintSpec:{mode:'lacquer',color:'Чёрный'}},{hardwareSpec:'standard'}];
  let configurationChecks=0;
  for(const [index,extra] of extras.entries()){
   const unsupported={id:'extra-'+index,...basketLine('artGates',{...d,...extra})};
   const mixed=[...rows,unsupported];
   let calls=0;
   const guarded=await requestEstimate(mixed,async input=>{
    calls++;if(input.items.length!==2||input.items.some(x=>x.id===unsupported.id))throw Error('Unsupported article sent to provider');
    return response;
   });
   const blocked=guarded.lines.find(x=>x.id===unsupported.id);
   if(calls!==1||guarded.calculatedCount!==1||blocked?.priceRub!==null||blocked.status!=='unavailable'||guarded.canIssue)throw Error('Unsupported configuration not blocked');
   const malicious=structuredClone(response);
   malicious.estimate.rows.push({...structuredClone(response.estimate.rows[0]),id:unsupported.id});
   let refused=false;try{validateEstimateReply(mixed,malicious)}catch{refused=true}
   if(!refused)throw Error('Unsupported price reply accepted');
   const alone=await requestEstimate([unsupported],()=>{throw Error('Provider must not be called')});
   if(alone.unavailableCount!==1||alone.calculatedSubtotalRub!==null)throw Error('Unsupported standalone estimate');
   configurationChecks++;
  }
  if(configurationChecks!==extras.length)throw Error('Missing configuration checks');
  // The card consumes the same strict estimate reply, not the legacy quote.
  const {mountArtGateCatalog}=await import('./v2-art-gates.js');
  const editorRequest={article:d.article,...d.dimensions,...d.options};
  let editorCalls=0;
  const strictProvider=async input=>{
   editorCalls++;
   const item=input.items[0];
   if(input.items.length!==1||item.id!=='art-editor'||JSON.stringify(item.draft)!==JSON.stringify(d))throw Error('Editor request mismatch');
   return {estimate:{...response.estimate,rows:[{...structuredClone(response.estimate.rows[0]),id:item.id}]}};
  };
  const editorProvider=createArtGateQuoteProvider(strictProvider);
  if(createArtGateQuoteProvider(null)!==null)throw Error('Offline fallback enabled');
  const editorQuote=await editorProvider(editorRequest);
  if(editorQuote.quote.prices.total!==94300||Object.hasOwn(editorQuote.quote.prices,'privateCost')||editorQuote.importedAt!=='2026-11-20T00:00:00+00:00')throw Error('Editor price/source mismatch');
  let editorRejected=0;
  for(const input of [{...editorRequest,fill:'open'},{...editorRequest,gateWidthMm:'3800'},{...editorRequest,gateWidthMm:799}]){
   try{await editorProvider(input)}catch{editorRejected++}
  }
  if(editorRejected!==3||editorCalls!==1)throw Error('Invalid editor request reached provider');
  for(const mutation of [
   r=>delete r.estimate.rows[0].importedAt,
   r=>r.estimate.rows[0].quote.configuration.gateWidthMm=3500,
   r=>r.estimate.rows[0].quote.prices.total=1,
   r=>{r.estimate.rows[0]={id:'art-editor',kind:'artGates',status:'unavailable',reason:'excel_not_verified',quote:null}}
  ]){
   let refused=false;
   try{await createArtGateQuoteProvider(async input=>{const r=await strictProvider(input);mutation(r);return r})(editorRequest)}catch{refused=true}
   if(!refused)throw Error('Invalid strict reply accepted by editor');
  }
  const editorRoot=document.createElement('div');document.body.append(editorRoot);
  mountArtGateCatalog(editorRoot,{draft:d,onQuote:editorProvider});
  const calculate=editorRoot.querySelector('[data-art-calculate]');
  if(!calculate||calculate.disabled)throw Error('Editor strict quote unavailable');
  await calculate.onclick();
  const expectedTotal=new Intl.NumberFormat('ru-RU',{maximumFractionDigits:0}).format(94300)+' ₽';
  if(!editorRoot.querySelector('[data-art-result]').textContent.includes(expectedTotal))throw Error('Editor did not show validated quote');
  editorRoot.remove();

  const root=document.createElement('div');document.body.append(root);
  mountProposalPreparation(root,rows);
  const disabled=root.querySelector('[data-proposal-quote]').disabled;
  mountProposalPreparation(root,rows,{quoteProvider:async()=>response});
  await root.querySelector('[data-proposal-quote]').onclick();
  const ui=root.textContent;root.remove();
  return {q,rejected,disabled,ui,request:req};
 });
 expect(result.q.calculatedCount).toBe(1);
 expect(result.q.unavailableCount).toBe(1);
 expect(result.q.calculatedSubtotalRub).toBe(94300);
 expect(result.q.totalRub).toBeNull();
 expect(result.q.canIssue).toBe(false);
 expect(result.q.canReleaseProduction).toBe(false);
 expect(result.rejected).toBe(7);
 expect(result.disabled).toBe(true);
 expect(result.ui).toContain('Расчёт по импортированным тарифам');
 expect(result.ui).toContain('Расчёт этой категории ещё не подключён');
 expect(result.ui).toContain('Общий итог не утверждён');
 expect(result.ui).toContain('Выпуск КП и ТЗ заблокирован');
 expect(JSON.stringify(result.q)).not.toContain('privateCost');
 expect(result.request.items.every(x=>Object.keys(x).sort().join(',')==='draft,id,kind')).toBe(true);
});

test('unified response accepts matching serial and canopy only, and requires explicit mounting scope',async({page})=>{
 await login(page,'zamer');
 const result=await page.evaluate(async()=>{
  const {basketLine}=await import('./v2-basket.js');
  const {estimateRequest,validateEstimateReply}=await import('./v2-estimate-quote.js');
  const rows=[{id:'frame',...basketLine('frames',{product:'gate'})},{id:'canopy',...basketLine('canopy',{installationScope:'included'})},{id:'profile',...basketLine('profileFence',{})}];
  const items=estimateRequest(rows).items;
  const q=(item,model,prices,extra={})=>({id:item.id,kind:item.kind,status:'calculated',reason:null,quote:{version:1,kind:'estimateLine',model,configuration:item.draft,tariffRevision:'test-rev',deliveryPending:true,prices,...extra}});
  const response={estimate:{version:1,totalRub:null,deliveryPending:true,canIssue:false,canReleaseProduction:false,rows:[q(items[0],'serialFrames',{product:10000,posts:0,installation:0,link:0,total:10000}),q(items[1],'canopy',{product:20000,posts:0,installation:5000,link:0,total:25000},{engineeringPending:true}),{id:'profile',kind:'profileFence',status:'unavailable',reason:'scope_not_confirmed',quote:null}]}};
  const result=validateEstimateReply(rows,response);
  let rejected=0;
  for(const change of [x=>x.estimate.rows[0].quote.configuration.gateWidthMm=5000,x=>x.estimate.rows[0].quote.model='canopy',x=>x.estimate.rows[1].quote.engineeringPending=false,x=>x.estimate.rows[0].quote.prices.total=1,x=>x.estimate.rows[2]=q(items[2],'profileFence',{product:1,posts:0,installation:0,link:0,total:1})]){
    const copy=structuredClone(response);change(copy);try{validateEstimateReply(rows,copy)}catch{rejected++}
  }
  return {result,rejected};
 });
 expect(result.result.calculatedCount).toBe(2);
 expect(result.result.calculatedSubtotalRub).toBe(35000);
 expect(result.result.totalRub).toBeNull();
 expect(result.result.canReleaseProduction).toBe(false);
 expect(result.result.lines[2].message).toContain('монтаж');
 expect(result.rejected).toBe(5);
});

test('all seven editors save configured products into one local survey',async({page})=>{
 test.setTimeout(120000);
 await login(page,'zamer');
 const home=page.locator('#v2HomeScreen');
 await home.locator('[data-v2-action="catalog"]').click();
 const items=[
  ['frames',async()=>{await home.locator('[data-swing-field="gateWidthMm"]').fill('3.5')}],
  ['sliding',async()=>{}],
  ['artGates',async()=>{await home.locator('[data-art-article="Арт.6"]').click();await home.locator('[data-art-option="installation"]').check()}],
  ['artFences',async()=>{await home.locator('[data-art-fence-field="count"]').fill('3')}],
  ['pickets',async()=>{await home.locator('[data-picket-fit]').click()}],
  ['profileFence',async()=>{await home.locator('[data-profile-field="sheetMode"]').selectOption('continuous');await home.locator('[data-profile-field="installationScope"]').selectOption('excluded')}],
  ['canopy',async()=>{await home.locator('[data-canopy-field="coverage"]').selectOption('Профнастил')}]
 ];
 for(const [i,[kind,configure]] of items.entries()){
  await home.locator('[data-v2-action="'+kind+'"]').click();
  await configure();
  await home.locator('[data-basket-add]').click();
  await expect(home.locator('[data-basket-line]')).toHaveCount(i+1);
  if(i<items.length-1)await home.locator('[data-basket-back]').click();
 }
 await home.locator('[data-basket-save]').click();
 const dialog=page.locator('#surveyDetailsDialog');
 await expect(dialog.locator('[data-saved-basket-line]')).toHaveCount(7);
 await dialog.getByText('Комплектация',{exact:true}).click();
 await expect(dialog.locator('[data-proposal-line]')).toHaveCount(7);
 await expect(dialog.locator('[data-proposal-status]')).toContainText('Выпуск КП и ТЗ заблокирован');
 await dialog.locator('[data-restore-basket]').click();
 await expect(home.locator('[data-basket-line]')).toHaveCount(7);
 await home.locator('[data-basket-edit]').nth(5).click();
 await expect(home.locator('[data-profile-field="sheetMode"]')).toHaveValue('continuous');
 await expect(home.locator('[data-profile-field="installationScope"]')).toHaveValue('excluded');
 await home.locator('[data-profile-field="lengthMm"]').fill('13');
 await home.locator('[data-basket-add]').click();
 await home.locator('[data-basket-save]').click();
 await expect(dialog.locator('[data-saved-basket-line]').nth(5)).toContainText('13');
});

test('removing the last line of a restored basket starts a new survey identity',async({page})=>{
 await login(page,'zamer');
 const home=page.locator('#v2HomeScreen');
 await home.locator('[data-v2-action="catalog"]').click();
 await home.locator('[data-v2-action="frames"]').click();
 await home.locator('[data-basket-add]').click();
 await home.locator('[data-basket-save]').click();
 const dialog=page.locator('#surveyDetailsDialog');
 await expect(dialog.locator('[data-saved-basket-line]')).toHaveCount(1);
 await dialog.locator('[data-restore-basket]').click();
 page.once('dialog',d=>d.accept());
 await home.locator('[data-basket-remove]').click();
 await expect(home.locator('[data-basket-line]')).toHaveCount(0);
 await home.locator('[data-basket-back]').click();
 await home.locator('[data-v2-action="frames"]').click();
 await home.locator('[data-swing-field="gateWidthMm"]').fill('3.9');
 await home.locator('[data-basket-add]').click();
 await home.locator('[data-basket-save]').click();
 await expect(dialog.locator('[data-saved-basket-line]')).toContainText('3,9');
 const surveys=await page.evaluate(async()=>{
  const db=await new Promise((resolve,reject)=>{const q=indexedDB.open('kd-surveyor-stage1');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});
  const rows=await new Promise((resolve,reject)=>{const q=db.transaction('surveys').objectStore('surveys').getAll();q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});db.close();return rows;
 });
 expect(surveys).toHaveLength(2);
 expect(new Set(surveys.map(s=>s.id)).size).toBe(2);
 expect(surveys.map(s=>Number(s.configuration.basketDraft.items[0].draft.gateWidthMm)).sort()).toEqual([3400,3900]);
});

test('compact redesign keeps dimensions accessible and technical data collapsed at phone widths',async({page},testInfo)=>{
 await login(page,'zamer');
 const home=page.locator('#v2HomeScreen');
 for(const width of [320,390,430]){
  await page.setViewportSize({width,height:844});
  await page.locator('.kd-v2-nav[data-screen="v2Home"]').click();
  await home.locator('[data-v2-action="catalog"]').click();
  await expect(home.locator('.kd-v2-catalog-grid button')).toHaveCount(8);
  await home.locator('[data-v2-action="frames"]').click();
  await expect(home.locator('[data-swing-advanced]')).not.toHaveAttribute('open','');
  await expect(home.locator('[data-swing-field="gateWidthMm"]')).toBeVisible();
  await expect(home.locator('[data-swing-field="gapMode"]')).toBeVisible();await expect(home.locator('[data-swing-field="profile"]')).toBeHidden();
  await expect(home.locator('[data-kd-material-details]')).not.toHaveAttribute('open','');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await home.locator('[data-swing-advanced]>summary').click();
  await expect(home.locator('[data-swing-field="profile"]')).toBeVisible();
  await home.locator('[data-swing-advanced]>summary').click();
  await home.locator('[data-kd-material-details]>summary').click();
  await expect(home.locator('[data-swing-plan]')).toBeVisible();
  await home.locator('[data-kd-material-details]>summary').click();
  if(width===390)await testInfo.attach('compact-frame-'+width,{body:await page.screenshot(),contentType:'image/png'});
 }
 await home.locator('[data-basket-add]').click();
 await expect(home.locator('[data-basket-line]')).toHaveCount(1);
 await home.locator('[data-basket-back]').click();
 await home.locator('[data-v2-action="profileFence"]').click();
 await expect(home.locator('[data-profile-plan]')).toBeHidden();
 await home.locator('[data-profile-field="lengthMm"]').fill('13');
 await home.locator('[data-basket-add]').click();
 await home.locator('[data-basket-save]').click();
 const dialog=page.locator('#surveyDetailsDialog');
 await expect(dialog.locator('[data-saved-basket-line]')).toHaveCount(2);
 await expect(dialog.locator('[data-saved-basket-line]').nth(1)).toContainText('Забор из профнастила');
 await expect(dialog.locator('[data-saved-basket-line]').nth(1)).toContainText('13');
 await dialog.getByText('Комплектация',{exact:true}).click();
 await expect(dialog.locator('[data-proposal-status]')).toContainText('Выпуск КП и ТЗ заблокирован');
});


test('approved workspace tokens, task-first home and seven product entries',async({page})=>{
  await login(page,'zamer');
  const home=page.locator('#v2HomeScreen');
  await expect(home.locator('.kd-v2-workday')).toHaveText('Сегодня');
  const primary=home.locator('.kd-v2-start .primary');
  await expect(primary).toHaveAttribute('data-v2-action','measure');
  await expect(primary).toHaveCSS('background-color','rgb(143, 184, 255)');
  await expect(primary).toHaveCSS('color','rgb(20, 33, 58)');
  await home.locator('[data-v2-action="theme"]').click();
  await expect(primary).toHaveCSS('background-color','rgb(36, 84, 174)');
  await expect(primary).toHaveCSS('color','rgb(255, 255, 255)');
  await home.locator('[data-v2-action="quick"]').click();
  await expect(home.locator('.kd-v2-catalog-grid button')).toHaveCount(8);
  await home.locator('[data-v2-action="frames"]').click();
  const field=home.locator('.kd-product-editor input[type=number]:visible').first();
  await expect(field).toHaveCSS('height','48px');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
});


test('new object entry starts with product, creates no empty survey and resumes one draft',async({page})=>{
  await login(page,'zamer');
  const home=page.locator('#v2HomeScreen');
  const count=()=>page.evaluate(async()=>{
    const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('kd-surveyor-stage1');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
    try{return await new Promise((resolve,reject)=>{const r=db.transaction('surveys').objectStore('surveys').count();r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})}finally{db.close()}
  });
  const before=await count();
  await home.locator('.kd-v2-start [data-v2-action="measure"]').click();
  await expect(home.locator('.kd-v2-catalog-grid button')).toHaveCount(8);
  await expect(page.locator('#surveyDialog')).not.toBeVisible();
  expect(await count()).toBe(before);
  await home.locator('[data-v2-action="catalogBack"]').click();
  expect(await count()).toBe(before);
  await home.locator('.kd-v2-start [data-v2-action="measure"]').click();
  await home.locator('[data-v2-action="sliding"]').click();
  await expect(home.locator('[data-product-add]')).toBeHidden();
  await expect(home.locator('[data-product-legacy]')).toBeHidden();
  await home.locator('[data-product-field="widthMm"]').fill('4.2');
  await home.locator('[data-basket-add]').click();
  await expect(home.locator('[data-basket-line]')).toHaveCount(1);
  expect(await count()).toBe(before);
  await page.reload();
  await expect(home.locator('.kd-v2-start [data-v2-action="measure"]')).toContainText('Продолжить черновик');
  await home.locator('.kd-v2-start [data-v2-action="measure"]').click();
  await expect(home.locator('[data-basket-line]')).toContainText('4,2');
  await home.locator('[data-basket-back]').click();
  await home.locator('[data-v2-action="frames"]').click();
  await home.locator('[data-basket-add]').click();
  await expect(home.locator('[data-basket-line]')).toHaveCount(2);
  expect(await count()).toBe(before);
  await home.locator('[data-basket-save]').click();
  await expect(page.locator('#surveyDetailsDialog [data-saved-basket-line]')).toHaveCount(2);
  expect(await count()).toBe(before+1);
});


test('seven input drafts recover without session storage and logout clears them',async({page})=>{
  test.setTimeout(90000);
  await login(page,'zamer');
  const home=page.locator('#v2HomeScreen');
  const cases=[
    ['sliding','[data-product-field="widthMm"]','4.2','[data-product-back]'],
    ['frames','[data-swing-field="gateWidthMm"]','3.5','[data-swing-back]'],
    ['artGates','[data-art-field="gateWidthMm"]','0','[data-art-back]'],
    ['artFences','[data-art-fence-field="count"]','3','[data-art-fence-back]'],
    ['pickets','[data-picket-field="lengthMm"]','13.5','[data-picket-back]'],
    ['profileFence','[data-profile-field="lengthMm"]','14','[data-profile-back]'],
    ['canopy','[data-canopy-field="coverage"]','Профнастил','[data-canopy-back]']
  ];
  await home.locator('[data-v2-action="catalog"]').click();
  for(const [kind,selector,value,back] of cases){
    await home.locator('[data-v2-action="'+kind+'"]').click();
    if(kind==='artGates')await home.locator('[data-art-article="Арт.6"]').click();
    const field=home.locator(selector);
    if(kind==='canopy')await field.selectOption(value);else await field.fill(value);
    await home.locator(back).click();
  }
  const records=await page.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('kd-v2-editor-recovery-v1:')).map(k=>JSON.parse(localStorage.getItem(k))));
  expect(records).toHaveLength(7);
  expect(JSON.stringify(records)).not.toMatch(/"total"|"profit"|"referenceRub"|"clientId"|"owner"/);
  await page.evaluate(()=>{for(const k of Object.keys(sessionStorage))if(k.startsWith('kd-v2-sliding-draft-v1:')||k.startsWith('kd-v2-swing-draft-v1:'))sessionStorage.removeItem(k)});
  await page.reload();
  await expect(home).toBeVisible({timeout:20000});
  await home.locator('[data-v2-action="catalog"]').click();
  for(const [kind,selector,value,back] of cases){
    await home.locator('[data-v2-action="'+kind+'"]').click();
    await expect(home.locator(selector)).toHaveValue(value);
    if(kind==='artGates'){
      await home.locator('[data-basket-add]').click();
      await expect(home.locator('[data-basket-add-status]')).not.toBeEmpty();
    }
    await home.locator(back).click();
  }
  await page.locator('.kd-v2-nav[data-screen="surveys"]').click();
  await expect(page.locator('#surveyList .survey-card')).toHaveCount(0);
  await page.locator('#profileBtn').click();
  await page.locator('#logoutBtn').click();
  await expect(page.locator('#loginView')).toBeVisible();
  expect(await page.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('kd-v2-editor-recovery-v1:')))).toEqual([]);
});


test('clear calculation resets all seven new editor types, including saved recovery',async({page})=>{
 test.setTimeout(90000);await login(page,'zamer');const home=page.locator('#v2HomeScreen');
 const cases=[
 ['sliding','[data-product-field="widthMm"]','4.2','4','[data-product-back]'],
 ['frames','[data-swing-field="gateWidthMm"]','3.5','3.4','[data-swing-back]'],
 ['artGates','[data-art-field="gateWidthMm"]','3.8',null,'[data-art-back]'],
 ['artFences','[data-art-fence-field="count"]','3','1','[data-art-fence-back]'],
 ['pickets','[data-picket-field="lengthMm"]','13.5','12','[data-picket-back]'],
 ['profileFence','[data-profile-field="lengthMm"]','14','12','[data-profile-back]'],
 ['canopy','[data-canopy-field="coverage"]','Профнастил',null,'[data-canopy-back]']
 ];
 await home.locator('[data-v2-action="catalog"]').click();
 for(const [kind,selector,value,initial,back] of cases){
  await home.locator('[data-v2-action="'+kind+'"]').click();
  if(kind==='artGates')await home.locator('[data-art-article="Арт.6"]').click();
  const field=home.locator(selector);const baseline=initial??(kind==='artGates'?null:await field.inputValue());
  if(kind==='canopy')await field.selectOption(value);else await field.fill(value);
  if(kind==='pickets')await home.locator('[data-picket-side="Б"]').click();
  page.once('dialog',d=>d.accept());await home.locator('[data-editor-clear]').click();
  if(kind==='artGates')await expect(home.locator('[data-art-selection]')).toBeHidden();else await expect(field).toHaveValue(baseline);
  if(kind==='pickets')await expect(home.locator('[data-picket-side="Б"]')).toContainText('+');
  await home.locator(back).click();
 }
 await page.reload();await expect(home).toBeVisible();
 await home.locator('[data-v2-action="catalog"]').click();await home.locator('[data-v2-action="sliding"]').click();
 await expect(home.locator('[data-product-field="widthMm"]')).toHaveValue('4');
 await expect(home.locator('[data-editor-clear]')).toBeVisible();
});

test('clearing a basket preserves saved object and creates independent next identity',async({page})=>{
 await login(page,'zamer');const home=page.locator('#v2HomeScreen'),dialog=page.locator('#surveyDetailsDialog');
 await home.locator('[data-v2-action="catalog"]').click();await home.locator('[data-v2-action="frames"]').click();
 await home.locator('[data-swing-field="gateWidthMm"]').fill('3.7');await home.locator('[data-basket-add]').click();
 await home.locator('[data-basket-save]').click();await expect(dialog.locator('[data-saved-basket-line]')).toContainText('3,7');
 await dialog.locator('[data-restore-basket]').click();
 await home.locator('[data-basket-edit]').first().click();
 page.once('dialog',d=>d.accept());await home.locator('[data-editor-clear]').click();
 await home.locator('[data-swing-back]').click();await expect(home.locator('[data-basket-line]')).toContainText('3,7');
 page.once('dialog',d=>d.dismiss());await home.locator('[data-basket-clear]').click();
 await expect(home.locator('[data-basket-line]')).toHaveCount(1);
 page.once('dialog',d=>d.accept());await home.locator('[data-basket-clear]').click();
 await expect(home.locator('[data-basket-line]')).toHaveCount(0);await expect(home.locator('[data-basket-save]')).toHaveCount(0);
 await page.reload();await expect(home).toBeVisible();await home.locator('[data-v2-action="basket"]').click();
 await expect(home.locator('[data-basket-line]')).toHaveCount(0);
 await home.locator('[data-basket-back]').click();await home.locator('[data-v2-action="frames"]').click();
 await home.locator('[data-swing-field="gateWidthMm"]').fill('3.9');await home.locator('[data-basket-add]').click();await home.locator('[data-basket-save]').click();
 await expect(dialog.locator('[data-saved-basket-line]')).toContainText('3,9');
 await page.locator('#closeDetailsBtn').click();await page.locator('.kd-v2-nav[data-screen="surveys"]').click();
 await expect(page.locator('#surveyList .survey-card')).toHaveCount(2);
 // The list intentionally does not show individual product dimensions.
 // Assert both distinct stored objects and the actual saved configurations.
 const saved=await page.evaluate(async()=>{
  const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('kd-surveyor-stage1');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
  try{return await new Promise((resolve,reject)=>{const r=db.transaction('surveys').objectStore('surveys').getAll();r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})}finally{db.close()}
 });
 expect(saved).toHaveLength(2);
 expect(new Set(saved.map(s=>s.id)).size).toBe(2);
 expect(saved.map(s=>Number(s.configuration.basketDraft.items[0].draft.gateWidthMm)).sort((a,b)=>a-b)).toEqual([3700,3900]);
});


test('system Back navigates within v2 and preserves new input, basket and session',async({page})=>{
 await login(page,'zamer');const home=page.locator('#v2HomeScreen');
 const back=()=>page.evaluate(()=>history.back());
 const url=page.url();
 await home.locator('[data-v2-action="quick"]').click();
 await home.locator('[data-v2-action="frames"]').click();
 await home.locator('[data-swing-field="gateWidthMm"]').fill('3.65');
 await back();await expect(home.locator('.kd-v2-catalog-grid button')).toHaveCount(8);
 await home.locator('[data-v2-action="frames"]').click();
 await expect(home.locator('[data-swing-field="gateWidthMm"]')).toHaveValue('3.65');
 await home.locator('[data-basket-add]').click();await expect(home.locator('[data-basket-line]')).toHaveCount(1);
 await home.locator('[data-basket-edit]').first().click();await home.locator('[data-swing-field="gateWidthMm"]').fill('3.75');
 page.once('dialog',d=>d.dismiss());await back();await expect(home.locator('[data-swing-field="gateWidthMm"]')).toHaveValue('3.75');
 page.once('dialog',d=>d.accept());await back();await expect(home.locator('[data-basket-line]')).toContainText('3,65');
 await back();await expect(home.locator('.kd-v2-workday')).toBeVisible();
 await home.locator('[data-v2-action="clients"]').click();await expect(page.locator('#clientsScreen')).toBeVisible();
 await back();await expect(home).toBeVisible();
 await back();await expect(home.locator('.kd-v2-detail')).toContainText('Вы на главной');
 expect(page.url()).toBe(url);await expect(page.locator('#loginView')).toBeHidden();
 await home.locator('[data-v2-action="basket"]').click();await expect(home.locator('[data-basket-line]')).toContainText('3,65');
 await home.locator('[data-basket-save]').click();await expect(page.locator('#surveyDetailsDialog')).toBeVisible();
 await back();await expect(page.locator('#surveyDetailsDialog')).not.toBeVisible();
 await back();await expect(home).toBeVisible();
});


test('offline multi-item basket and unapplied edit recover after session storage loss',async({page,context})=>{
 test.setTimeout(90000);
 await page.goto('/kuznechny-dvorik-gates/surveyor-test/?ui=v2');
 await expect(page.locator('#loginForm button[type="submit"]')).toBeEnabled({timeout:20000});
 await page.locator('#loginInput').fill('zamer');await page.locator('#passwordInput').fill('1234');await page.locator('#loginForm button[type="submit"]').click();
 const home=page.locator('#v2HomeScreen');await expect(home).toBeVisible({timeout:20000});
 await expect.poll(()=>page.evaluate(async()=>Boolean((await navigator.serviceWorker.getRegistration('./'))?.active)),{timeout:20000}).toBe(true);
 await page.reload();await expect(home).toBeVisible({timeout:20000});
 await expect.poll(()=>page.evaluate(()=>Boolean(navigator.serviceWorker.controller)),{timeout:15000}).toBe(true);
 await context.setOffline(true);
 try{
  await home.locator('.kd-v2-start [data-v2-action="measure"]').click();await home.locator('[data-v2-action="frames"]').click();
  await home.locator('[data-swing-field="gateWidthMm"]').fill('3.65');await home.locator('[data-basket-add]').click();
  await home.locator('[data-basket-back]').click();await home.locator('[data-v2-action="profileFence"]').click();await home.locator('[data-profile-field="lengthMm"]').fill('14');await home.locator('[data-basket-add]').click();
  await home.locator('[data-basket-edit]').first().click();await home.locator('[data-swing-field="gateWidthMm"]').fill('3.75');
  const read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k=>k.startsWith('kd-v2-basket-recovery-v2:')))));
  const before=await read();expect(before.items).toHaveLength(2);expect(before.edit.fields.gateWidthMm).toBe('3750');expect(before.items[0].draft.gateWidthMm).toBe('3650');
  await page.evaluate(()=>sessionStorage.clear());await page.reload({waitUntil:'domcontentloaded'});await expect(home).toBeVisible({timeout:20000});
  await expect(page.locator('#networkBadge')).toContainText('Офлайн');await home.locator('.kd-v2-start [data-v2-action="measure"]').click();
  await expect(home.locator('[data-basket-line]')).toHaveCount(2);await expect(home.locator('[data-basket-save]')).toHaveCount(0);
  await home.locator('[data-basket-resume-edit]').click();await expect(home.locator('[data-swing-field="gateWidthMm"]')).toHaveValue('3.75');
  await home.locator('[data-basket-add]').click();await expect(home.locator('[data-basket-line]').first()).toContainText('3,75');
  expect((await read()).id).toBe(before.id);await home.locator('[data-basket-save]').click();
  await expect(page.locator('#surveyDetailsDialog [data-saved-basket-line]')).toHaveCount(2);
  await expect(page.locator('#surveyDetailsDialog')).toContainText('3,75 × 1,8 м');
  expect(await page.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('kd-v2-basket-recovery-v2:')))).toEqual([]);
 }finally{await context.setOffline(false)}
});


test('stage 3 swing dimensions use calculated leaves, preserve clear openings and never release production',async({page})=>{
 await login(page,'zamer');
 const result=await page.evaluate(async()=>{
  const {swingDimensionModel,swingFramePlan}=await import('./v2-swing-frame.js');
  const inputs=[{}, {gapMode:'excel',gateWidthMm:3651}, {product:'gate',gateWidthMm:3350}, {product:'wicket',wicketWidthMm:950},{wicketType:'builtIn',profile:'60x40x2',gapMode:'excel',gateWidthMm:3400,wicketHeightMm:1700}];
  const models=inputs.map(input=>({model:swingDimensionModel(input),leaves:swingFramePlan(input).leaves}));
  let rejected=false;try{swingDimensionModel({gateWidthMm:0})}catch{rejected=true}
  return {models,rejected};
 });
 expect(result.rejected).toBe(true);
 for(const {model,leaves} of result.models){
  expect(model.unit).toBe('mm');expect(model.canReleaseProduction).toBe(false);
  expect(model.leaves.map(l=>[l.kind,l.widthMm,l.heightMm])).toEqual(leaves.map(l=>[l.kind,l.width,l.height]));
  for(const o of model.openings)expect(o.leafWidthSumMm+o.totalGapMm).toBe(o.clearMm);
 }
 expect(result.models[0].model.leaves.map(l=>l.widthMm)).toEqual([1670,1670,960]);
 expect(result.models[0].model.openings.map(o=>o.totalGapMm)).toEqual([60,40]);
 expect(result.models[1].model.leaves[0].widthMm).toBe(1815.5);
 expect(result.models[1].model.openings[0].totalGapMm).toBe(20);
 expect(result.models[4].model.openings.map(o=>o.kind)).toEqual(['gate','embeddedWicket']);
 const home=page.locator('#v2HomeScreen');
 await home.locator('[data-v2-action="catalog"]').click();await home.locator('[data-v2-action="frames"]').click();
 await home.locator('[data-basket-add]').click();await home.locator('[data-basket-save]').click();
 const dialog=page.locator('#surveyDetailsDialog');
 await dialog.locator('[data-saved-swing-drawing] summary').click();
 await expect(dialog.locator('[data-swing-opening="gate"]')).toContainText('3 400');
 await expect(dialog.locator('[data-swing-dimension-leaf]').first()).toContainText('1 670');
 await expect(dialog.locator('[data-swing-dimension-leaf] svg')).toHaveCount(3);
 await dialog.locator('[data-swing-view="volume"]').click();
 await expect(dialog.locator('[data-swing-volume-views]')).toBeVisible();
 await expect(dialog.locator('[data-swing-front-views]')).toBeHidden();
 await expect(dialog.locator('[data-swing-envelope-leaf]').first()).toContainText('1 670');
 await expect(dialog.locator('[data-swing-envelope-leaf] svg')).toHaveCount(3);
 await dialog.locator('[data-swing-view="front"]').click();
 await expect(dialog.locator('[data-swing-front-views]')).toBeVisible();
 await dialog.locator('[data-restore-basket]').click();
 await home.locator('[data-basket-edit]').first().click();await home.locator('[data-swing-field="gateWidthMm"]').fill('3.7');
 await home.locator('[data-basket-add]').click();await home.locator('[data-basket-save]').click();
 await dialog.locator('[data-saved-swing-drawing] summary').click();
 await expect(dialog.locator('[data-swing-opening="gate"]')).toContainText('3 700');
 await expect(dialog.locator('[data-swing-dimension-leaf]').first()).toContainText('1 820');
 await dialog.locator('[data-swing-view="volume"]').click();
 await expect(dialog.locator('[data-swing-envelope-leaf]').first()).toContainText('1 820');
 await expect(dialog.locator('[data-saved-basket-line]')).toHaveCount(1);
});


test('stage 3 sliding dimensions follow a saved draft across offline editing',async({page,context})=>{
 test.setTimeout(90000);
 await login(page,'zamer');const home=page.locator('#v2HomeScreen');
 await expect.poll(()=>page.evaluate(async()=>Boolean((await navigator.serviceWorker.getRegistration('./'))?.active)),{timeout:20000}).toBe(true);
 await page.reload();await expect(home).toBeVisible({timeout:20000});
 await expect.poll(()=>page.evaluate(()=>Boolean(navigator.serviceWorker.controller)),{timeout:15000}).toBe(true);
 await context.setOffline(true);
 try{
  await home.locator('[data-v2-action="catalog"]').click();await home.locator('[data-v2-action="sliding"]').click();
  await home.locator('[data-product-field="widthMm"]').fill('4');await home.locator('[data-product-field="heightMm"]').fill('1.8');
  await home.locator('[data-basket-add]').click();await home.locator('[data-basket-save]').click();
  const dialog=page.locator('#surveyDetailsDialog'),view=dialog.locator('[data-saved-sliding-drawing]');
  await view.locator('summary').click();
  await expect(view.locator('[data-sliding-dimension="opening"] b')).toHaveText('4 м');
  await expect(view.locator('[data-sliding-dimension="frame-height"] b')).toHaveText('1,74 м');
  await expect(view.locator('[data-sliding-dimension="input-height"] b')).toHaveText('1,8 м');
  await expect(view.locator('[data-sliding-dimension="beam-height"] b')).toHaveText('60 мм');
  await expect(view.locator('[data-sliding-beam-envelope]')).toHaveAttribute('data-length-mm','6000');
  await expect(view.locator('[data-sliding-dimension="rollback-envelope"] b')).toHaveText('6 м');
  await expect(view.locator('[data-sliding-dimension="tail"] b')).toHaveText('2 м');
  await expect(view.locator('[data-sliding-dimension="beam"] b')).toHaveText('6 м');
  await expect(view.locator('[data-sliding-dimension-svg]')).toBeVisible();
  await dialog.locator('[data-restore-basket]').click();await home.locator('[data-basket-edit]').first().click();
  await home.locator('[data-product-field="widthMm"]').fill('4.5');await home.locator('[data-product-field="tail"]').selectOption('triangle');
  await home.locator('[data-basket-add]').click();await home.locator('[data-basket-save]').click();
  await view.locator('summary').click();
  await expect(view.locator('[data-sliding-dimension="full"] b')).toHaveText('6,75 м');
  await expect(view.locator('[data-sliding-dimension="beam"] b')).toHaveText('7 м');
  await expect(view.locator('[data-sliding-dimension="tail-top"] b')).toHaveText('0,3 м');
  await expect(view.locator('[data-sliding-dimension="beam-surplus"] b')).toHaveText('0,25 м');
  await expect(view.locator('[data-sliding-beam-envelope]')).toHaveAttribute('data-length-mm','6750');
  await expect(dialog.locator('[data-saved-basket-line]')).toHaveCount(1);
  await expect(dialog).toContainText('цены не подтверждены');
 }finally{await context.setOffline(false)}
});


test('stage 3 forged dimensions retain exact catalogue identity and known support positions',async({page,context})=>{
 test.setTimeout(90000);
 await login(page,'zamer');const home=page.locator('#v2HomeScreen');
 const models=await page.evaluate(async()=>{
  const {artGateDimensionModel,artFenceDimensionModel}=await import('./v2-art-dimensions.js');
  const {ART_GATE_CATALOG}=await import('./v2-art-gates.js');
  const all=ART_GATE_CATALOG.map(r=>artGateDimensionModel({article:r.article,dimensions:{gateWidthMm:3851,gateHeightMm:1900,wicketWidthMm:950,wicketHeightMm:1750}}));
  const fences=['new','existing','mixed'].map(supportMode=>artFenceDimensionModel({article:'<test>',count:3,sectionWidthMm:1250,postSizeMm:80,supportMode,manualNewPosts:1}));
  let rejects=0;for(const fn of [()=>artGateDimensionModel({article:'unknown'}),()=>artFenceDimensionModel({count:0})])try{fn()}catch{rejects++}
  return {all,fences,rejects};
 });
 expect(models.all).toHaveLength(38);
 expect(models.all.every(m=>m.envelopes[0].widthMm===3851&&m.envelopes[1].widthMm===950&&!m.ornamentVerified&&!m.canReleaseProduction)).toBe(true);
 expect(models.fences[0].outerLengthMm).toBe(4070);
 expect(models.fences[0].sections.map(s=>[s.fromMm,s.toMm])).toEqual([[80,1330],[1410,2660],[2740,3990]]);
 expect(models.fences[0].posts.at(-1).toMm).toBe(4070);
 expect(models.fences.slice(1).every(m=>m.outerLengthMm===null&&m.posts===null&&m.sections.every(s=>s.fromMm===null))).toBe(true);
 expect(models.rejects).toBe(2);
 await expect.poll(()=>page.evaluate(async()=>Boolean((await navigator.serviceWorker.getRegistration('./'))?.active)),{timeout:20000}).toBe(true);
 await page.reload();await expect(home).toBeVisible({timeout:20000});
 await expect.poll(()=>page.evaluate(()=>Boolean(navigator.serviceWorker.controller)),{timeout:15000}).toBe(true);
 await context.setOffline(true);
 try{
  await home.locator('[data-v2-action="catalog"]').click();
  await home.locator('[data-v2-action="artGates"]').click();await home.locator('[data-art-article="Арт.6"]').click();
  await home.locator('[data-art-field="gateWidthMm"]').fill('3.851');await home.locator('[data-basket-add]').click();
  await home.locator('[data-basket-back]').click();await home.locator('[data-v2-action="artFences"]').click();
  await home.locator('[data-art-fence-field="article"]').fill('Тест секции');
  await home.locator('[data-art-fence-field="sectionWidthMm"]').fill('1.25');
  await home.locator('[data-art-fence-field="count"]').fill('3');
  await home.locator('[data-art-fence-field="supportMode"]').selectOption('new');
  await home.locator('[data-basket-add]').click();await home.locator('[data-basket-save]').click();
  const dialog=page.locator('#surveyDetailsDialog'),gate=dialog.locator('[data-art-kind="artGates"]'),fence=dialog.locator('[data-art-kind="artFences"]');
  await gate.locator('summary').click();await expect(gate.locator('[data-art-envelope="Ворота"]')).toContainText('3,851');
  await expect(gate).toContainText('Арт.6');await expect(gate).toContainText('Не для производства');
  await fence.locator('summary').click();await expect(fence.locator('[data-art-dimension="outer"]')).toContainText('4,07 м');
  await expect(dialog.locator('[data-saved-basket-line]')).toHaveCount(2);
  await dialog.locator('[data-restore-basket]').click();await home.locator('[data-basket-edit]').last().click();
  await home.locator('[data-art-fence-field="supportMode"]').selectOption('existing');
  await home.locator('[data-basket-add]').click();await home.locator('[data-basket-save]').click();
  await fence.locator('summary').click();await expect(fence.locator('[data-art-dimension="outer"]')).toContainText('Нужны размеры готовых опор');
  await expect(dialog.locator('[data-saved-basket-line]')).toHaveCount(2);
 }finally{await context.setOffline(false)}
});


test('stage 3 fence geometry preserves source span groups and opening positions without inventing site angles',async({page,context})=>{
 test.setTimeout(90000);
 await login(page,'zamer');const home=page.locator('#v2HomeScreen');
 const results=await page.evaluate(async()=>{
  const {fenceDimensionModel}=await import('./v2-fence-dimensions.js');
  const {picketSitePlan}=await import('./v2-pickets.js');
  const {profileFencePlan}=await import('./v2-profile-fence.js');
  const common={lengthMm:12000,heightMm:1800,gateMm:3400,wicketMm:1000,openingStartMm:1000,fit:true};
  const cases=[{},common,{...common,shareOpeningPost:false,betweenMm:1200},{...common,gateMm:0},{...common,wicketMm:0},{...common,openingStartMm:0},{...common,openingStartMm:7300},{...common,type:'horizontal-double'}];
  const models=cases.map(d=>{
   const sides={'А':d},q=picketSitePlan(sides,{});
   return {model:fenceDimensionModel('pickets',{sides,corners:{}}),summary:q.summary};
  });
  const corners=fenceDimensionModel('pickets',{sides:{'А':{},'Б':{}},corners:{'АБ':true}});
  const sheets=['between','continuous'].map(sheetMode=>{
   const d={...common,sheetMode};return {model:fenceDimensionModel('profileFence',d),plan:profileFencePlan(d).plan};
  });
  const explicit=['pickets','profileFence'].flatMap(kind=>[true,false].flatMap(shareOpeningPost=>['gateFirst','wicketFirst'].map(openingOrder=>{
   const d={...common,shareOpeningPost,betweenMm:1200,openingOrder};
   const make=x=>kind==='pickets'?fenceDimensionModel(kind,{sides:{'А':x},corners:{}}):fenceDimensionModel(kind,x);
   return {kind,shareOpeningPost,openingOrder,model:make(d),legacy:make({...d,openingOrder:'unknown'})};
  })));
  return {models,corners,sheets,explicit};
 });
 for(const {model,summary} of results.models){
  const side=model.sides[0],all=[...side.spans,...side.posts,...side.openings].sort((a,b)=>a.fromMm-b.fromMm);
  expect(all[0].fromMm).toBeCloseTo(0,6);
  expect(all.at(-1).toMm).toBeCloseTo(side.lengthMm,6);
  for(let i=1;i<all.length;i++)expect(all[i].fromMm).toBeCloseTo(all[i-1].toMm,6);
  expect(side.spans.length).toBe(summary.spans);
  expect(model.front).toBe(summary.front);expect(model.back).toBe(summary.back);
  expect(model.canReleaseProduction).toBe(false);
 }
 const gate=results.models[1].model.sides[0];
 expect(gate.openings.map(o=>[o.role,Math.round(o.fromMm),Math.round(o.widthMm)])).toEqual([['gate',1100,3400],['wicket',4600,1000]]);
 expect(gate.openingOrderVerified).toBe(false);
 for(const {model,legacy,openingOrder,shareOpeningPost} of results.explicit){
  const side=model.sides[0],old=legacy.sides[0],both=openingOrder==='wicketFirst';
  expect(side.openingOrderVerified).toBe(true);
  expect(side.openings.map(o=>[o.role,Math.round(o.fromMm),Math.round(o.widthMm)])).toEqual(both?[['wicket',1100,1000],['gate',shareOpeningPost?2200:3500,3400]]:[['gate',1100,3400],['wicket',shareOpeningPost?4600:5900,1000]]);
  expect(side.lengthMm).toBe(old.lengthMm);expect(model.normalPosts).toBe(legacy.normalPosts);expect(model.openingPosts).toBe(legacy.openingPosts);
  expect(model.front).toBe(legacy.front);expect(model.back).toBe(legacy.back);expect(model.sheets).toBe(legacy.sheets);
  const all=[...side.posts,...side.spans,...side.openings].sort((a,b)=>a.fromMm-b.fromMm);
  for(let i=1;i<all.length;i++)expect(all[i].fromMm).toBeCloseTo(all[i-1].toMm,6);
 }
 expect(results.models[2].model.sides[0].groups.some(g=>g.key==='between-openings')).toBe(true);
 expect(results.corners.sharedCorners).toBe(1);
 expect(results.corners.sides.map(s=>s.sideId)).toEqual(['А','Б']);
 for(const {model,plan} of results.sheets){expect(model.sheets).toBe(plan.sheets);expect(model.sides[0].sheetMode).toBe(plan.sheetMode);expect(model.sides[0].groups.reduce((n,g)=>n+g.coveredWidthMm,0)).toBeCloseTo(plan.coveredWidthMm,6)}
 await expect.poll(()=>page.evaluate(async()=>Boolean((await navigator.serviceWorker.getRegistration('./'))?.active)),{timeout:20000}).toBe(true);
 await page.reload();await expect(home).toBeVisible({timeout:20000});
 await expect.poll(()=>page.evaluate(()=>Boolean(navigator.serviceWorker.controller)),{timeout:15000}).toBe(true);
 await context.setOffline(true);
 try{
  await home.locator('[data-v2-action="catalog"]').click();await home.locator('[data-v2-action="pickets"]').click();
  await home.locator('[data-picket-side="Б"]').click();await home.locator('[data-picket-field="lengthMm"]').fill('15');
  await home.locator('[data-basket-add]').click();await home.locator('[data-basket-back]').click();await home.locator('[data-v2-action="profileFence"]').click();
  await home.locator('[data-profile-field="lengthMm"]').fill('14');await home.locator('[data-basket-add]').click();await home.locator('[data-basket-save]').click();
  const dialog=page.locator('#surveyDetailsDialog'),pickets=dialog.locator('[data-fence-kind="pickets"]'),profile=dialog.locator('[data-fence-kind="profileFence"]');
  await pickets.locator('summary').click();await expect(pickets.locator('[data-fence-dimension-side]')).toHaveCount(2);
  await expect(pickets.locator('[data-fence-dimension-side="Б"]')).toContainText('15 м');
  await profile.locator('summary').click();await expect(profile.locator('svg')).toBeVisible();await expect(profile).toContainText('14 м');
  await expect(profile).toContainText('Высота 1,8 м');await expect(profile).toContainText('обшиваемая длина 13,44 м');
  await expect(dialog.locator('[data-saved-basket-line]')).toHaveCount(2);
 }finally{await context.setOffline(false)}
});


test('stage 3 canopy views preserve calculated truss axes and roof dimensions offline',async({page,context})=>{
 test.setTimeout(90000);await login(page,'zamer');const home=page.locator('#v2HomeScreen');
 const results=await page.evaluate(async()=>{
  const {canopyDimensionModel,canopyPlan}=await import('./v2-canopy.js');
  const inputs=[{}, {coverage:'Профнастил'}, {coverage:'Без покрытия'}, {trussType:'Вертикальная'}, {trussType:'Усиленная'}, {existingPosts:2,beamsExisting:true}, {postsNeeded:false}, {installType:'Закладные'}];
  let rejects=0;try{canopyDimensionModel({riseMm:100})}catch{rejects++}
  return {models:inputs.map(input=>({m:canopyDimensionModel(input),p:canopyPlan(input).plan})),rejects};
 });
 expect(results.rejects).toBe(1);
 for(const {m,p} of results.models){
  expect(m.truss.widthMm).toBe(p.widthMm);expect(m.truss.postSpanMm).toBe(p.postSpanMm);expect(m.truss.count).toBe(p.trusses);
  expect(m.truss.upperArcMm).toBe(p.spec.geometry.upperArcMm);
  expect(m.truss.members.length).toBe(p.spec.membersPerTruss-2);
  expect(m.posts).toBe(p.posts);expect(m.canReleaseProduction).toBe(false);expect(m.structuralVerified).toBe(false);
  expect(JSON.stringify(m)).not.toMatch(/"cost"|"profit"|"price"/);
  if(m.nominalPostRow)expect(m.nominalPostRow.at(-1).toMm).toBeCloseTo(m.lengthMm,5);
 }
 expect(results.models[0].m.truss.widthMm).toBe(3700);
 expect(results.models[0].m.roof).toEqual({type:'Поликарбонат',widthMm:3900,lengthMm:8800,arcMm:results.models[0].p.roof.arcMm});
 expect(results.models[0].m.postLengthMm).toBe(2800);expect(results.models[0].m.nominalPostRow).toHaveLength(4);
 expect(results.models[2].m.roof).toBeNull();expect(results.models[5].m.nominalPostRow).toBeNull();expect(results.models[6].m.nominalPostRow).toBeNull();expect(results.models[7].m.postLengthMm).toBe(2100);
 await expect.poll(()=>page.evaluate(async()=>Boolean((await navigator.serviceWorker.getRegistration('./'))?.active)),{timeout:20000}).toBe(true);
 await page.reload();await expect(home).toBeVisible({timeout:20000});
 await expect.poll(()=>page.evaluate(()=>Boolean(navigator.serviceWorker.controller)),{timeout:15000}).toBe(true);
 await context.setOffline(true);
 try{
  await home.locator('[data-v2-action="catalog"]').click();await home.locator('[data-v2-action="canopy"]').click();
  await home.locator('[data-basket-add]').click();await home.locator('[data-basket-save]').click();
  const dialog=page.locator('#surveyDetailsDialog'),view=dialog.locator('[data-saved-canopy-drawing]');
  await view.locator('summary').click();await expect(view.locator('[data-canopy-dimension-view]')).toHaveCount(2);
  await expect(view.locator('[data-canopy-dimension="truss-width"] b')).toHaveText('3,7 м');
  await expect(view.locator('[data-canopy-dimension="roof-length"] b')).toHaveText('8,8 м');
  await dialog.locator('[data-restore-basket]').click();await home.locator('[data-basket-edit]').first().click();
  await home.locator('[data-canopy-field="coverage"]').selectOption('Без покрытия');
  await home.locator('[data-basket-add]').click();await home.locator('[data-basket-save]').click();
  await view.locator('summary').click();await expect(view.locator('[data-canopy-dimension="roof"] b')).toHaveText('Без покрытия');
  await expect(dialog.locator('[data-saved-basket-line]')).toHaveCount(1);
 }finally{await context.setOffline(false)}
});


test('stage 3 common geometry contract keeps all seven product identities and local coordinate systems',async({page,context})=>{
 test.setTimeout(90000);await login(page,'zamer');
 const result=await page.evaluate(async()=>{
  const {objectGeometryManifest,productGeometryView}=await import('./v2-geometry.js');
  const items=[
   {id:'g1',kind:'frames',draft:{gateWidthMm:3651,gapMode:'excel'}},
   {id:'g2',kind:'sliding',draft:{widthMm:4500}},
   {id:'g3',kind:'artGates',draft:{article:'Арт.6'}},
   {id:'g4',kind:'artFences',draft:{count:3,supportMode:'new'}},
   {id:'g5',kind:'pickets',draft:{version:2,sides:{'А':{},'Б':{}},corners:{'АБ':true}}},
   {id:'g6',kind:'profileFence',draft:{}},
   {id:'g7',kind:'canopy',draft:{}}
  ];
  const before=JSON.stringify(items),manifest=objectGeometryManifest(items);
  let rejected=0;
  for(const fn of [()=>objectGeometryManifest([items[0],items[0]]),()=>productGeometryView({id:'unknown',kind:'constructor',draft:{}}),()=>productGeometryView({id:'bad',kind:'frames',draft:null})])try{fn()}catch{rejected++}
  const mixed=objectGeometryManifest([items[0],{id:'bad',kind:'artGates',draft:{article:'missing'}}]);
  const edited=productGeometryView({...items[0],draft:{...items[0].draft,gateWidthMm:3700}});
  return {manifest,unchanged:JSON.stringify(items)===before,rejected,mixed,edited};
 });
 expect(result.unchanged).toBe(true);expect(result.rejected).toBe(3);
 expect(result.manifest.version).toBe(1);expect(result.manifest.coordinateSystem).toBe('product-local');expect(result.manifest.siteLayoutVerified).toBe(false);
 expect(result.manifest.entries.map(e=>e.itemId)).toEqual(['g1','g2','g3','g4','g5','g6','g7']);
 for(const e of result.manifest.entries){expect(e.error).toBeNull();expect(e.geometry.unit).toBe('mm');expect(e.geometry.canReleaseProduction).toBe(false);expect(e.geometry.itemId).toBe(e.itemId)}
 expect(result.manifest.entries[0].geometry.model.leaves[0].widthMm).toBe(1815.5);
 expect(result.edited.itemId).toBe('g1');expect(result.edited.model.leaves[0].widthMm).toBe(1840);
 expect(result.manifest.entries[4].geometry.model.sides).toHaveLength(2);
 expect(result.mixed.entries[0].geometry).not.toBeNull();expect(result.mixed.entries[1].geometry).toBeNull();
 expect(JSON.stringify(result.manifest)).not.toMatch(/"cost"|"price"|"profit"|"draft"|"configuration"/);
 const home=page.locator('#v2HomeScreen');
 await expect.poll(()=>page.evaluate(async()=>Boolean((await navigator.serviceWorker.getRegistration('./'))?.active)),{timeout:20000}).toBe(true);
 await page.reload();await expect(home).toBeVisible({timeout:20000});
 await expect.poll(()=>page.evaluate(()=>Boolean(navigator.serviceWorker.controller)),{timeout:15000}).toBe(true);
 await context.setOffline(true);
 try{
  await home.locator('[data-v2-action="catalog"]').click();await home.locator('[data-v2-action="canopy"]').click();await home.locator('[data-basket-add]').click();
  await home.locator('[data-basket-back]').click();await home.locator('[data-v2-action="frames"]').click();await home.locator('[data-basket-add]').click();await home.locator('[data-basket-save]').click();
  const dialog=page.locator('#surveyDetailsDialog');
  await expect(dialog).toBeVisible();
  const schemes=dialog.locator('[data-geometry-item]');
  await expect(schemes).toHaveCount(2);
  await expect(schemes.nth(0)).toHaveAttribute('data-geometry-kind','canopy');
  await expect(schemes.nth(1)).toHaveAttribute('data-geometry-kind','frames');
  await dialog.locator('[data-saved-canopy-drawing] summary').click();await expect(dialog.locator('[data-canopy-dimension-view]')).toHaveCount(2);
  await dialog.locator('[data-saved-swing-drawing] summary').click();await expect(dialog.locator('[data-swing-dimension-leaf]').first()).toBeVisible();
  await expect(dialog.locator('[data-saved-basket-line]')).toHaveCount(2);
 }finally{await context.setOffline(false)}
});


test('stage 3 explicit site placements preserve local lengths and do not mirror or infer missing sides',async({page})=>{
 await login(page,'zamer');
 const r=await page.evaluate(async()=>{
  const {siteGeometryView}=await import('./v2-site-geometry.js');
  const items=[{id:'f1',kind:'pickets',draft:{version:2,sides:{'А':{lengthMm:12000},'Б':{lengthMm:10000},'В':{lengthMm:8000}},corners:{}}},{id:'f2',kind:'profileFence',draft:{lengthMm:5000}},{id:'g1',kind:'frames',draft:{}}];
  const placements=[{itemId:'f1',sideId:'А',xMm:0,yMm:0,angleDeg:0},{itemId:'f1',sideId:'Б',xMm:12000,yMm:0,angleDeg:90},{itemId:'f2',sideId:'А',xMm:2000,yMm:3000,angleDeg:30}];
  const before=JSON.stringify({items,placements}),view=siteGeometryView(items,placements);
  let rejects=0;
  for(const x of [[placements[0],placements[0]],[{...placements[0],sideId:'Г'}],[{...placements[0],angleDeg:undefined}],[{...placements[0],xMm:'0'}],[{...placements[0],itemId:'g1'}]])try{siteGeometryView(items,x)}catch{rejects++}
  const empty=siteGeometryView(items),changed=siteGeometryView([{...items[0],draft:{...items[0].draft,sides:{...items[0].draft.sides,'А':{lengthMm:13000}}}},...items.slice(1)],placements);
  return {view,rejects,empty,changed,unchanged:JSON.stringify({items,placements})===before};
 });
 expect(r.unchanged).toBe(true);expect(r.rejects).toBe(5);
 expect(r.view.placed).toHaveLength(3);
 expect(r.view.placed[0].end).toEqual({xMm:12000,yMm:0});
 expect(r.view.placed[1].end.xMm).toBeCloseTo(12000,5);expect(r.view.placed[1].end.yMm).toBeCloseTo(10000,5);
 expect(r.view.placed[2].end.xMm).toBeCloseTo(2000+5000*Math.cos(Math.PI/6),5);
 expect(r.view.placed[2].end.yMm).toBeCloseTo(5500,5);
 for(const side of r.view.placed){
  expect(Math.hypot(side.end.xMm-side.start.xMm,side.end.yMm-side.start.yMm)).toBeCloseTo(side.lengthMm,5);
  for(const e of [...side.spans,...side.posts,...side.openings])expect(Math.hypot(e.to.xMm-e.from.xMm,e.to.yMm-e.from.yMm)).toBeCloseTo(e.widthMm,5);
 }
 expect(r.view.unplacedSides.filter(e=>e.itemId==='f1')).toEqual([{itemId:'f1',sideId:'В',lengthMm:8000}]);
 expect(r.view.unplacedSides.some(e=>e.itemId==='g1'&&e.sideId==='gate')).toBe(true);expect(r.view.unplacedProducts).toEqual([]);
 expect(r.view.siteLayoutVerified).toBe(false);expect(r.view.canReleaseProduction).toBe(false);
 expect(r.empty.placed).toHaveLength(0);expect(r.empty.unplacedSides.filter(e=>e.itemId!=='g1')).toHaveLength(4);
 expect(r.changed.placed[0].end.xMm).toBe(13000);
 expect(r.changed.placed[1].start.xMm).toBe(12000); // measured start does not silently move
});


test('stage 3 tapping a saved gate leaf or fence side opens existing editor offline without duplicate items',async({page,context})=>{
 test.setTimeout(90000);await login(page,'zamer');const home=page.locator('#v2HomeScreen');
 await expect.poll(()=>page.evaluate(async()=>Boolean((await navigator.serviceWorker.getRegistration('./'))?.active)),{timeout:20000}).toBe(true);
 await page.reload();await expect(home).toBeVisible({timeout:20000});
 await expect.poll(()=>page.evaluate(()=>Boolean(navigator.serviceWorker.controller)),{timeout:15000}).toBe(true);
 await context.setOffline(true);
 try{
  await home.locator('[data-v2-action="catalog"]').click();await home.locator('[data-v2-action="frames"]').click();await home.locator('[data-basket-add]').click();
  await home.locator('[data-basket-back]').click();await home.locator('[data-v2-action="pickets"]').click();
  await home.locator('[data-picket-side="Б"]').click();await home.locator('[data-picket-field="lengthMm"]').fill('15');await home.locator('[data-basket-add]').click();await home.locator('[data-basket-save]').click();
  const dialog=page.locator('#surveyDetailsDialog'),swing=dialog.locator('[data-saved-swing-drawing]'),fence=dialog.locator('[data-fence-kind="pickets"]');
  await expect(dialog).toBeVisible();const id=await swing.getAttribute('data-geometry-item');
  await swing.locator('summary').click();await swing.locator('[data-swing-front-views] [data-geometry-target="wicket"]').click();
  const wicket=home.locator('[data-swing-field="wicketWidthMm"]');await expect(wicket).toBeVisible();await expect(wicket).toBeFocused();
  await wicket.fill('1.1');await home.locator('[data-basket-add]').click();await home.locator('[data-basket-save]').click();
  await expect(dialog).toBeVisible();await expect(swing).toHaveAttribute('data-geometry-item',id);
  await swing.locator('summary').click();await expect(swing.locator('[data-swing-opening="wicket"]')).toContainText('1 100');
  await fence.locator('summary').click();await fence.locator('[data-fence-dimension-side="А"] [data-geometry-side-edit="main"]').click();
  await expect(home.locator('[data-picket-side="А"]')).toHaveAttribute('aria-pressed','true');
  await home.locator('[data-picket-field="lengthMm"]').fill('13');await home.locator('[data-basket-add]').click();await home.locator('[data-basket-save]').click();
  await expect(dialog).toBeVisible();await fence.locator('summary').click();
  await expect(fence.locator('[data-fence-dimension-side="А"]')).toContainText('13 м');
  await expect(fence.locator('[data-fence-dimension-side="Б"]')).toContainText('15 м');
  await expect(dialog.locator('[data-saved-basket-line]')).toHaveCount(2);
 }finally{await context.setOffline(false)}
});


test('stage 3 live swing dimension views follow editor inputs before any survey is saved, including offline recovery',async({page,context})=>{
 test.setTimeout(90000);await login(page,'zamer');const home=page.locator('#v2HomeScreen');
 await expect.poll(()=>page.evaluate(async()=>Boolean((await navigator.serviceWorker.getRegistration('./'))?.active)),{timeout:20000}).toBe(true);
 await page.reload();await expect(home).toBeVisible({timeout:20000});
 await expect.poll(()=>page.evaluate(()=>Boolean(navigator.serviceWorker.controller)),{timeout:15000}).toBe(true);
 await context.setOffline(true);
 try{
  const open=async()=>{await home.locator('[data-v2-action="catalog"]').click();await home.locator('[data-v2-action="frames"]').click()};
  await open();
  const sketch=home.locator('[data-swing-sketch]'),leaf=sketch.locator('[data-swing-live-leaf]'),details=home.locator('[data-swing-live-details]'),sheet=details.locator('[data-swing-live-sheet]');
  const width=home.locator('[data-swing-field="gateWidthMm"]');
  await expect(leaf).toHaveCount(3);await expect(leaf.first()).toHaveAttribute('data-width-mm','1670');
  await expect(details).not.toHaveAttribute('open','');
  await home.locator('[data-swing-advanced] summary').click();
  await home.locator('[data-swing-field="gapMode"]').selectOption('excel');await width.fill('3.651');
  await expect(leaf.nth(0)).toHaveAttribute('data-width-mm','1815.5');await expect(leaf.nth(1)).toHaveAttribute('data-width-mm','1815.5');
  await expect(leaf.first().locator('[data-swing-live-width]')).toHaveText('1 815,5');
  await details.locator('summary').first().click();await expect(sheet.locator('[data-swing-dimension-leaf]')).toHaveCount(3);
  await expect(sheet.locator('[data-swing-opening="gate"]')).toContainText('3 651');
  await expect(sheet.locator('[data-swing-dimension-leaf]').first()).toContainText('1 815,5');
  for(const profile of ['40x40x2','60x40x2','40x25x2']){
   await home.locator('[data-swing-field="profile"]').selectOption(profile);
   await expect(leaf.first()).toHaveAttribute('data-width-mm','1815.5');
   await expect(sheet.locator('[data-swing-dimension-leaf]').first()).toContainText('1 815,5');
  }
  await sheet.locator('[data-swing-view="volume"]').click();await width.fill('3.7');
  await expect(sheet.locator('[data-swing-volume-views]')).toBeVisible();await expect(sheet.locator('[data-swing-envelope-leaf]').first()).toContainText('1 840');
  await width.fill('0');await expect(sketch.locator('svg')).toHaveCount(0);await expect(sheet.locator('svg')).toHaveCount(0);await expect(sheet).toContainText('Эскиз недоступен');
  await width.fill('3.651');await expect(leaf.first()).toHaveAttribute('data-width-mm','1815.5');await expect(sheet.locator('[data-swing-dimension-leaf]').first()).toContainText('1 815,5');
  await home.locator('[data-swing-field="product"]').selectOption('wicket');await expect(leaf).toHaveCount(1);await expect(leaf.first()).toHaveAttribute('data-width-mm','990');
  await home.locator('[data-swing-field="product"]').selectOption('set');await expect(leaf).toHaveCount(3);
  for(const w of [320,390,430,768,1280]){
   await page.setViewportSize({width:w,height:844});
   expect(await home.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
  }
  await page.setViewportSize({width:390,height:844});
  await home.locator('[data-swing-back]').click();await page.locator('.kd-v2-nav[data-screen="surveys"]').click();await expect(page.locator('#surveyList .survey-card')).toHaveCount(0);
  await page.reload();await expect(home).toBeVisible({timeout:20000});await open();
  await expect(width).toHaveValue('3.651');await expect(leaf.first()).toHaveAttribute('data-width-mm','1815.5');
  await expect(details).not.toHaveAttribute('open','');
 }finally{await context.setOffline(false)}
});


test('stage 3 sliding dimensions update in the existing editor offline without saving a survey',async({page,context})=>{
 test.setTimeout(90000);await login(page,'zamer');const home=page.locator('#v2HomeScreen');
 await expect.poll(()=>page.evaluate(async()=>Boolean((await navigator.serviceWorker.getRegistration('./'))?.active)),{timeout:20000}).toBe(true);
 await page.reload();await expect(home).toBeVisible({timeout:20000});
 await expect.poll(()=>page.evaluate(()=>Boolean(navigator.serviceWorker.controller)),{timeout:15000}).toBe(true);
 await context.setOffline(true);
 try{
  const open=async()=>{await home.locator('[data-v2-action="catalog"]').click();await home.locator('[data-v2-action="sliding"]').click()};
  await open();
  const sketch=home.locator('[data-product-sketch]'),details=home.locator('[data-sliding-live-details]'),sheet=details.locator('[data-sliding-live-sheet]');
  const width=home.locator('[data-product-field="widthMm"]'),height=home.locator('[data-product-field="heightMm"]');
  await height.fill('1.8');
  await expect(sketch.locator('svg')).toBeVisible();await expect(sketch).toContainText('6 × 1,74 м');
  await expect(details).not.toHaveAttribute('open','');
  await details.locator('summary').click();await expect(sheet.locator('[data-sliding-dimension="beam"] b')).toHaveText('6 м');
  await width.fill('4.499');await expect(sheet.locator('[data-sliding-dimension="tail"] b')).toHaveText('1,501 м');
  await width.fill('4.5');await expect(sketch).toContainText('6,75 × 1,74 м');
  await expect(sheet.locator('[data-sliding-dimension="beam"] b')).toHaveText('7 м');
  await home.locator('[data-product-field="tail"]').selectOption('triangle');await expect(sheet.locator('[data-sliding-dimension="tail-top"] b')).toHaveText('0,3 м');
  await home.locator('[data-product-field="builtInWicket"]').check();await expect(sheet.locator('[data-sliding-dimension="wicket-width"] b')).toHaveText('1 м');await expect(sheet).toContainText('Размеры полотна, порог, стойки и зазоры не утверждены');
  await width.fill('0');await expect(sketch.locator('svg')).toHaveCount(0);await expect(sheet.locator('svg')).toHaveCount(0);await expect(sheet).toContainText('Эскиз недоступен');
  await width.fill('4.5');await expect(sheet.locator('[data-sliding-dimension="full"] b')).toHaveText('6,75 м');
  for(const w of [320,390,430,768,1280]){await page.setViewportSize({width:w,height:844});expect(await home.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true)}
  await page.setViewportSize({width:390,height:844});await home.locator('[data-product-back]').click();await page.locator('.kd-v2-nav[data-screen="surveys"]').click();await expect(page.locator('#surveyList .survey-card')).toHaveCount(0);
  await page.reload();await expect(home).toBeVisible({timeout:20000});await open();
  await expect(width).toHaveValue('4.5');await expect(height).toHaveValue('1.8');await expect(sketch).toContainText('6,75 × 1,74 м');
 }finally{await context.setOffline(false)}
});

test('stage 3 live Art dimensions follow editor input offline without creating surveys or assuming existing supports',async({page,context})=>{
 test.setTimeout(90000);await login(page,'zamer');const home=page.locator('#v2HomeScreen');
 await expect.poll(()=>page.evaluate(async()=>Boolean((await navigator.serviceWorker.getRegistration('./'))?.active)),{timeout:20000}).toBe(true);
 await page.reload();await expect(home).toBeVisible({timeout:20000});
 await expect.poll(()=>page.evaluate(()=>Boolean(navigator.serviceWorker.controller)),{timeout:15000}).toBe(true);
 await context.setOffline(true);
 try{
  await home.locator('[data-v2-action="catalog"]').click();
  await home.locator('[data-v2-action="artGates"]').click();await home.locator('[data-art-article="Арт.6"]').click();
  const gate=home.locator('[data-art-live-details]'),gateSheet=gate.locator('[data-art-live-sheet]'),gateWidth=home.locator('[data-art-field="gateWidthMm"]');
  await gate.locator('summary').click();await expect(gateSheet.locator('[data-art-envelope="Ворота"]')).toContainText('3,4 × 1,8 м');
  await gateWidth.fill('3.851');await expect(gateSheet.locator('[data-art-envelope="Ворота"]')).toContainText('3,851');
  await expect(gateSheet).toContainText('Не для производства');await expect(gateSheet.locator('img')).toHaveCount(0);
  await gateWidth.fill('0');await expect(gateSheet.locator('svg')).toHaveCount(0);await expect(gateSheet).toContainText('Эскиз недоступен');
  await gateWidth.fill('3.851');await home.locator('[data-art-back]').click();await home.locator('[data-v2-action="artFences"]').click();
  const field=k=>home.locator('[data-art-fence-field="'+k+'"]'),fence=home.locator('[data-art-fence-live-details]'),sheet=fence.locator('[data-art-fence-live-sheet]');
  await fence.locator('summary').click();await field('sectionWidthMm').fill('1.25');await field('count').fill('3');
  await expect(sheet.locator('[data-art-dimension="outer"]')).toContainText('Нужны размеры готовых опор');
  await expect(home.locator('[data-art-fence-sketch] svg')).toHaveAttribute('aria-label',/расположение готовых опор неизвестно/);
  await expect(sheet.locator('svg')).toHaveCount(1);await field('supportMode').selectOption('new');
  await expect(sheet.locator('[data-art-dimension="outer"]')).toContainText('4,07 м');await expect(sheet.locator('svg')).toHaveCount(2);
  await field('supportMode').selectOption('mixed');await field('manualNewPosts').fill('1');
  await expect(sheet.locator('svg')).toHaveCount(1);await expect(sheet.locator('[data-art-dimension="outer"]')).toContainText('Нужны размеры готовых опор');
  await field('count').fill('0');await expect(sheet.locator('svg')).toHaveCount(0);await expect(home.locator('[data-art-fence-sketch] svg')).toHaveCount(0);
  await field('count').fill('3');
  for(const w of [320,390,430,768,1280]){await page.setViewportSize({width:w,height:844});expect(await home.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true)}
  await page.setViewportSize({width:390,height:844});await home.locator('[data-art-fence-back]').click();await page.locator('.kd-v2-nav[data-screen="surveys"]').click();await expect(page.locator('#surveyList .survey-card')).toHaveCount(0);
  await page.reload();await expect(home).toBeVisible({timeout:20000});await home.locator('[data-v2-action="catalog"]').click();await home.locator('[data-v2-action="artFences"]').click();await expect(field('sectionWidthMm')).toHaveValue('1.25');await expect(field('count')).toHaveValue('3');
  await home.locator('[data-art-fence-back]').click();await home.locator('[data-v2-action="artGates"]').click();await expect(gateWidth).toHaveValue('3.851');
 }finally{await context.setOffline(false)}
});

test('stage 3 live fence dimensions update independent sides and sheet modes before saving, including offline recovery',async({page,context})=>{
 test.setTimeout(90000);await login(page,'zamer');const home=page.locator('#v2HomeScreen');
 await expect.poll(()=>page.evaluate(async()=>Boolean((await navigator.serviceWorker.getRegistration('./'))?.active)),{timeout:20000}).toBe(true);
 await page.reload();await expect(home).toBeVisible({timeout:20000});
 await expect.poll(()=>page.evaluate(()=>Boolean(navigator.serviceWorker.controller)),{timeout:15000}).toBe(true);
 await context.setOffline(true);
 try{
  await home.locator('[data-v2-action="catalog"]').click();await home.locator('[data-v2-action="pickets"]').click();
  const pf=k=>home.locator('[data-picket-field="'+k+'"]'),pd=home.locator('[data-picket-live-details]'),ps=pd.locator('[data-picket-live-sheet]');
  await pd.locator('summary').click();
  await expect(ps.locator('[data-fence-dimension-side="А"]')).toContainText('12 м');
  await home.locator('[data-picket-side="Б"]').click();await pf('lengthMm').fill('15');
  await expect(ps.locator('[data-fence-dimension-side="Б"]')).toContainText('15 м');
  await expect(ps.locator('[data-fence-dimension-side="А"]')).toContainText('12 м');
  await home.locator('[data-picket-side="А"]').click();
  await home.getByText('Ворота и калитка на этой стороне',{exact:true}).click();
  await pf('gateMm').fill('3.4');await pf('wicketMm').fill('1');await pf('openingStartMm').fill('1');
  await expect(ps.locator('[data-fence-dimension-side="А"] [data-fence-edit="gate"]')).toHaveCount(1);
  await expect(ps.locator('[data-fence-dimension-side="А"]')).toContainText('Ворота 3,4 м');
  await expect(ps.locator('[data-fence-dimension-side="А"]')).toContainText('порядок проёмов необходимо подтвердить');
  await pf('openingOrder').selectOption('wicketFirst');
  await expect(ps.locator('[data-fence-dimension-side="А"]')).toContainText('калитка, затем ворота');
  await expect(ps.locator('[data-fence-dimension-side="А"]')).toContainText('Калитка 1 м · от начала до светового проёма 1,1 м');
  await expect(ps.locator('[data-fence-dimension-side="А"]')).not.toContainText('порядок проёмов необходимо подтвердить');
  await pf('lengthMm').fill('0');await expect(ps.locator('svg')).toHaveCount(0);await expect(ps).toContainText('Эскиз недоступен');
  await pf('lengthMm').fill('12');await expect(ps.locator('svg')).toHaveCount(2);
  await home.locator('[data-picket-back]').click();await home.locator('[data-v2-action="profileFence"]').click();
  const ff=k=>home.locator('[data-profile-field="'+k+'"]'),fd=home.locator('[data-profile-live-details]'),ss=fd.locator('[data-profile-live-sheet]');
  await fd.locator('summary').click();await expect(ss).toContainText('Листов к закупке 15');
  await ff('sheetMode').selectOption('continuous');await expect(ss).toContainText('Листов к закупке 11');
  await home.getByText('Листы и крепёж',{exact:true}).click();await ff('workingMm').fill('1300');
  await expect(ss.locator('svg')).toHaveCount(0);await ff('workingMm').fill('1140');await expect(ss.locator('svg')).toHaveCount(1);
  await home.getByText('Ворота и калитка',{exact:true}).click();await ff('gateMm').fill('3.4');await ff('wicketMm').fill('1');await ff('openingStartMm').fill('1');
  await expect(ss).toContainText('Листов к закупке 7');await expect(ss.locator('[data-fence-edit="gate"]')).toHaveCount(1);
  await ff('openingOrder').selectOption('wicketFirst');await expect(ss).toContainText('калитка, затем ворота');await expect(ss).toContainText('Листов к закупке 7');
  for(const w of [320,390,430,768,1280]){await page.setViewportSize({width:w,height:844});expect(await home.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true)}
  await page.setViewportSize({width:390,height:844});await home.locator('[data-profile-back]').click();await page.locator('.kd-v2-nav[data-screen="surveys"]').click();await expect(page.locator('#surveyList .survey-card')).toHaveCount(0);
  await page.reload();await expect(home).toBeVisible({timeout:20000});await home.locator('[data-v2-action="catalog"]').click();await home.locator('[data-v2-action="profileFence"]').click();await expect(ff('sheetMode')).toHaveValue('continuous');await expect(ff('gateMm')).toHaveValue('3.4');await expect(ff('openingOrder')).toHaveValue('wicketFirst');
  await home.locator('[data-profile-back]').click();await home.locator('[data-v2-action="pickets"]').click();await home.locator('[data-picket-side="Б"]').click();await expect(pf('lengthMm')).toHaveValue('15');await expect(pf('openingOrder')).toBeHidden();await home.locator('[data-picket-side="А"]').click();await expect(pf('openingOrder')).toHaveValue('wicketFirst');
 }finally{await context.setOffline(false)}
});

test('stage 3 live canopy views use current calculated axes and recover without saving a survey',async({page,context})=>{
 test.setTimeout(90000);await login(page,'zamer');const home=page.locator('#v2HomeScreen');
 await expect.poll(()=>page.evaluate(async()=>Boolean((await navigator.serviceWorker.getRegistration('./'))?.active)),{timeout:20000}).toBe(true);
 await page.reload();await expect(home).toBeVisible({timeout:20000});
 await expect.poll(()=>page.evaluate(()=>Boolean(navigator.serviceWorker.controller)),{timeout:15000}).toBe(true);
 await context.setOffline(true);
 try{
  await home.locator('[data-v2-action="catalog"]').click();await home.locator('[data-v2-action="canopy"]').click();
  const f=k=>home.locator('[data-canopy-field="'+k+'"]'),d=home.locator('[data-canopy-live-details]'),s=d.locator('[data-canopy-live-sheet]');
  const row=k=>s.locator('[data-canopy-dimension="'+k+'"] b');
  await d.locator('summary').click();await expect(s.locator('[data-canopy-dimension-view]')).toHaveCount(2);
  await expect(row('post-span')).toHaveText('3,4 м');await expect(row('truss-width')).toHaveText('3,7 м');await expect(row('roof-length')).toHaveText('8,8 м');
  await expect(row('rise')).toHaveText('567 мм');await expect(row('visible-height')).toHaveText('2,1 м');await expect(home.locator('[data-canopy-sketch] svg')).toContainText('3,7 м · подъём 567 мм');
  await expect(s.locator('[data-canopy-dimension-view="front"]')).toContainText('3,4 м');await expect(s.locator('[data-canopy-dimension-view="side"]')).toContainText('8,4 м');
  await f('lengthMm').fill('9');await expect(row('length')).toHaveText('9 м');await expect(row('roof-length')).toHaveText('9,4 м');
  await f('coverage').selectOption('Без покрытия');await expect(row('roof')).toHaveText('Без покрытия');await expect(row('roof-length')).toHaveCount(0);
  await home.getByText('Столбы и комплектация',{exact:true}).click();await f('existingPosts').fill('2');await expect(s).toContainText('Фактические координаты готовых опор не заданы');
  await f('lengthMm').fill('0');await expect(s.locator('svg')).toHaveCount(0);await expect(home.locator('[data-canopy-sketch] svg')).toHaveCount(0);await expect(s).toContainText('Эскиз недоступен');
  await f('lengthMm').fill('9');await expect(s.locator('svg')).toHaveCount(2);
  await f('postsNeeded').uncheck();await expect(s).toContainText('Столбы не предусмотрены комплектацией');await expect(row('post-length')).toHaveText('Опоры не предусмотрены');await f('postsNeeded').check();
  for(const w of [320,390,430,768,1280]){await page.setViewportSize({width:w,height:844});expect(await home.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true)}
  await page.setViewportSize({width:390,height:844});await home.locator('[data-canopy-back]').click();await page.locator('.kd-v2-nav[data-screen="surveys"]').click();await expect(page.locator('#surveyList .survey-card')).toHaveCount(0);
  await page.reload();await expect(home).toBeVisible({timeout:20000});await home.locator('[data-v2-action="catalog"]').click();await home.locator('[data-v2-action="canopy"]').click();
  await expect(f('lengthMm')).toHaveValue('9');await expect(f('coverage')).toHaveValue('Без покрытия');await expect(f('existingPosts')).toHaveValue('2');
  await home.locator('[data-canopy-live-details] summary').click();await expect(row('length')).toHaveText('9 м');
 }finally{await context.setOffline(false)}
});

test('stage 3 site plan renders only explicit measured sides and keeps unrelated starts unchanged',async({page})=>{
 await login(page,'zamer');
 const result=await page.evaluate(async()=>{
  const {mountSitePlan,normalizeSitePlacements,retainSitePlacements,siteGeometryView}=await import('./v2-site-geometry.js');
  const items=[{id:'one',kind:'pickets',draft:{version:2,active:'А',sides:{'А':{lengthMm:12000},'Б':{lengthMm:15000},'В':{lengthMm:10000}},corners:{}}},{id:'two',kind:'profileFence',draft:{lengthMm:14000}}];
  const placements=[{itemId:'one',sideId:'А',xMm:0,yMm:0,angleDeg:0},{itemId:'one',sideId:'Б',xMm:12000,yMm:0,angleDeg:90}];
  const root=document.createElement('div');mountSitePlan(root,items,placements);
  const output={placed:root.querySelectorAll('[data-site-placed]').length,unplaced:root.querySelectorAll('[data-site-unplaced]').length,svg:root.querySelectorAll('[data-site-plan]').length};
  const changed=structuredClone(items);changed[0].draft.sides['А'].lengthMm=13000;
  const after=siteGeometryView(changed,normalizeSitePlacements(changed,placements));
  delete changed[0].draft.sides['Б'];
  const retained=retainSitePlacements(changed,placements);
  mountSitePlan(root,items,[]);output.empty=root.querySelectorAll('[data-site-empty]').length;output.emptySvg=root.querySelectorAll('svg').length;
  let rejected=0;for(const bad of [[...placements,placements[0]],[{...placements[0],angleDeg:360}],[{...placements[0],sideId:'Г'}]])try{normalizeSitePlacements(items,bad)}catch{rejected++}
  return {output,secondStart:after.placed[1].start,retained,rejected};
 });
 expect(result.output).toEqual({placed:2,unplaced:2,svg:1,empty:1,emptySvg:0});
 expect(result.secondStart).toEqual({xMm:12000,yMm:0});expect(result.retained).toHaveLength(1);expect(result.rejected).toBe(3);
});

test('site placement is saved in the same offline basket and survey and restored with measured starts',async({page,context})=>{
 test.setTimeout(90000);await login(page,'zamer');const home=page.locator('#v2HomeScreen');
 await expect.poll(()=>page.evaluate(async()=>Boolean((await navigator.serviceWorker.getRegistration('./'))?.active)),{timeout:20000}).toBe(true);
 await page.reload();await expect(home).toBeVisible({timeout:20000});await expect.poll(()=>page.evaluate(()=>Boolean(navigator.serviceWorker.controller)),{timeout:15000}).toBe(true);
 await context.setOffline(true);
 try{
  await home.locator('[data-v2-action="catalog"]').click();await home.locator('[data-v2-action="pickets"]').click();await home.locator('[data-picket-side="Б"]').click();await home.locator('[data-basket-add]').click();
  const d=home.locator('[data-basket-site-plan]'),f=k=>d.locator('[data-site-field="'+k+'"]');
  await d.locator('summary').click();await expect(d.locator('[data-site-empty]')).toBeVisible();
  const select=d.locator('[data-site-side]');const options=await select.locator('option').evaluateAll(es=>es.map(e=>e.value));
  await select.selectOption(options[0]);await f('xMm').fill('0');await f('yMm').fill('0');await f('angleDeg').fill('0');await d.locator('[data-site-apply]').click();await expect(d.locator('[data-site-placed]')).toHaveCount(1);
  await select.selectOption(options[1]);await f('xMm').fill('12');await f('yMm').fill('0');await f('angleDeg').fill('360');await d.locator('[data-site-apply]').click();await expect(d.locator('[data-site-placed]')).toHaveCount(1);
  await f('angleDeg').fill('90');await d.locator('[data-site-apply]').click();await expect(d.locator('[data-site-placed]')).toHaveCount(2);
  const stored=await page.evaluate(()=>JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k=>k.startsWith('kd-v2-basket-recovery-v2:')))));expect(stored.sitePlacements.map(p=>[p.xMm,p.yMm,p.angleDeg])).toEqual([[0,0,0],[12000,0,90]]);
  await home.locator('[data-basket-save]').click();const dialog=page.locator('#surveyDetailsDialog'),saved=dialog.locator('[data-saved-site-plan]');
  await saved.locator('summary').click();await expect(saved.locator('[data-site-placed]')).toHaveCount(2);
  await dialog.locator('[data-restore-basket]').click();await d.locator('summary').click();await expect(d.locator('[data-site-placed]')).toHaveCount(2);
  await select.selectOption(options[1]);await expect(f('xMm')).toHaveValue('12');await expect(f('angleDeg')).toHaveValue('90');
  await d.locator('[data-site-remove]').click();await expect(d.locator('[data-site-placed]')).toHaveCount(1);
  await home.locator('[data-basket-save]').click();await saved.locator('summary').click();await expect(saved.locator('[data-site-placed]')).toHaveCount(1);
 }finally{await context.setOffline(false)}
});

test('site plan opens the original side and opening fields and preserves other measured placements',async({page,context})=>{
 test.setTimeout(90000);await login(page,'zamer');const home=page.locator('#v2HomeScreen');
 await expect.poll(()=>page.evaluate(async()=>Boolean((await navigator.serviceWorker.getRegistration('./'))?.active)),{timeout:20000}).toBe(true);
 await page.reload();await expect(home).toBeVisible({timeout:20000});await expect.poll(()=>page.evaluate(()=>Boolean(navigator.serviceWorker.controller)),{timeout:15000}).toBe(true);
 await context.setOffline(true);
 try{
  await home.locator('[data-v2-action="catalog"]').click();await home.locator('[data-v2-action="pickets"]').click();
  await home.locator('[data-picket-side="Б"]').click();await home.getByText('Ворота и калитка на этой стороне',{exact:true}).click();
  const field=k=>home.locator('[data-picket-field="'+k+'"]');await field('gateMm').fill('3.4');await field('openingStartMm').fill('1');await home.locator('[data-basket-add]').click();
  const plan=home.locator('[data-basket-site-plan]'),f=k=>plan.locator('[data-site-field="'+k+'"]'),select=plan.locator('[data-site-side]');
  await plan.locator('summary').click();await expect(select).toBeVisible();await expect.poll(()=>select.locator('option').count()).toBeGreaterThanOrEqual(2);const options=await select.locator('option').evaluateAll(es=>es.map(e=>e.value));
  for(const [i,x,a] of [[0,'0','0'],[1,'12','90']]){await select.selectOption(options[i]);await f('xMm').fill(x);await f('yMm').fill('0');await f('angleDeg').fill(a);await plan.locator('[data-site-apply]').click()}
  await expect(plan.locator('[data-site-placed]')).toHaveCount(2);
  await plan.locator('[data-site-edit-button="gate"][data-site-side-id="Б"]').click();
  await expect(field('gateMm')).toBeFocused();await expect(field('gateMm')).toHaveValue('3.4');
  await field('gateMm').fill('3.6');await home.locator('[data-basket-add]').click();await plan.locator('summary').click();
  await expect(plan.locator('[data-site-placed]')).toHaveCount(2);
  await home.locator('[data-basket-save]').click();const dialog=page.locator('#surveyDetailsDialog'),saved=dialog.locator('[data-saved-site-plan]');
  await saved.locator('summary').click();await expect(saved.locator('[data-site-edit="gate"][data-site-side-id="Б"]')).toHaveCount(1);
  await saved.locator('[data-site-edit-button="main"][data-site-side-id="А"]').click();await expect(field('lengthMm')).toBeFocused();
  await field('lengthMm').fill('13');await home.locator('[data-basket-add]').click();await plan.locator('summary').click();
  const stored=await page.evaluate(()=>JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k=>k.startsWith('kd-v2-basket-recovery-v2:')))));
  expect(stored.items).toHaveLength(1);expect(Number(stored.items[0].draft.sides['Б'].gateMm)).toBe(3600);expect(Number(stored.items[0].draft.sides['А'].lengthMm)).toBe(13000);
  expect(stored.sitePlacements.map(p=>[p.xMm,p.yMm,p.angleDeg])).toEqual([[0,0,0],[12000,0,90]]);
  await home.locator('[data-basket-save]').click();await saved.locator('summary').click();await expect(saved.locator('[data-site-placed]').first()).toContainText('13 000');
  await expect(dialog.locator('[data-saved-basket-line]')).toHaveCount(1);
 }finally{await context.setOffline(false)}
});

test('site plan allows explicit independent gate and canopy anchors without inventing installation geometry',async({page})=>{
 await login(page,'zamer');
 const r=await page.evaluate(async()=>{
  const {siteGeometryView,mountSitePlan}=await import('./v2-site-geometry.js');
  const items=[{id:'s',kind:'sliding',draft:{}},{id:'c',kind:'canopy',draft:{}},{id:'f',kind:'frames',draft:{}}];
  const placements=[{itemId:'s',sideId:'gate',xMm:0,yMm:0,angleDeg:0},{itemId:'c',sideId:'footprint',xMm:1000,yMm:2000,angleDeg:90}];
  const view=siteGeometryView(items,placements),root=document.createElement('div');mountSitePlan(root,items,placements);
  return {view,polygons:root.querySelectorAll('[data-site-footprint]').length};
 });
 expect(r.view.placed).toHaveLength(2);expect(r.view.placed[0].label).toContain('откат и хвостовик не размещены');
 expect(r.view.placed[0].footprint).toBeNull();expect(r.view.placed[1].footprint).toHaveLength(4);
 expect(r.view.placed[1].footprint[1].yMm).toBeCloseTo(10400,5);
 expect(r.view.placed[1].footprint[2].xMm).toBeCloseTo(-2400,5);expect(r.polygons).toBe(1);
 expect(r.view.unplacedSides.some(s=>s.itemId==='f'&&s.sideId==='gate')).toBe(true);expect(r.view.siteLayoutVerified).toBe(false);
});

test('all product types have explicit independent anchors or a reason for missing geometry',async({page})=>{
 await login(page,'zamer');
 const r=await page.evaluate(async()=>{
  const {siteGeometryView,normalizeSitePlacements,mountSitePlan}=await import('./v2-site-geometry.js');
  const items=[
   {id:'frames',kind:'frames',draft:{}},{id:'sliding',kind:'sliding',draft:{}},
   {id:'artGate',kind:'artGates',draft:{article:'Арт.6'}},
   {id:'artFence',kind:'artFences',draft:{count:3,supportMode:'new'}},
   {id:'pickets',kind:'pickets',draft:{}},{id:'profile',kind:'profileFence',draft:{}},
   {id:'canopy',kind:'canopy',draft:{}},{id:'existing',kind:'artFences',draft:{supportMode:'existing'}}
  ];
  const empty=siteGeometryView(items),placements=empty.unplacedSides.map((s,i)=>({itemId:s.itemId,sideId:s.sideId,xMm:i*10000,yMm:1000,angleDeg:0}));
  const clean=normalizeSitePlacements(items,placements),view=siteGeometryView(items,clean);
  const root=document.createElement('div');let targets=[];mountSitePlan(root,items,clean,{onEdit:t=>targets.push(t)});
  root.querySelector('[data-site-edit-button="main"][data-site-item="canopy"]').click();
  root.querySelector('[data-site-edit-button="wicket"][data-site-item="artGate"]').click();
  return {empty,view,targets,rendered:root.querySelectorAll('[data-site-placed]').length};
 });
 expect(new Set(r.view.placed.map(p=>p.kind)).size).toBe(7);
 expect(r.empty.unplacedProducts.map(p=>p.itemId)).toEqual(['existing']);
 expect(r.view.unplacedSides).toHaveLength(0);
 expect(r.rendered).toBe(r.view.placed.length);
 expect(r.view.placed.filter(p=>p.itemId==='artGate').map(p=>p.sideId)).toEqual(['gate','wicket']);
 expect(r.view.placed.find(p=>p.itemId==='artFence').posts).toHaveLength(4);
 expect(r.view.placed.find(p=>p.itemId==='artFence').spans).toHaveLength(3);
 expect(r.targets.map(t=>t.selector)).toEqual(['[data-canopy-field="widthMm"]','[data-art-field="wicketWidthMm"]']);
 expect(r.view.canReleaseProduction).toBe(false);
});

test('site volume uses the same placed XY points and calculated heights without invented roof or supports',async({page})=>{
 await login(page,'zamer');
 const r=await page.evaluate(async()=>{
  const {siteGeometryView,siteVolumeView,mountSitePlan}=await import('./v2-site-geometry.js');
  const items=[{id:'f',kind:'pickets',draft:{lengthMm:12000,heightMm:1800}},{id:'c',kind:'canopy',draft:{}},{id:'g',kind:'frames',draft:{}}];
  const placements=[{itemId:'f',sideId:'А',xMm:0,yMm:0,angleDeg:0},{itemId:'c',sideId:'footprint',xMm:2000,yMm:4000,angleDeg:90}];
  const plan=siteGeometryView(items,placements),before=JSON.stringify(plan),m=siteVolumeView(plan);
  const root=document.createElement('div');mountSitePlan(root,items,placements);
  const initial=root.querySelectorAll('[data-site-volume]').length;
  root.querySelector('[data-site-view="volume"]').click();const first=root.querySelector('[data-site-volume]').innerHTML;
  root.querySelector('[data-site-view="rotate"]').click();const second=root.querySelector('[data-site-volume]').innerHTML;
  root.querySelector('[data-site-view="plan"]').click();
  return {plan,m,unchanged:before===JSON.stringify(plan),initial,rotated:first!==second,hidden:root.querySelector('[data-site-volume-panel]').hidden,planVisible:root.querySelector('[data-site-plan]').style.display==='block'};
 });
 expect(r.unchanged).toBe(true);expect(r.initial).toBe(0);expect(r.rotated).toBe(true);expect(r.hidden).toBe(true);expect(r.planVisible).toBe(true);
 expect(r.m.surfaces.every(s=>!s.key.startsWith('g:'))).toBe(true);
 const canopy=r.m.surfaces.filter(s=>s.key==='c:footprint');expect(canopy.map(s=>s.role)).toEqual(['canopy-base','canopy-level','canopy-guide','canopy-guide','canopy-guide','canopy-guide']);
 expect(canopy[1].points.map(({xMm,yMm})=>({xMm,yMm}))).toEqual(r.plan.placed[1].footprint);
 expect(canopy[1].points.every(p=>p.zMm===r.plan.placed[1].heightMm)).toBe(true);
 expect(r.m.surfaces.filter(s=>s.key==='f:А').every(s=>s.points.every(p=>p.zMm===0||p.zMm===1800))).toBe(true);
 expect(r.m.canReleaseProduction).toBe(false);
});

test('offline saved geometry print preview is isolated from prices and includes measured site plan',async({page,context})=>{
 test.setTimeout(90000);await login(page,'zamer');const home=page.locator('#v2HomeScreen');
 await expect.poll(()=>page.evaluate(async()=>Boolean((await navigator.serviceWorker.getRegistration('./'))?.active)),{timeout:20000}).toBe(true);
 await page.reload();await expect(home).toBeVisible({timeout:20000});await expect.poll(()=>page.evaluate(()=>Boolean(navigator.serviceWorker.controller)),{timeout:15000}).toBe(true);
 await context.setOffline(true);
 try{
  await home.locator('[data-v2-action="catalog"]').click();await home.locator('[data-v2-action="pickets"]').click();await home.locator('[data-basket-add]').click();
  const plan=home.locator('[data-basket-site-plan]');await plan.locator('summary').click();for(const k of ['xMm','yMm','angleDeg'])await plan.locator('[data-site-field="'+k+'"]').fill('0');await plan.locator('[data-site-apply]').click();
  await home.locator('[data-basket-back]').click();await home.locator('[data-v2-action="sliding"]').click();await home.locator('[data-basket-add]').click();await home.locator('[data-basket-save]').click();
  const dialog=page.locator('#surveyDetailsDialog');await dialog.locator('[data-geometry-print]').click();const print=page.locator('#kd-geometry-print');
  await expect(print).toBeVisible();await expect(print.locator('[data-print-geometry-item]')).toHaveCount(2);await expect(print.locator('[data-print-site] [data-site-plan]')).toBeVisible();
  await expect(print).toContainText('НЕ ДЛЯ ПРОИЗВОДСТВА И МОНТАЖА');await expect(print.locator('[data-geometry-print-sheet]')).not.toContainText('₽');await expect(print.locator('[data-geometry-print-sheet] button')).toHaveCount(0);
  await expect(print.locator('.kd-print-warning')).toHaveCount(4);
  await page.emulateMedia({media:'print'});
  await expect(print.locator('[data-print-controls]')).toBeHidden();await expect(dialog).toBeHidden();await expect(print.locator('[data-print-site] [data-site-plan]')).toBeVisible();
  await page.emulateMedia({media:'screen'});
  await page.evaluate(()=>{window.print=()=>{document.documentElement.dataset.testPrint='called'}});
  await print.locator('[data-geometry-print-now]').click();await expect(page.locator('html')).toHaveAttribute('data-test-print','called');
  await print.locator('[data-geometry-print-close]').click();await expect(print).toHaveCount(0);await expect(dialog).toBeVisible();await expect(dialog.locator('[data-saved-basket-line]')).toHaveCount(2);
 }finally{await context.setOffline(false)}
});

test('economics separates planned and actual, preserves missing values, and rejects invalid private input',async({page})=>{
 await login(page,'admin');
 const r=await page.evaluate(async()=>{
  const {calculateBasketEconomics,COST_GROUPS,economicsConfigurationKey}=await import('./v2-economics.js');
  const items=[{id:'f',kind:'frames',draft:{}},{id:'s',kind:'sliding',draft:{}}];
  const costs=Object.fromEntries(COST_GROUPS.map(({key})=>[key,0]));costs.materials=100000;costs.wages=50000;
  const planned={revenue:200000,costs,sourceRevision:'synthetic-test-v1'};
  const full=[{id:'f',kind:'frames',configurationKey:economicsConfigurationKey(items[0]),planned},{id:'s',kind:'sliding',configurationKey:economicsConfigurationKey(items[1]),planned:{...planned,revenue:100000}}];
  const before=JSON.stringify({items,full}),complete=calculateBasketEconomics(items,full),partial=calculateBasketEconomics(items,[full[0]]),empty=calculateBasketEconomics(items);
  const actual=calculateBasketEconomics(items,[{...full[0],actual:{revenue:0,costs,sourceRevision:'synthetic-fact-v1'}},full[1]]);
  const invalid=[[full[0],full[0]],[{...full[0],kind:'canopy'}],[{...full[0],planned:{...planned,sourceRevision:null}}],[{...full[0],planned:{...planned,costs:{...costs,materials:-1}}}],[{...full[0],planned:{...planned,revenue:'100'}}],[{...full[0],planned:{...planned,costs:{...costs,materials:1.2}}}]];
  let rejects=0;for(const rows of invalid)try{calculateBasketEconomics(items,rows)}catch{rejects++}
  return {complete,partial,empty,actual,rejects,unchanged:before===JSON.stringify({items,full})};
 });
 expect(r.unchanged).toBe(true);expect(r.rejects).toBe(6);
 expect(r.complete.planned).toMatchObject({cost:300000,revenue:300000,result:0,complete:true});
 expect(r.complete.lines[1].planned.result).toBe(-50000);expect(r.complete.actual.result).toBeNull();
 expect(r.partial.planned).toMatchObject({cost:null,revenue:null,result:null,complete:false,missingLineIds:['s']});
 expect(r.empty.lines[0].planned.knownCost).toBeNull();expect(r.empty.planned.result).toBeNull();
 expect(r.actual.lines[0].actual.result).toBe(-150000);expect(r.actual.lines[0].actual.marginPct).toBeNull();
 expect(r.actual.actual.result).toBeNull();expect(r.complete.canIssue).toBe(false);
});

test('material quantities retain source quantities and separate usage from purchase with no invented prices',async({page})=>{
 await login(page,'admin');
 const r=await page.evaluate(async()=>{
  const {basketMaterialQuantities}=await import('./v2-material-quantities.js');
  const {profileFencePlan}=await import('./v2-profile-fence.js');
  const {picketSitePlan}=await import('./v2-pickets.js');
  const {canopyPlan}=await import('./v2-canopy.js');
  const {purchaseScenarioCost}=await import('./v2-scenario-tariffs.js');
  const {readBasket}=await import('./v2-basket.js');
  const items=[{id:'f',kind:'frames',draft:{}},{id:'s',kind:'sliding',draft:{}},{id:'a',kind:'artGates',draft:{article:'Арт.6'}},{id:'b',kind:'artFences',draft:{count:3,supportMode:'new'}},{id:'p',kind:'pickets',draft:{}},{id:'r',kind:'profileFence',draft:{}},{id:'c',kind:'canopy',draft:{}}];
  const before=JSON.stringify(items),view=basketMaterialQuantities(items);
  const d=readBasket(items).find(r=>r.id==='p').draft,p=picketSitePlan(d.sides,d.corners).summary,f=profileFencePlan().plan;
  const roofs=['Поликарбонат','Профнастил','Без покрытия'].map(coverage=>{
   const draft={coverage},plan=canopyPlan(draft).plan,line=basketMaterialQuantities([{id:'roof',kind:'canopy',draft}]).lines[0];
   const area=line.rows.find(r=>r.key==='roof-area');
   return {roof:plan.roof,tubeCount:plan.materials.length,line,areaCost:purchaseScenarioCost(area,100)};
  });
  return {view,roofs,unchanged:before===JSON.stringify(items),p:{front:p.front,back:p.back},f:{sheets:f.sheets,tube:f.tubeUsedM,stocks:f.tubeStocks}};
 });
 expect(r.unchanged).toBe(true);expect(r.view.lines).toHaveLength(7);
 const find=id=>r.view.lines.find(l=>l.id===id),get=(id,key)=>find(id).rows.find(r=>r.key===key);
 expect(get('p','front').used).toBe(r.p.front);expect(get('p','back').used).toBe(r.p.back);
 expect(get('r','sheets').buy).toBe(r.f.sheets);expect(get('r','rails').used).toBe(r.f.tube);expect(get('r','rails').buy).toBe(r.f.stocks*6);
 expect(find('c').rows).toHaveLength(8);expect(find('f').rows.length).toBeGreaterThan(0);
 const [poly,sheet,bare]=r.roofs;
 const row=(v,key)=>v.line.rows.find(r=>r.key===key);
 expect(poly.line.rows).toHaveLength(poly.tubeCount+4);expect(row(poly,'roof-poly')).toMatchObject({unit:'м',used:null,buy:poly.roof.buyMeters,referenceOnly:false});
 expect(row(poly,'roof-connectors').buy).toBe(poly.roof.connectors);expect(row(poly,'roof-end-profiles').buy).toBe(poly.roof.endProfiles);
 expect(sheet.line.rows).toHaveLength(sheet.tubeCount+2);expect(row(sheet,'roof-sheets')).toMatchObject({unit:'шт.',used:null,buy:sheet.roof.totalParts,referenceOnly:false});
 for(const v of [poly,sheet]){expect(row(v,'roof-area')).toMatchObject({unit:'м²',buy:v.roof.areaM2,referenceOnly:true});expect(v.areaCost).toBeNull();expect(v.line.complete).toBe(false)}
 expect(bare.line.rows).toHaveLength(bare.tubeCount);expect(bare.line.rows.some(r=>r.key.startsWith('roof-'))).toBe(false);
 expect(find('s').rows.length).toBeGreaterThan(0);expect(find('s').rows.every(r=>r.referenceOnly)).toBe(true);expect(find('a').rows).toEqual([]);expect(find('b').missing.length).toBeGreaterThan(0);
 expect(r.view.lines.every(l=>!l.complete&&l.missing.length)).toBe(true);
 expect(r.view.canReleaseProduction).toBe(false);
});

test('owner scenario uses existing basket without saving financial inputs, surveyor has no panel',async({page})=>{
 await login(page,'admin');const home=page.locator('#v2HomeScreen');
 await home.locator('[data-v2-action="economics"]').click();await home.locator('[data-v2-action="frames"]').click();await home.locator('[data-basket-add]').click();
 const panel=home.locator('[data-owner-economics]');await panel.locator(':scope > summary').click();const item=panel.locator('[data-economics-item]');await item.locator(':scope > summary').click();
 const total=panel.locator('[data-economics-total]'),field=k=>item.locator('[data-economics-field="'+k+'"]');
 await expect(total.locator('[data-economics-metric="result"]')).toHaveText('—');
 for(const k of ['materials','wages','processing','overhead','installation','delivery','other'])await field(k).fill('0');
 await field('revenue').fill('1000,50');await field('materials').fill('600');
 await expect(total.locator('[data-economics-metric="result"]')).toContainText('400,50');
 await field('wages').fill('');await expect(total.locator('[data-economics-metric="result"]')).toHaveText('—');
 await field('wages').fill('0');
 await home.locator('[data-v2-action="workspace"]').click();await expect(home.locator('[data-owner-economics]')).toHaveCount(0);
 await home.locator('[data-v2-action="basket"]').click();await expect(home.locator('[data-owner-economics]')).toHaveCount(0);
 await home.locator('[data-v2-action="workspace"]').click();await home.locator('[data-v2-action="economics"]').click();
 const reopened=home.locator('[data-owner-economics]');await reopened.locator('[data-economics-item] > summary').click();
 await expect(reopened.locator('[data-economics-field="revenue"]')).toHaveValue('');
});

test('purchase scenario uses only known purchase quantities without charging reference rows twice',async({page})=>{
 await login(page,'admin');
 const r=await page.evaluate(async()=>{
  const {purchaseScenarioCost,parseScenarioRub}=await import('./v2-owner-economics.js');
  return {pieces:purchaseScenarioCost({buy:12,unit:'шт.'},parseScenarioRub('20,50')),metres:purchaseScenarioCost({buy:1.125,unit:'м'},100),reference:purchaseScenarioCost({buy:10,unit:'шт.',referenceOnly:true},500),unknown:purchaseScenarioCost({buy:null,unit:'м'},100),unknownRate:purchaseScenarioCost({buy:12,unit:'шт.'},null),zero:purchaseScenarioCost({buy:12,unit:'шт.'},0),fractionalPiece:purchaseScenarioCost({buy:1.5,unit:'шт.'},100),unsupported:purchaseScenarioCost({buy:10,unit:'м²'},100)};
 });
 expect(r).toEqual({pieces:24600,metres:113,reference:null,unknown:null,unknownRate:null,zero:0,fractionalPiece:null,unsupported:null});
});
test('surveyor login cannot open owner scenario via normal navigation',async({page})=>{
 await login(page,'zamer');const home=page.locator('#v2HomeScreen');
 await expect(home.locator('[data-v2-action="economics"]')).toHaveCount(0);
 await home.locator('[data-v2-action="quick"]').click();await home.locator('[data-v2-action="frames"]').click();await home.locator('[data-basket-add]').click();
 await expect(home.locator('[data-owner-economics]')).toHaveCount(0);
 await expect(home.locator('[data-material-scenario-rate]')).toHaveCount(0);
});

test('versioned scenario tariff book and economics reject stale configuration and incompatible rates',async({page})=>{
 await login(page,'admin');
 const r=await page.evaluate(async()=>{
  const {scenarioTariffBook,applyScenarioTariffBook}=await import('./v2-scenario-tariffs.js');
  const {economicsConfigurationKey,calculateBasketEconomics}=await import('./v2-economics.js');
  const item={id:'f',kind:'frames',draft:{}},changed={...item,draft:{gateWidthMm:4000}};
  const materials=[{key:'pipe',unit:'м',buy:6},{key:'ref',unit:'шт.',buy:2,referenceOnly:true}];
  const rates=[{key:'pipe',unit:'м',rateKop:10000}],book=scenarioTariffBook(item,materials,rates,'synthetic-v1');
  const calc=applyScenarioTariffBook(item,materials,book);
  const checks=[()=>applyScenarioTariffBook(changed,materials,book),()=>applyScenarioTariffBook({...item,id:'other'},materials,book),()=>scenarioTariffBook(item,materials,[{...rates[0],unit:'шт.'}],'v1'),()=>scenarioTariffBook(item,materials,[rates[0],rates[0]],'v1'),()=>scenarioTariffBook(item,materials,[{key:'ref',unit:'шт.',rateKop:100}],'v1'),()=>calculateBasketEconomics([changed],[{id:'f',kind:'frames',configurationKey:economicsConfigurationKey(item)}])];
  let rejected=0;for(const f of checks)try{f()}catch{rejected++}
  return {calc,rejected,stable:economicsConfigurationKey(item)===economicsConfigurationKey({...item,draft:{...item.draft}})};
 });
 expect(r.calc).toMatchObject({knownCostKop:60000,ratedCount:1,totalCostKop:null,complete:false,revision:'synthetic-v1'});
 expect(r.rejected).toBe(6);expect(r.stable).toBe(true);
});

test('scenario rates reject changed material identities and duplicates even without a configuration change',async({page})=>{
 await login(page,'admin');
 const r=await page.evaluate(async()=>{
  const {scenarioTariffBook,applyScenarioTariffBook}=await import('./v2-scenario-tariffs.js');
  const item={id:'f',kind:'frames',draft:{}},materials=[{key:'tube-0',label:'Synthetic A',unit:'м',used:5,buy:6},{key:'ref',label:'Reference',unit:'шт.',buy:1,referenceOnly:true}];
  const rates=[{key:'tube-0',unit:'м',rateKop:10000}],book=scenarioTariffBook(item,materials,rates,'synthetic-v2');
  const before=JSON.stringify({materials,book}),apply=rows=>applyScenarioTariffBook(item,rows,book);
  const variations=[{label:'Synthetic B'},{buy:12},{used:4},{unit:'шт.'},{referenceOnly:true},{buy:null}].map(change=>[{...materials[0],...change},materials[1]]);
  const checks=[...variations.map(rows=>()=>apply(rows)),()=>apply([...materials,{key:'new',unit:'шт.',buy:1}]),()=>apply([materials[0]]),()=>apply([...materials,materials[0]]),()=>scenarioTariffBook(item,[...materials,materials[1]],rates,'v2'),()=>scenarioTariffBook(item,[{...materials[0],key:''}],[],'v2'),()=>applyScenarioTariffBook(item,materials,{...book,version:1})];
  let rejects=0;for(const run of checks)try{run()}catch{rejects++}
  return {version:book.version,rejects,total:apply([...materials].reverse()).knownCostKop,unchanged:before===JSON.stringify({materials,book})};
 });expect(r).toEqual({version:2,rejects:12,total:60000,unchanged:true});
});

test('owner tariff editor saves a new local demo revision and never exposes it to surveyor workspace',async({page})=>{
 await login(page,'admin');const home=page.locator('#v2HomeScreen');
 await home.locator('[data-v2-action="wallet"]').first().click();await home.locator('[data-v2-action="tariffs"]').click();
 const f=k=>home.locator('[data-tariff-field="'+k+'"]');
 await f('date').fill('2026-11-29');await f('source').fill('synthetic-test');
 await home.locator('[data-tariff-add]').click();await f('code').fill('synthetic_pipe');await f('unit').selectOption('metre');await f('rate').fill('12,50');
 await home.locator('[data-tariff-save]').click();await expect(home.locator('[data-tariff-status]')).toContainText('№ 1');
 await f('rate').fill('0');await home.locator('[data-tariff-save]').click();await expect(home.locator('[data-tariff-status]')).toContainText('№ 2');
 await home.locator('[data-v2-action="workspace"]').click();await expect(home.locator('[data-tariff-field]')).toHaveCount(0);
 await home.locator('[data-v2-action="workspace"]').click();await home.locator('[data-v2-action="wallet"]').first().click();await home.locator('[data-v2-action="tariffs"]').click();await expect(f('rate')).toHaveValue('0');
});
test('demo tariff store rejects stale revisions and duplicate codes',async({page})=>{
 await login(page,'admin');
 const result=await page.evaluate(async()=>{
  const {createScenarioTariffStore,tariffEditorPayload}=await import('./v2-tariff-editor.js');
  const store=createScenarioTariffStore(),row={code:'synthetic_wage',group:'wages',unit:'hour',rate:'0'};
  const p=tariffEditorPayload(0,'2026-11-29','synthetic',[row]);const b=store.save(p);b.entries[0].rateKop=42;
  let stale=false,duplicate=false;try{store.save(p)}catch{stale=true}try{tariffEditorPayload(1,'2026-11-29','synthetic',[row,row])}catch{duplicate=true}
  return {stale,duplicate,latest:store.latest().entries[0].rateKop};
 });expect(result).toEqual({stale:true,duplicate:true,latest:0});
});

test('scenario wages and price use explicit inputs and never issue a quote',async({page})=>{
 await login(page,'admin');
 const r=await page.evaluate(async()=>{
 const {wageScenario,priceScenario}=await import('./v2-scenario-pricing.js');
 const wages=wageScenario([{unit:'hour',quantity100:250,rateKop:40000},{unit:'job',quantity100:100,rateKop:100000}]);
 const price=priceScenario(1000000,3000,1000,10000);
 return {wages,price,missing:wageScenario([{unit:'hour',quantity100:null,rateKop:0}]).totalKop,missingPrice:priceScenario(null,0,0,100).priceKop,loss:priceScenario(100000,0,10000,1).resultKop};
 });expect(r.wages.totalKop).toBe(200000);expect(r.price).toMatchObject({beforeDiscountKop:1300000,afterDiscountKop:1170000,priceKop:1170000,resultKop:170000,canIssue:false});expect(r.missing).toBeNull();expect(r.missingPrice).toBeNull();expect(r.loss).toBe(-100000);
});
test('scenario wages distinguish absent operations from missing quantities and rates',async({page})=>{
 await login(page,'admin');
 const r=await page.evaluate(async()=>{
  const {wageScenario}=await import('./v2-scenario-pricing.js');
  const w=(unit,quantity100,rateKop)=>({unit,quantity100,rateKop});
  const complete=wageScenario([w('hour',250,40000),w('job',0,null),w('hour',0,null)]);
  const unknown=wageScenario([w('hour',250,40000),w('job',0,null),w('hour',null,0)]);
  const missingRate=wageScenario([w('hour',100,null),w('job',0,null)]);
  let rejects=0;for(const row of [w('hour',0,-1),w('hour',0,'0'),w('job',50,100),w('bad',0,null)])try{wageScenario([row])}catch{rejects++}
  return {complete,unknown,missingRate,rejects,empty:wageScenario([]).totalKop};
 });expect(r).toEqual({complete:{lines:[100000,0,0],totalKop:100000},unknown:{lines:[100000,0,null],totalKop:null},missingRate:{lines:[null,0],totalKop:null},rejects:4,empty:null});
});

test('owner scenario uses an explicit zero for unneeded work without inventing wages',async({page})=>{
 await login(page,'admin');const home=page.locator('#v2HomeScreen');
 await home.locator('[data-v2-action="economics"]').click();await home.locator('[data-v2-action="frames"]').click();await home.locator('[data-basket-add]').click();
 const panel=home.locator('[data-owner-economics]');await panel.locator(':scope > summary').click();const item=panel.locator('[data-economics-item]');await item.locator(':scope > summary').click();
 const field=k=>item.locator('[data-economics-field="'+k+'"]');
 for(const k of ['materials','processing','overhead','installation','delivery','other'])await field(k).fill('0');
 await field('revenue').fill('2000');await item.locator('summary').filter({hasText:'Зарплата, наценка и скидка'}).click();
 const qty=item.locator('[data-wage-qty]'),rate=item.locator('[data-wage-rate]');
 await qty.nth(0).fill('2,5');await rate.nth(0).fill('400');await qty.nth(1).fill('0');await qty.nth(2).fill('0');
 await item.locator('[data-use-wage-scenario]').check();
 const result=panel.locator('[data-economics-total] [data-economics-metric="result"]');await expect(result).toContainText(/1\s*000,00/);
 await qty.nth(2).fill('');await expect(result).toHaveText('—');await qty.nth(2).fill('0');await expect(result).toContainText(/1\s*000,00/);
});

test('owner scenario recalculates revenue after costs change with explicit markup and discount',async({page})=>{
 await login(page,'admin');const home=page.locator('#v2HomeScreen');
 await home.locator('[data-v2-action="economics"]').click();await home.locator('[data-v2-action="frames"]').click();await home.locator('[data-basket-add]').click();
 const panel=home.locator('[data-owner-economics]');await panel.locator(':scope > summary').click();const item=panel.locator('[data-economics-item]');await item.locator(':scope > summary').click();
 const field=k=>item.locator('[data-economics-field="'+k+'"]');
 for(const k of ['materials','wages','processing','overhead','installation','delivery','other'])await field(k).fill('0');
 await field('materials').fill('1000');await item.locator('summary').filter({hasText:'Зарплата, наценка и скидка'}).click();
 await item.locator('[data-scenario-markup]').fill('30');await item.locator('[data-scenario-discount]').fill('10');await item.locator('[data-scenario-rounding]').selectOption('100');await item.locator('[data-use-price-scenario]').check();
 const revenue=panel.locator('[data-economics-total] [data-economics-metric="revenue"]');await expect(revenue).toContainText(/1\s*170,00/);
 await field('materials').fill('2000');await expect(revenue).toContainText(/2\s*340,00/);
 await field('materials').fill('');await expect(revenue).toHaveText('—');
});


test('finished article economics keeps the Excel sale independent and sheets reference-only',async({page})=>{
 await login(page,'admin');
 const result=await page.evaluate(async()=>{
  const {mountOwnerEconomics}=await import('./v2-owner-economics.js');
  const {basketMaterialQuantities,preliminarySheetProcurement}=await import('./v2-material-quantities.js');
  const {ART_GATE_STANDARD}=await import('./v2-art-gates.js');
  const draft={article:'Арт.6',dimensions:{...ART_GATE_STANDARD},options:{installation:false,posts:false},fill:'sheet',sheetSpec:{material:'profileSheet',profile:'С10',thicknessMm:0.5,color:'шоколад'},paintSpec:{mode:'lacquer',color:'чёрный'},hardwareSpec:'standard'};
  const items=[{id:'art-test',kind:'artGates',draft}];
  const rows=basketMaterialQuantities(items).lines[0].rows,procurement=preliminarySheetProcurement(items).rows;
  const root=document.createElement('div');document.body.append(root);
  mountOwnerEconomics(root,items,{role:'owner'});
  const field=k=>root.querySelector('[data-economics-field="'+k+'"]');
  const fill=(el,v)=>{el.value=v;el.dispatchEvent(new Event('input'))};
  for(const k of ['materials','wages','processing','overhead','installation','delivery','other'])fill(field(k),'0');
  fill(field('revenue'),'56600');fill(field('materials'),'1000');
  const metric=k=>root.querySelector('[data-economics-total] [data-economics-metric="'+k+'"]').textContent;
  const before=metric('revenue');
  const price=root.querySelector('[data-use-price-scenario]'),wage=root.querySelector('[data-use-wage-scenario]');
  // Simulate even a stale/forged checkbox state; the update path ignores it.
  price.checked=true;wage.checked=true;fill(field('materials'),'2000');
  const out={before,after:metric('revenue'),result:metric('result'),priceDisabled:price.disabled,wageDisabled:wage.disabled,revenueEditable:!field('revenue').disabled,policy:!!root.querySelector('[data-excel-price-policy]'),rateInputs:root.querySelectorAll('[data-material-scenario-rate]').length,sheets:rows.map(r=>({buy:r.buy,referenceOnly:r.referenceOnly})),procurement:procurement.map(r=>r.quantity),blocked:!basketMaterialQuantities(items).canReleaseProduction};
  root.remove();return out;
 });
 expect(result.before).toBe(result.after);
 expect(result.after).toMatch(/56\s*600,00/);expect(result.result).toMatch(/54\s*600,00/);
 expect(result).toMatchObject({priceDisabled:true,wageDisabled:true,revenueEditable:true,policy:true,rateInputs:0,sheets:[{buy:4,referenceOnly:true}],procurement:[4],blocked:true});
});

test('owner explicitly selects compatible draft tariff without inventing a material match',async({page})=>{
 await login(page,'admin');
 const result=await page.evaluate(async()=>{
  const {mountOwnerEconomics}=await import('./v2-owner-economics.js');
  const {createScenarioTariffStore,tariffEditorPayload}=await import('./v2-tariff-editor.js');
  const store=createScenarioTariffStore();
  const row=(code,group,unit,rate)=>({code,group,unit,rate});
  store.save(tariffEditorPayload(0,'2026-11-29','synthetic-test',[row('pipe_test','materials','metre','12.50'),row('wrong_unit','materials','kg','99'),row('wrong_group','wages','metre','99')]));
  const root=document.createElement('div');document.body.append(root);
  const items=[{id:'f',kind:'frames',draft:{}}];
  mountOwnerEconomics(root,items,{role:'owner',tariffBook:store.latest()});
  const picker=root.querySelector('[data-material-tariff-choice]');
  const key=picker.dataset.materialTariffChoice;
  const input=root.querySelector('[data-material-scenario-rate="'+key+'"]');
  const subtotal=root.querySelector('[data-material-scenario-subtotal]');
  const initial=input.value,options=[...picker.options].map(o=>o.value);
  picker.value='pipe_test';picker.dispatchEvent(new Event('change'));
  const applied={value:input.value,readOnly:input.readOnly,version:subtotal.textContent.includes('версия № 1')};
  picker.value='';picker.dispatchEvent(new Event('change'));
  const cleared={value:input.value,readOnly:input.readOnly};
  mountOwnerEconomics(root,items,{role:'surveyor',tariffBook:store.latest()});
  const hidden=root.childElementCount===0;root.remove();
  return {initial,options,applied,cleared,hidden};
 });
 expect(result).toEqual({initial:'',options:['','pipe_test'],applied:{value:'12.5',readOnly:true,version:true},cleared:{value:'',readOnly:false},hidden:true});
});


test('sales draft links existing records, checks role and revision and never implies sale',async({page})=>{
 await login(page,'admin');
 const r=await page.evaluate(async()=>{
  const {normalizeSalesDraft,changeSalesDraft,visibleSalesDrafts,salesContactState}=await import('./v2-sales-draft.js');
  const now='2026-11-29T10:00:00.000Z',actor={id:'demo-surveyor',role:'surveyor'};
  const draft=normalizeSalesDraft({id:'request-1',revision:1,createdBy:actor.id,clientId:'client-1',surveyId:'',stage:'new',source:'synthetic',description:'Test',nextContactDate:'2026-11-29',nextAction:'Call',lostReason:'',createdAt:now,updatedAt:now});
  const next=changeSalesDraft(draft,{surveyId:'survey-1',stage:'proposalDraft'},actor,1,now);
  let rejected=0;
  for(const action of [
   ()=>changeSalesDraft(next,{stage:'won'},actor,2,now),
   ()=>changeSalesDraft(next,{description:'changed'},actor,1,now),
   ()=>changeSalesDraft(next,{description:'changed'},{id:'other',role:'surveyor'},2,now),
   ()=>changeSalesDraft(draft,{stage:'proposalDraft'},actor,1,now),
   ()=>changeSalesDraft(draft,{nextContactDate:'2026-02-30'},actor,1,now),
   ()=>changeSalesDraft(draft,{createdBy:'other'},actor,1,now),
   ()=>changeSalesDraft(draft,{stage:'lost'},actor,1,now)
  ])try{action()}catch{rejected++}
  return {next,original:draft.revision,rejected,own:visibleSalesDrafts([next],actor).length,other:visibleSalesDrafts([next],{id:'other',role:'surveyor'}).length,owner:visibleSalesDrafts([next],{id:'admin',role:'owner'}).length,state:salesContactState(next,'2026-11-30')};
 });
 expect(r.next).toMatchObject({revision:2,clientId:'client-1',surveyId:'survey-1',stage:'proposalDraft'});
 expect(r).toMatchObject({original:1,rejected:7,own:1,other:0,owner:1,state:'overdue'});
});


test('local sales store commits references atomically, restores and rejects conflicts and foreign records',async({page,context})=>{
 await login(page,'admin');
 const result=await page.evaluate(async()=>{
  const {createLocalSalesStore}=await import('./v2-sales-store.js');
  const name='kd-sales-test-'+crypto.randomUUID();
  const open=()=>new Promise((resolve,reject)=>{const r=indexedDB.open(name,1);r.onupgradeneeded=()=>{for(const s of ['meta','clients','surveys'])r.result.createObjectStore(s,{keyPath:s==='meta'?'key':'id'})};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
  let db=await open();
  await new Promise((resolve,reject)=>{const tx=db.transaction(['clients','surveys'],'readwrite');tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);tx.objectStore('clients').put({id:'c1',name:'synthetic'});tx.objectStore('clients').put({id:'c2'});for(const s of [{id:'s1',clientId:'c1',createdBy:'a'},{id:'s2',clientId:'c1',createdBy:'b'},{id:'s3',clientId:'c2',createdBy:'a'},{id:'s4',clientId:'c1',createdBy:'a',archived:true},{id:'s5',clientId:'c1',createdBy:'a',configuration:{testOnly:true}}])tx.objectStore('surveys').put(s)});
  let active=true;
  const a={id:'a',role:'surveyor'},b={id:'b',role:'surveyor'},owner={id:'admin',role:'owner'},now='2026-11-29T10:00:00.000Z';
  let store=createLocalSalesStore(db,a,()=>active);
  const save=(id,expectedRevision,patch)=>store.save({id,expectedRevision,patch,now});
  const original=await save('r1',0,{clientId:'c1',description:'synthetic request'});
  await save('r2',0,{clientId:'c1',description:'another request'});
  let rejected=0;
  for(const patch of [{surveyId:'s2'},{surveyId:'s3'},{surveyId:'s4'},{surveyId:'s5'},{clientId:'missing'},{createdBy:'b'}])try{await save('r1',1,patch)}catch{rejected++}
  try{await save('r1',0,{description:'duplicate'})}catch{rejected++}
  const competing=await Promise.allSettled([save('r1',1,{surveyId:'s1',stage:'proposalDraft'}),save('r1',1,{description:'racing edit'})]);
  const succeeded=competing.filter(x=>x.status==='fulfilled').length;
  const other=createLocalSalesStore(db,b,()=>true);
  try{await other.save({id:'r1',expectedRevision:2,patch:{description:'foreign'},now})}catch{rejected++}
  const foreign=(await other.list()).length,all=(await createLocalSalesStore(db,owner,()=>true).list()).length;
  active=false;try{await store.list()}catch{rejected++}
  db.close();db=await open();store=createLocalSalesStore(db,a,()=>true);
  const restored=await store.list(),first=restored.find(x=>x.id==='r1');
  db.close();indexedDB.deleteDatabase(name);
  return {rejected,succeeded,foreign,all,original:original.revision,restored:restored.length,first,hasCopiedName:Object.hasOwn(first,'name')};
 });
 expect(result).toMatchObject({rejected:9,succeeded:1,foreign:0,all:2,original:1,restored:2,hasCopiedName:false,first:{revision:2,clientId:'c1',surveyId:'s1',stage:'proposalDraft'}});
});


test('CRM creates and reopens a local request, schedules contact and records refusal',async({page,context})=>{
 await login(page,'zamer');const home=page.locator('#v2HomeScreen');
 await home.locator('[data-v2-action="sales"]').click();const board=page.locator('[data-sales-board]');
 await board.locator('[data-sales-new]').click();
 const field=k=>board.locator('[data-sales-field="'+k+'"]');
 await field('description').fill('Тестовая заявка на каркас');
 await field('source').fill('Тест');
 await field('nextContactDate').fill('2026-01-01');await field('nextAction').fill('Позвонить');
 await board.locator('[data-sales-save]').click();
 await expect(board.locator('[data-sales-record]')).toHaveCount(1);
 await expect(board.locator('[data-sales-contact-state]')).toHaveAttribute('data-sales-contact-state','overdue');
 await board.locator('[data-sales-close]').click();
 await page.reload();await expect(home).toBeVisible();
 await home.locator('[data-v2-action="sales"]').click();await board.locator('[data-sales-edit]').click();
 await expect(field('description')).toHaveValue('Тестовая заявка на каркас');
 await context.setOffline(true);
 await field('stage').selectOption('lost');await field('lostReason').fill('Тестовый отказ');
 await board.locator('[data-sales-save]').click();
 await expect(board.locator('[data-sales-contact-state]')).toHaveAttribute('data-sales-contact-state','closed');
 await expect(board.locator('[data-sales-record]')).toHaveCount(1);
 await context.setOffline(false);
});


test('CRM opens the existing saved estimate proposal without issuing a quote',async({page})=>{
 await login(page,'zamer');const home=page.locator('#v2HomeScreen');
 await home.locator('[data-v2-action="catalog"]').click();await home.locator('[data-v2-action="frames"]').click();await home.locator('[data-basket-add]').click();
 await home.locator('[data-basket-save]').click();
 const detail=page.locator('#surveyDetailsDialog');await expect(detail).toBeVisible();
 await detail.evaluate(d=>d.close());await page.locator('.nav-btn[data-screen="v2Home"]:visible').click();
 await home.locator('[data-v2-action="sales"]').click();const board=page.locator('[data-sales-board]');await board.locator('[data-sales-new]').click();
 await board.locator('[data-sales-field="description"]').fill('Тестовый черновик КП');
 const select=board.locator('[data-sales-field="surveyId"]');await expect(select.locator('option')).toHaveCount(2);await select.selectOption({index:1});
 await board.locator('[data-sales-field="stage"]').selectOption('proposalDraft');await board.locator('[data-sales-save]').click();
 await board.locator('[data-sales-edit]').click();await board.locator('[data-sales-open-proposal]').click();
 await expect(detail).toBeVisible();await expect(detail.locator('[data-basket-proposal]')).toBeVisible();await expect(detail.locator('[data-basket-proposal]')).toContainText('Цена не подтверждена');
 await expect(page.locator('[data-sales-dialog]')).toHaveCount(0);
});


test('order draft snapshots source configuration and blocks unapproved contract and production',async({page})=>{
 await login(page,'admin');
 const r=await page.evaluate(async()=>{
  const {createOrderDraft,refreshOrderDraft,orderSourceChanged,orderDocumentDrafts}=await import('./v2-order-draft.js');
  const now='2026-11-29T10:00:00.000Z',later='2026-11-29T11:00:00.000Z',actor={id:'a',role:'surveyor'};
  const lead={id:'r1',revision:1,createdBy:'a',clientId:'c1',surveyId:'s1',stage:'proposalDraft',source:'synthetic',description:'synthetic',nextContactDate:null,nextAction:'',lostReason:'',createdAt:now,updatedAt:now};
  const survey={id:'s1',createdBy:'a',clientId:'c1',status:'draft',updatedAt:now,configuration:{basketDraft:{version:1,items:[{id:'f1',kind:'frames',draft:{gateWidthMm:3400}}],sitePlacements:[]}}};
  const order=createOrderDraft({lead,survey,actor,now});
  const docs=orderDocumentDrafts(order,actor);
  // Simulate an archived projection from a previous calculator version without changing input dimensions.
  const previous=structuredClone(order);previous.specificationSnapshot.lines[0].summary='Сохранённое представление прежней версии';
  const oldDocs=orderDocumentDrafts(previous,actor),beforeRefresh=JSON.stringify(previous);
  const repriced=refreshOrderDraft(previous,{lead,survey,actor,expectedRevision:1,now:later});
  const legacy=structuredClone(order);delete legacy.specificationSnapshot;
  const legacyDocs=orderDocumentDrafts(legacy,actor),legacyRefresh=refreshOrderDraft(legacy,{lead,survey,actor,expectedRevision:1,now:later});
  const corrupt=structuredClone(order);corrupt.specificationSnapshot.lines[0].priceRub=999;
  const corruptDocs=orderDocumentDrafts(corrupt,actor);
  const archive={oldDocs,repriced,legacyDocs,legacyRefresh,corruptDocs,unchanged:beforeRefresh===JSON.stringify(previous)};
  const draftWithTerms={...order,numbering:{number:'№001-КД26',date:'2026-12-01'},finance:{...order.finance,totalKop:999999,actualPaidKop:999,plannedPayments:[{id:'advance',label:'Аванс',dueDate:null,amountKop:12345}]},fulfillmentPlan:{mode:'pickup',date:'2026-12-20',responsible:'PRIVATE-MARKER',configurationRevision:1}};
  const termsBefore=JSON.stringify(draftWithTerms),terms=orderDocumentDrafts(draftWithTerms,actor);
  const stale=orderDocumentDrafts({...draftWithTerms,configurationRevision:2},actor);
  const missing=orderDocumentDrafts({...order,source:{...order.source,clientId:''}},actor);
  const noMutation=termsBefore===JSON.stringify(draftWithTerms),noPrivate=!JSON.stringify(terms).includes('PRIVATE-MARKER');
  survey.configuration.basketDraft.items[0].draft.gateWidthMm=4000;survey.updatedAt=later;
  const changed=orderSourceChanged(order,{lead,survey,actor});
  const updated=refreshOrderDraft(order,{lead,survey,actor,expectedRevision:1,now:later});
  let rejected=0;
  for(const f of [
   ()=>createOrderDraft({lead:{...lead,stage:'lost',lostReason:'test'},survey,actor,now:later}),
   ()=>createOrderDraft({lead,survey:{...survey,clientId:'c2'},actor,now:later}),
   ()=>createOrderDraft({lead,survey,actor:{id:'b',role:'surveyor'},now:later}),
   ()=>refreshOrderDraft(updated,{lead,survey,actor,expectedRevision:1,now:later}),
   ()=>refreshOrderDraft({...order,contractStatus:'signed'},{lead,survey,actor,expectedRevision:1,now:later}),
   ()=>orderDocumentDrafts(order,{id:'b',role:'surveyor'})
  ])try{f()}catch{rejected++}
  return {order,docs,archive,terms,stale,missing,noMutation,noPrivate,changed,updated,rejected,stable:!orderSourceChanged(updated,{lead,survey,actor})};
 });
 expect(r.order).toMatchObject({id:'r1',revision:1,configurationRevision:1,contractStatus:'draft',productionStatus:'blocked',finance:{totalKop:null,actualPaidKop:null,paymentStatus:'unknown',plannedPayments:[]},canIssueContract:false,canReleaseProduction:false});
 expect(Number(r.order.source.items[0].draft.gateWidthMm)).toBe(3400);expect(Number(r.updated.source.items[0].draft.gateWidthMm)).toBe(4000);
 expect(r.updated).toMatchObject({revision:2,configurationRevision:2,finance:{totalKop:null}});expect(r.docs).toMatchObject({status:'internalDraft',canIssue:false,canReleaseProduction:false});
 expect(r.docs.specificationStatus).toBe('archived');
 expect(r.archive.oldDocs).toMatchObject({specificationStatus:'changed',canIssue:false,canReleaseProduction:false});
 expect(r.archive.oldDocs.documents[1].lines[0].summary).toBe('Сохранённое представление прежней версии');
 expect(r.archive.repriced).toMatchObject({revision:2,configurationRevision:2,specificationSnapshot:{configurationRevision:2},finance:{totalKop:null,plannedPayments:[]}});
 expect(r.archive.repriced.specificationSnapshot.lines[0].summary).toBe(r.docs.documents[1].lines[0].summary);
 expect(r.archive.legacyDocs.specificationStatus).toBe('notArchived');
 expect(r.archive.legacyRefresh).toMatchObject({revision:2,configurationRevision:1,specificationSnapshot:{configurationRevision:1}});
 expect(r.archive.corruptDocs.specificationStatus).toBe('invalid');expect(r.archive.corruptDocs.documents[1].lines[0].priceRub).toBeNull();
 expect(r.archive.unchanged).toBe(true);
 expect(r.docs.documents.map(d=>d.type)).toEqual(['contract','appendix','acceptance']);expect(r.docs.documents[1].lines[0].priceRub).toBeNull();
 expect(r).toMatchObject({changed:true,stable:true,rejected:6,noMutation:true,noPrivate:true});
 expect(r.terms.documents[0]).toMatchObject({number:'№001-КД26',date:'2026-12-01',totalKop:null,clientLinked:true,signedAt:null,payments:[{amountKop:12345}],fulfillment:{status:'draft',mode:'pickup',date:'2026-12-20'}});
 expect(r.terms.documents[2]).toMatchObject({actualAt:null,signedAt:null,accepted:null});
 expect(r.stale.documents[0].fulfillment).toEqual({status:'outdated',mode:null,date:null});
 expect(r.missing.documentReadiness.map(x=>x.key)).toContain('client');
 expect(r.terms.documentReadiness.map(x=>x.key)).not.toContain('number');
 expect(r.terms.documentReadiness.map(x=>x.key)).toContain('price');
});


test('order store preserves revisions and separates payment plans from actual money',async({page})=>{
 await login(page,'admin');
 const result=await page.evaluate(async()=>{
  const {createLocalOrderStore}=await import('./v2-order-store.js');
  const {normalizePaymentPlan}=await import('./v2-order-draft.js');
  const name='kd-order-test-'+crypto.randomUUID();
  const open=()=>new Promise((resolve,reject)=>{const r=indexedDB.open(name,1);r.onupgradeneeded=()=>{for(const s of ['meta','clients','surveys'])r.result.createObjectStore(s,{keyPath:s==='meta'?'key':'id'})};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
  let db=await open();
  const now='2026-11-29T10:00:00.000Z',later='2026-11-29T11:00:00.000Z',actor={id:'a',role:'surveyor'};
  const lead={id:'r1',revision:1,createdBy:'a',clientId:'c1',surveyId:'s1',stage:'proposalDraft',source:'synthetic',description:'synthetic',nextContactDate:null,nextAction:'',lostReason:'',createdAt:now,updatedAt:now};
  const survey={id:'s1',createdBy:'a',clientId:'c1',status:'draft',updatedAt:now,configuration:{basketDraft:{version:1,items:[{id:'f1',kind:'frames',draft:{gateWidthMm:3400}}],sitePlacements:[]}}};
  const seed=()=>new Promise((resolve,reject)=>{const tx=db.transaction(['meta','clients','surveys'],'readwrite');tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);tx.objectStore('meta').put({key:'kd-v2-sales-draft:r1',value:lead});tx.objectStore('clients').put({id:'c1'});tx.objectStore('surveys').put(survey)});
  await seed();
  let store=createLocalOrderStore(db,actor,()=>true),rejected=0;
  const create=()=>store.save({id:'r1',expectedRevision:0,now});
  const [one,two]=await Promise.all([create(),create()]);
  const initialSource=await store.sourceStatus('r1',1);
  const rows=[{id:'advance',label:'Аванс',dueDate:null,amountKop:null},{id:'final',label:'Остаток',dueDate:'2026-12-20',amountKop:10000}];
  const pay=await store.save({id:'r1',expectedRevision:1,operation:'payments',rows,now});
  const oldOrderStatus=await store.sourceStatus('r1',1);
  const fail=async f=>{try{await f()}catch{rejected++}};
  await fail(()=>store.save({id:'r1',expectedRevision:1,operation:'payments',rows,now}));
  await fail(()=>store.save({id:'r1',expectedRevision:2,operation:'payments',rows:[{...rows[0],amountKop:-1}],now}));
  await fail(()=>normalizePaymentPlan([{...rows[1],amountKop:101}],100));
  await fail(()=>normalizePaymentPlan([{...rows[1],dueDate:'2026-02-30'}]));
  survey.configuration.basketDraft.items[0].draft.gateWidthMm=4000;survey.updatedAt=later;await seed();
  const changedSource=await store.sourceStatus('r1',2);
  await fail(()=>store.save({id:'r1',expectedRevision:2,operation:'payments',rows:[],now:later}));
  const refreshed=await store.save({id:'r1',expectedRevision:2,operation:'refresh',now:later});
  const foreign=createLocalOrderStore(db,{id:'b',role:'surveyor'},()=>true);
  await fail(()=>foreign.history('r1'));await fail(()=>foreign.save({id:'r1',expectedRevision:0,now:later}));
  const refreshedSource=await store.sourceStatus('r1',3);
  let foreignSourceDenied=false;try{await foreign.sourceStatus('r1',3)}catch{foreignSourceDenied=true}
  const foreignCount=(await foreign.list()).length;
  db.close();db=await open();store=createLocalOrderStore(db,actor,()=>true);
  const history=await store.history('r1'),current=await store.list();
  db.close();indexedDB.deleteDatabase(name);
  return {one,two,pay,refreshed,rejected,foreignCount,history,current,initialSource,oldOrderStatus,changedSource,refreshedSource,foreignSourceDenied};
 });
 expect(result.one).toEqual(result.two);
 expect(result).toMatchObject({initialSource:'current',oldOrderStatus:'orderChanged',changedSource:'sourceChanged',refreshedSource:'current',foreignSourceDenied:true});
 expect(result.pay.finance).toMatchObject({totalKop:null,actualPaidKop:null,paymentStatus:'unknown',plannedPayments:[{amountKop:null},{amountKop:10000}]});
 expect(result.refreshed).toMatchObject({revision:3,configurationRevision:2,finance:{plannedPayments:[],totalKop:null,actualPaidKop:null}});
 expect(result.history.map(o=>o.revision)).toEqual([1,2,3]);expect(Number(result.history[0].source.items[0].draft.gateWidthMm)).toBe(3400);expect(Number(result.history[2].source.items[0].draft.gateWidthMm)).toBe(4000);
 expect(result.history[0].specificationSnapshot).toEqual(result.history[1].specificationSnapshot);
 expect(result.history[2].specificationSnapshot.configurationRevision).toBe(2);
 expect(result.history[2].specificationSnapshot.lines[0].summary).not.toBe(result.history[0].specificationSnapshot.lines[0].summary);
 expect(result.current).toHaveLength(1);expect(result.rejected).toBe(7);expect(result.foreignCount).toBe(0);
});


test('CRM creates one order, owner reopens register and saves draft payment offline',async({page,context})=>{
 await login(page,'admin');const home=page.locator('#v2HomeScreen');
 await home.locator('[data-v2-action="ruler"]').click();await home.locator('[data-v2-action="catalog"]').click();await home.locator('[data-v2-action="frames"]').click();await home.locator('[data-basket-add]').click();await home.locator('[data-basket-save]').click();
 const detail=page.locator('#surveyDetailsDialog');await expect(detail).toBeVisible();await detail.evaluate(d=>d.close());await page.locator('.nav-btn[data-screen="v2Home"]:visible').click();
 await home.locator('[data-v2-action="sales"]').click();const sales=page.locator('[data-sales-board]');await sales.locator('[data-sales-new]').click();await sales.locator('[data-sales-field="description"]').fill('Тестовый заказ');
 const select=sales.locator('[data-sales-field="surveyId"]');await expect(select.locator('option')).toHaveCount(2);await select.selectOption({index:1});await sales.locator('[data-sales-save]').click();await sales.locator('[data-sales-edit]').click();await sales.locator('[data-sales-create-order]').click();
 const orders=page.locator('[data-order-board]');await expect(orders).toContainText('Производство: заблокировано');await expect(orders.locator('[data-order-source-status]')).toContainText('исходный замер соответствует комплектации');
 await orders.locator('[data-order-documents] > summary').click();
 await expect(orders.locator('[data-order-document="contract"]')).toContainText('Стоимость: не подтверждена');
 await expect(orders.locator('[data-order-document="acceptance"]')).toContainText('Факт передачи и подписи не подтверждены');
 await orders.locator('[data-order-documents]').getByText('Что требуется для выпуска', {exact:false}).click();
 await expect(orders.locator('[data-document-requirement="template"]')).toBeVisible();
 await orders.locator('[data-order-document-specification]').click();await expect(orders.locator('[data-order-specification]')).toContainText('Ворота: 3,4 × 1,8 м');
 await expect(orders.locator('[data-order-specification-status]')).toHaveAttribute('data-order-specification-status','archived');
 await orders.locator('[data-order-add-payment]').click();await orders.locator('[data-order-field="label"]').fill('Аванс');await orders.locator('[data-order-field="amountKop"]').fill('123,45');
 await context.setOffline(true);try{await orders.locator('[data-order-save-payments]').click();await expect(orders.locator('[data-order-status]')).toHaveText('Сохранено');await expect(orders.locator('[data-order-field="amountKop"]')).toHaveValue('123.45');await orders.locator('[data-order-close]').click();await home.locator('[data-v2-action="workspace"]').click();await home.getByRole('button',{name:'Заказы',exact:true}).click();await expect(orders.locator('[data-order-record]')).toHaveCount(1);await orders.locator('[data-order-edit]').click();await expect(orders.locator('[data-order-field="amountKop"]')).toHaveValue('123.45');await expect(orders).toContainText('Фактически оплачено: нет данных');
  // Continue the same saved CRM order into the actual production UI, not a stub.
  const identity=await orders.locator('[data-order-identity]').textContent();
  await orders.locator('[data-order-documents] > summary').click();
  await orders.locator('[data-order-document-specification]').click();
  const itemId=await orders.locator('[data-order-specification]').first().getAttribute('data-order-specification');
  expect(itemId).toBeTruthy();
  await orders.locator('[data-order-close]').click();
  await page.reload();await expect(home).toBeVisible();
  await home.locator('[data-v2-action="factory"]').click();
  const board=page.locator('[data-production-board]'),queue=board.locator('[data-production-blocked-orders]');
  await queue.locator(':scope > summary').click();
  const saved=queue.locator('[data-production-blocked-order]');
  await expect(saved).toHaveCount(1);await expect(saved.locator('[data-order-identity]')).toHaveText(identity);
  const check=saved.locator('[data-production-drawing-check]');
  await check.locator(':scope > summary').click();
  await expect(check.locator('[data-production-source-status]')).toContainText('замер соответствует комплектации');
  const item=check.locator('[data-production-drawing-item]');
  await expect(item).toHaveCount(1);await expect(item).toHaveAttribute('data-production-drawing-item',itemId);
  await expect(item).toContainText('2D из расчётного ядра');
  await expect(item.locator('[data-production-work-operation="fabrication"]')).toBeVisible();
  await expect(check).toContainText('Выпуск ТЗ заблокирован');
  await expect(board.locator('[data-production-task]')).toHaveCount(0);
  for(const role of ['welder','painter','master','sheather','contractor']){
   await board.locator('[data-production-role]').selectOption(role);
   await expect(board.locator('[data-production-blocked-orders]')).toHaveCount(0);
   await expect(board.locator('[data-production-task]')).toHaveCount(0);
  }
  await board.locator('[data-production-role]').selectOption('owner');
  // Reload initialized the owner workspace. Follow the actual order link from
  // the workshop instead of toggling to the surveyor workspace.
  await queue.locator(':scope > summary').click();
  await expect(saved).toHaveCount(1);
  await saved.locator('[data-production-open-order]').click();
  await expect(orders.locator('[data-order-identity]')).toHaveText(identity);
  await expect(orders.locator('[data-order-field="amountKop"]')).toHaveValue('123.45');
  await expect(orders).toContainText('Фактически оплачено: нет данных');
  await orders.locator('[data-order-close]').click();
  await home.locator('[data-v2-action="orders"]').click();
  await expect(orders.locator('[data-order-record]')).toHaveCount(1);
  await orders.locator('[data-order-edit]').click();
  await expect(orders.locator('[data-order-identity]')).toHaveText(identity);
  await expect(orders.locator('[data-order-field="amountKop"]')).toHaveValue('123.45');
 }finally{await context.setOffline(false)}
});



test('production drawing requirements follow saved article and geometry sources without release',async({page})=>{
 await login(page,'admin');
 const result=await page.evaluate(async()=>{
  const {orderDrawingRequirements,createOrderDraft}=await import('./v2-order-draft.js');
  const {mountProductionBoard}=await import('./v2-production-ui.js');
  const now='2026-12-05T10:00:00.000Z',actor={id:'a',role:'owner'};
  const items=[
   {id:'g',kind:'artGates',draft:{article:'Арт.6'}},
   {id:'f',kind:'artGates',draft:{article:'Арт.6',fill:'open',forgedFrame:{version:1,product:'wicket',paint:false,hardware:{}}}},
   {id:'af',kind:'artFences',draft:{article:'Арт.6'}},
   {id:'missing',kind:'artFences',draft:{article:''}},
   {id:'plain',kind:'frames',draft:{}},
   {id:'slide',kind:'sliding',draft:{}},
   {id:'roof',kind:'canopy',draft:{}},
   {id:'prof',kind:'profileFence',draft:{}}
  ];
  const lead={id:'drawing-test',revision:1,createdBy:'a',clientId:'c1',surveyId:'s1',stage:'proposalDraft',source:'synthetic',description:'synthetic',nextContactDate:null,nextAction:'',lostReason:'',createdAt:now,updatedAt:now};
  const survey={id:'s1',createdBy:'a',clientId:'c1',status:'draft',updatedAt:now,configuration:{basketDraft:{version:1,items,sitePlacements:[]}}};
  const order=createOrderDraft({lead,survey,actor,now});
  const before=JSON.stringify(order),p=orderDrawingRequirements(order,actor);
  const {basketMaterialQuantities,preliminarySheetProcurement}=await import('./v2-material-quantities.js');
  const direct=basketMaterialQuantities(order.source.items),sheetDirect=preliminarySheetProcurement(order.source.items);
  const consistent=p.rows.every(r=>JSON.stringify(r.materials.rows)===JSON.stringify(direct.lines.find(x=>x.id===r.itemId).rows)&&JSON.stringify(r.materials.sheets)===JSON.stringify(sheetDirect.rows.filter(x=>x.itemId===r.itemId)));
  const pilot={...structuredClone(order),source:{...order.source,items:[{id:'pilot',kind:'frames',draft:{gapMode:'serialConstructionV2',profile:'40x25x2',purpose:'sheet',product:'set',gateWidthMm:3400,gateHeightMm:1800,wicketWidthMm:1000,wicketHeightMm:1800,paint:true,hinges:true,bolts:true,lock:false,includeReceivers:true,includeRearClosure:true,fill:'none'}}]}};
  const g01=orderDrawingRequirements(pilot,actor).rows[0];
  const resized=structuredClone(pilot);resized.configurationRevision=2;resized.source.items[0].draft.gateWidthMm=3800;
  const g01next=orderDrawingRequirements(resized,actor).rows[0];
  const updated=structuredClone(order);updated.configurationRevision=2;updated.source.items[0].draft.article='Арт.18';
  const next=orderDrawingRequirements(updated,actor);
  let rejected=0;
  for(const f of [
   ()=>orderDrawingRequirements(order,{id:'a',role:'surveyor'}),
   ()=>orderDrawingRequirements({...order,canReleaseProduction:true},actor),
   ()=>orderDrawingRequirements({...order,source:{items:[...order.source.items,order.source.items[0]]}},actor)
  ])try{f()}catch{rejected++}
  const dialog=document.createElement('dialog');document.body.append(dialog);dialog.showModal();
  let sourceState='sourceChanged';
  mountProductionBoard(dialog,{store:{load:async()=>null},orderStore:{list:async()=>[order],sourceStatus:async(id,revision)=>{
   if(id!==order.id||revision!==order.revision)throw Error('wrong source identity');
   if(sourceState==='unavailable')throw Error('source unavailable');
   return sourceState;
  }},actor,openOrder:()=>{}});
  window.__productionSourceState=value=>{sourceState=value};
  return {p,next,rejected,consistent,g01,g01next,unchanged:before===JSON.stringify(order)};
 });
 expect(result).toMatchObject({rejected:3,unchanged:true,p:{configurationRevision:1,canReleaseProduction:false},next:{configurationRevision:2,canReleaseProduction:false}});
 expect(result.p.rows.map(x=>[x.itemId,x.category,x.source,x.status])).toEqual([
  ['g','artGates','articleDrawing','drawingMissing'],['f','artFrames','articleDrawing','drawingMissing'],
  ['af','artFences','articleDrawing','drawingMissing'],['missing','artFences','articleDrawing','articleMissing'],
  ['plain','frames','generated2D','geometryApprovalPending'],['slide','sliding','generated2D','geometryApprovalPending'],
  ['roof','canopy','generated2D','geometryApprovalPending'],['prof','profileFence','unconfirmed','sourcePolicyPending']
 ]);
 expect(result.p.rows[1]).toMatchObject({article:'Арт.6',variant:'wicket'});
 expect(result.consistent).toBe(true);
 expect(result.g01.materials).toMatchObject({configurationRevision:1,itemId:'pilot',complete:false,canPurchase:false,sheets:[]});
 expect(result.g01.materials.rows.filter(r=>r.unit==='м').map(r=>[r.used,r.buy,r.referenceOnly])).toEqual([[26.54,null,true],[25.88,null,true],[4.04,null,true]]);
 expect(result.g01.materials.rows.find(r=>r.key==='hinges')).toMatchObject({used:6,buy:6});
 expect(result.g01.work.operations.map(o=>o.operation)).toEqual(['fabrication','painting']);
 expect(result.g01next.materials.configurationRevision).toBe(2);
 expect(result.g01next.materials.rows[0].used).not.toBe(result.g01.materials.rows[0].used);
 expect(result.g01next.materials).toMatchObject({complete:false,canPurchase:false});
 const revisedTubes=result.g01next.materials.rows.filter(r=>r.unit==='м');
 expect(revisedTubes).toHaveLength(3);
 expect(revisedTubes.at(-1)).toMatchObject({used:4.44,buy:null,referenceOnly:true});
 expect(revisedTubes.every(r=>r.buy===null&&r.referenceOnly===true)).toBe(true);
 expect(result.g01next.canReleaseProduction).toBe(false);
 expect(result.g01.canReleaseProduction).toBe(false);
 expect(result.next.rows[0].article).toBe('Арт.18');expect(result.p.rows[0].article).toBe('Арт.6');
 expect(result.p.rows.every(x=>x.drawingId===null&&x.drawingRevision===null&&x.canReleaseProduction===false)).toBe(true);
 const queue=page.locator('[data-production-blocked-orders]');await queue.locator(':scope > summary').click();
 const check=queue.locator('[data-production-drawing-check]');await check.locator(':scope > summary').click();
 await expect(check.locator('[data-production-drawing-item]')).toHaveCount(8);
 await expect(check.locator('[data-production-drawing-item="f"]')).toContainText('Чертёж из базы по артикулу');
 await expect(check.locator('[data-production-drawing-item="g"]')).toContainText('Загрузите чертёж дизайна в базу');
 await expect(check.locator('[data-production-drawing-item="g"]')).toContainText('Отдельная деталировка не нужна');
 await expect(check.locator('[data-production-materials="g"]')).toContainText('не обязательное приложение к заданию сварщику');
 await expect(check.locator('[data-production-drawing-item="plain"]')).not.toContainText('Отдельная деталировка не нужна');
 await expect(check.locator('[data-production-drawing-item="plain"]')).toContainText('2D из расчётного ядра');
 const materials=check.locator('[data-production-materials="plain"]');await materials.locator(':scope > summary').click();
 await expect(materials.locator('[data-production-material-row]').first()).toBeVisible();
 await expect(materials).toContainText('Закупка:');
 const slideMaterials=check.locator('[data-production-materials="slide"]');await slideMaterials.locator(':scope > summary').click();
 const beam=slideMaterials.locator('[data-production-material-row="sliding-beam"]');
 await expect(beam).toContainText('Справочный размер / количество: 6 м');
 await expect(beam).toContainText('Не включено в закупку');
 await expect(slideMaterials.locator('[data-production-material-row="sliding-frame60"]')).toContainText('Справочный / номинальный расход:');
 await expect(slideMaterials).not.toContainText('Закупка:');
 await expect(check.locator('[data-production-materials="g"]')).toContainText('Нет утверждённой спецификации артикула');
 const source=check.locator('[data-production-source-status]');
 await expect(source).toContainText('Исходный замер изменён');
 for(const [state,message] of [['orderChanged','Заказ изменён'],['unavailable','Актуальность замера не подтверждена'],['current','замер соответствует комплектации']]){
  await check.locator(':scope > summary').click();
  await page.evaluate(value=>window.__productionSourceState(value),state);
  await check.locator(':scope > summary').click();
  await expect(source).toContainText(message);
 }
 await expect(check).toContainText('Выпуск ТЗ заблокирован');await expect(check.locator('img, a, button')).toHaveCount(0);
});


test('saved order work scope skips unselected operations and keeps assignments and accruals blocked',async({page})=>{
 await login(page,'admin');
 const result=await page.evaluate(async()=>{
  const {orderDrawingRequirements}=await import('./v2-order-draft.js');
  const {mountProductionBoard}=await import('./v2-production-ui.js');
  const actor={id:'a',role:'owner'};
  const items=[
   {id:'bare',kind:'frames',draft:{}},
   {id:'full',kind:'frames',draft:{paint:true,fill:'sheet',installation:'gate'}},
   {id:'legacy',kind:'artGates',draft:{article:'Арт.6'}},
   {id:'forged',kind:'artGates',draft:{article:'Арт.6',fill:'open',forgedFrame:{version:1,product:'wicket',paint:false,hardware:{}}}},
   {id:'fence',kind:'artFences',draft:{article:'Арт.6',paint:true,fill:'sheet',install:true}},
   {id:'slide',kind:'sliding',draft:{frame:'jalousie',fill:true,paint:false,install:false}},
   {id:'roof',kind:'canopy',draft:{paint:false,installationScope:'included'}},
   {id:'fence2',kind:'profileFence',draft:{installationScope:'excluded'}}
  ];
  const order={id:'work-test',version:1,createdBy:'a',configurationRevision:2,contractStatus:'draft',productionStatus:'blocked',canIssueContract:false,canReleaseProduction:false,source:{items,clientId:'PRIVATE_CLIENT'},finance:{totalKop:77777,privateMarker:'PRIVATE_COST'}};
  const before=JSON.stringify(order),p=orderDrawingRequirements(order,actor);
  const updated=structuredClone(order);updated.configurationRevision=3;updated.source.items[1].draft.paint=false;updated.source.items[1].draft.fill='none';updated.source.items[1].draft.installation='none';
  const next=orderDrawingRequirements(updated,actor);
  const dialog=document.createElement('dialog');document.body.append(dialog);dialog.showModal();
  mountProductionBoard(dialog,{store:{load:async()=>null},orderStore:{list:async()=>[order]},actor,openOrder:()=>{}});
  return {p,next,unchanged:before===JSON.stringify(order),privateData:JSON.stringify(p).includes('PRIVATE_')};
 });
 const byId=Object.fromEntries(result.p.rows.map(x=>[x.itemId,x.work]));
 const ops=id=>byId[id].operations.map(x=>x.operation);
 expect(ops('bare')).toEqual(['fabrication']);
 expect(ops('full')).toEqual(['fabrication','painting','sheathing','installation']);
 expect(byId.full.operations[3]).toMatchObject({scope:'gate',eligibleRoles:['contractor'],costGroup:'installation',operationRef:{orderId:'work-test',configurationRevision:2,itemId:'full',operation:'installation'}});
 expect(byId.bare.operations[0]).toMatchObject({costGroup:'wages',operationRef:{orderId:'work-test',configurationRevision:2,itemId:'bare',operation:'fabrication'}});
 expect(result.next.rows.find(x=>x.itemId==='bare').work.operations[0].operationRef.configurationRevision).toBe(3);
 expect(new Set(result.p.rows.flatMap(x=>x.work.operations.map(o=>JSON.stringify(o.operationRef)))).size).toBe(result.p.rows.reduce((n,x)=>n+x.work.operations.length,0));
 expect(byId.legacy.needsReview).toEqual(['painting','sheathing']);
 expect(ops('forged')).toEqual(['fabrication']);
 expect(ops('fence')).toEqual(['fabrication','painting','sheathing','installation']);
 expect(ops('slide')).toEqual(['fabrication']);
 expect(ops('roof')).toEqual(['fabrication','installation']);expect(byId.roof.needsReview).toEqual(['roofing']);
 expect(ops('fence2')).toEqual([]);expect(byId.fence2.needsReview).toContain('fabrication');
 expect(byId.bare.operations[0].eligibleRoles).toEqual(['welder','master']);
 expect(Object.values(byId).every(w=>!w.canAssign&&!w.canAccrue&&!w.sequenceConfirmed&&w.operations.every(x=>x.assigneeId===null&&x.tariffRevision===null&&x.amountKop===null))).toBe(true);
 expect(result.next.rows.find(x=>x.itemId==='full').work.operations.map(x=>x.operation)).toEqual(['fabrication']);
 expect(result).toMatchObject({unchanged:true,privateData:false,p:{configurationRevision:2,canReleaseProduction:false},next:{configurationRevision:3,canReleaseProduction:false}});
 const queue=page.locator('[data-production-blocked-orders]');await queue.locator(':scope > summary').click();
 const check=queue.locator('[data-production-drawing-check]');await check.locator(':scope > summary').click();
 const bare=check.locator('[data-production-work="bare"]'),full=check.locator('[data-production-work="full"]');
 await expect(bare.locator('[data-production-work-operation]')).toHaveCount(1);
 await expect(full.locator('[data-production-work-operation]')).toHaveCount(4);
 await expect(full.locator('[data-production-work-operation="installation"]')).toContainText('Монтаж (ворота) · монтажная организация');
 await expect(check.locator('[data-production-work="legacy"] [data-production-work-review]')).toContainText('Покраска');
 await expect(check.locator('button, a, img')).toHaveCount(0);
});

test('training production route enforces scope, assignment, dependencies and independent quality acceptance',async({page})=>{
 await login(page,'admin');
 const result=await page.evaluate(async()=>{
  const {TRAINING_ACTORS:a,newTrainingRoute,transitionTrainingRoute,visibleTrainingTasks,blockedOrderQueue,restoreTrainingRoute}=await import('./v2-production-training.js');
  const now='2026-11-29T10:00:00.000Z';
  let s=newTrainingRoute('complete',a.owner,now),rejected=0;
  const w=s.tasks[0].id,p=s.tasks[1].id,i=s.tasks[2].id;
  const step=(actor,taskId,action,extra={})=>{s=transitionTrainingRoute(s,{actor,taskId,action,expectedRevision:s.revision,now,...extra})};
  const fail=f=>{try{f()}catch{rejected++}};
  for(const [id,role] of [[w,'welder'],[p,'painter'],[i,'installer']])step(a.owner,id,'assign',{assignee:a[role].id,dueDate:null});
  fail(()=>step(a.painter,p,'start'));fail(()=>step(a.painter,w,'start'));
  step(a.welder,w,'start');step(a.welder,w,'block',{reason:'Учебная остановка'});step(a.owner,w,'resume');step(a.welder,w,'complete');
  fail(()=>step(a.welder,w,'accept'));fail(()=>step(a.painter,p,'start'));
  step(a.owner,w,'return',{reason:'Учебная доработка'});step(a.welder,w,'start');step(a.welder,w,'complete');step(a.owner,w,'accept');
  step(a.painter,p,'start');step(a.painter,p,'complete');fail(()=>step(a.installer,i,'start'));step(a.owner,p,'accept');step(a.installer,i,'start');
  fail(()=>step(a.owner,i,'complete',{expectedRevision:0}));
  fail(()=>newTrainingRoute('complete',a.welder,now));
  const restored=restoreTrainingRoute({...s,tasks:[{status:'accepted'}]});
  const queue=blockedOrderQueue([{id:'draft1',configurationRevision:1,contractStatus:'signed',canReleaseProduction:true,finance:{profit:999},source:{items:[{}],clientId:'private'}}],{id:'admin',role:'owner'});
  return {rejected,states:restored.tasks.map(t=>t.status),roles:['bare','painted','installed'].map(x=>newTrainingRoute(x,a.owner,now).tasks.map(t=>t.role)),welder:visibleTrainingTasks(s,a.welder),queue,foreign:blockedOrderQueue([{id:'x'}],a.welder),release:s.canReleaseProduction};
 });
 expect(result).toMatchObject({rejected:7,states:['accepted','accepted','working'],roles:[['welder'],['welder','painter'],['welder','installer']],release:false,foreign:[]});
 expect(result.welder).toHaveLength(1);expect(result.welder[0]).toMatchObject({role:'welder',status:'accepted',trainingOnly:true});
 expect(result.queue).toEqual([{orderId:'draft1',configurationRevision:1,itemCount:1,status:'blocked',canReleaseProduction:false,reason:'Нет проверенного допуска по договору и техническим данным'}]);
});


test('training production history identifies the operation, actor, time and correction reason',async({page})=>{
 await login(page,'admin');
 const result=await page.evaluate(async()=>{
  const {TRAINING_ACTORS:a,newTrainingRoute,transitionTrainingRoute,trainingActionHistory,restoreTrainingRoute}=await import('./v2-production-training.js');
  const now='2026-11-29T20:30:00.000Z';let s=newTrainingRoute('painted',a.owner,now);
  const w=s.tasks[0].id,p=s.tasks[1].id;
  const step=(actor,taskId,action,extra={})=>{s=transitionTrainingRoute(s,{actor,taskId,action,expectedRevision:s.revision,now,...extra})};
  step(a.owner,w,'assign',{assignee:a.welder.id,dueDate:'2026-12-01'});step(a.owner,p,'assign',{assignee:a.painter.id,dueDate:null});step(a.welder,w,'start');step(a.welder,w,'complete');step(a.owner,w,'return',{reason:'Проверить шов'});
  const before=JSON.stringify(s),history=trainingActionHistory(s,a.owner),foreign=trainingActionHistory(s,a.welder);let bad=false;try{restoreTrainingRoute({...s,updatedAt:'2026-11-29T21:00:00.000Z'})}catch{bad=true}
  return {history,foreign,bad,unchanged:before===JSON.stringify(s),release:s.canReleaseProduction};
 });
 expect(result.history.map(x=>x.sequence)).toEqual([5,4,3,2,1]);expect(result.history[0]).toMatchObject({taskTitle:'Изготовление',taskRole:'welder',actorRole:'owner',action:'return',reason:'Проверить шов',at:'2026-11-29T20:30:00.000Z'});
 expect(result.history[3]).toMatchObject({taskTitle:'Покраска',action:'assign',dueDate:null});expect(result.history[4]).toMatchObject({taskTitle:'Изготовление',action:'assign',dueDate:'2026-12-01'});expect(result).toMatchObject({foreign:[],bad:true,unchanged:true,release:false});
});

test('training wages accrue once after acceptance, never after completion or return, and are scoped by worker',async({page})=>{
 await login(page,'admin');
 const result=await page.evaluate(async()=>{
  const {TRAINING_ACTORS:a,newTrainingRoute,transitionTrainingRoute,trainingWageSummary,restoreTrainingRoute}=await import('./v2-production-training.js');
  const now='2026-12-04T10:00:00.000Z';let s=newTrainingRoute('complete',a.owner,now),rejected=0;
  const step=(actor,task,action,extra={})=>{s=transitionTrainingRoute(s,{actor,taskId:task.id,action,expectedRevision:s.revision,now,...extra})};
  const [w,p,i]=s.tasks;for(const t of s.tasks)step(a.owner,t,'assign',{assignee:a[t.role].id,dueDate:null});
  step(a.welder,w,'start');step(a.welder,w,'complete');const before=trainingWageSummary(s,a.welder);step(a.owner,w,'return',{reason:'Проверить шов'});const returned=trainingWageSummary(s,a.owner);
  step(a.welder,w,'start');step(a.welder,w,'complete');step(a.owner,w,'accept');try{step(a.owner,w,'accept')}catch{rejected++}
  const welder=trainingWageSummary(s,a.welder),painterBefore=trainingWageSummary(s,a.painter);step(a.painter,p,'start');step(a.painter,p,'complete');step(a.owner,p,'accept');step(a.installer,i,'start');step(a.installer,i,'complete');step(a.owner,i,'accept');
  const owner=trainingWageSummary(s,a.owner),painter=trainingWageSummary(s,a.painter),installer=trainingWageSummary(s,a.installer),restored=trainingWageSummary(restoreTrainingRoute(s),a.owner);try{trainingWageSummary(s,{id:'unknown',role:'welder'})}catch{rejected++}
  return {before,returned,welder,painterBefore,owner,painter,installer,restored,rejected,release:s.canReleaseProduction};
 });
 expect(result.before.entries).toEqual([]);expect(result.returned.entries).toEqual([]);expect(result.painterBefore.entries).toEqual([]);
 expect(result.welder).toMatchObject({accruedKop:11100,paidKop:null,canAffectRealPayroll:false,entries:[{employeeRole:'welder',status:'accrued'}]});
 expect(result.painter).toMatchObject({accruedKop:22200,entries:[{employeeRole:'painter'}]});expect(result.installer).toMatchObject({accruedKop:33300,entries:[{employeeRole:'installer'}]});
 expect(result.owner.accruedKop).toBe(66600);expect(result.owner.entries).toHaveLength(3);expect(result.owner).toEqual(result.restored);expect(result.rejected).toBe(2);expect(result.release).toBe(false);
});

test('training master has one identity for independent jobs; contractor is a separate cost recipient',async({page})=>{
 await login(page,'admin');const result=await page.evaluate(async()=>{
  const {TRAINING_ACTORS:a,newTrainingRoute,transitionTrainingRoute,trainingWageSummary,visibleTrainingTasks,restoreTrainingRoute}=await import('./v2-production-training.js');
  const now='2026-12-04T10:00:00.000Z';let s=newTrainingRoute('masterBatch',a.owner,now),rejected=0;
  const step=(actor,t,action,extra={})=>{s=transitionTrainingRoute(s,{actor,taskId:t.id,action,expectedRevision:s.revision,now,...extra})};const fail=fn=>{try{fn()}catch{rejected++}};
  const [elements,truss,sliding,swing]=s.tasks;fail(()=>step(a.owner,elements,'assign',{assignee:a.welder.id,dueDate:null}));for(const t of s.tasks)step(a.owner,t,'assign',{assignee:a.master.id,dueDate:null});
  const masterTasks=visibleTrainingTasks(s,a.master);for(const t of [swing,sliding,truss,elements]){step(a.master,t,'start');step(a.master,t,'complete');if(t.role==='elements'){fail(()=>step(a.owner,t,'accept'));fail(()=>step(a.owner,t,'accept',{acceptedQuantity:199}));step(a.owner,t,'accept',{acceptedQuantity:200})}else step(a.owner,t,'accept');fail(()=>step(a.owner,t,'accept'));}
  const master=trainingWageSummary(s,a.master),restored=trainingWageSummary(restoreTrainingRoute(s),a.master),foreign=trainingWageSummary(s,a.welder);s=newTrainingRoute('filledContractor',a.owner,now);
  for(const [t,who] of s.tasks.map((t,i)=>[t,[a.master,a.painter,a.sheather,a.contractor][i]])){step(a.owner,t,'assign',{assignee:who.id,dueDate:null});step(who,t,'start');step(who,t,'complete');step(a.owner,t,'accept')}
  return {masterTasks,master,restored,foreign,owner:trainingWageSummary(s,a.owner),contractor:trainingWageSummary(s,a.contractor),sheather:trainingWageSummary(s,a.sheather),rejected,release:s.canReleaseProduction};
 });expect(result.masterTasks).toHaveLength(4);expect(result.masterTasks.every(t=>t.ready)).toBe(true);expect(result.master.entries).toHaveLength(4);expect(result.master.entries.every(e=>e.employeeId==='training-master')).toBe(true);expect(result.master.entries.find(e=>e.costTarget==='stockBatch')).toMatchObject({acceptedQuantity:200,amountKop:300000});expect(result.master.accruedKop).toBe(466500);expect(result.master).toEqual(result.restored);expect(result.foreign.entries).toEqual([]);expect(result.contractor).toMatchObject({wagesKop:0,installationKop:88800,entries:[{payeeId:'training-contractor',costGroup:'installation'}]});expect(result.contractor.entries[0].employeeId).toBeUndefined();expect(result.owner).toMatchObject({wagesKop:166500,installationKop:88800});expect(result.sheather.entries).toHaveLength(1);expect(result.rejected).toBe(7);expect(result.release).toBe(false);
});

test('training store restores event history, serializes competing transitions and isolates owners',async({page})=>{
 await login(page,'admin');
 const result=await page.evaluate(async()=>{
  const {createTrainingStore}=await import('./v2-production-store.js');
  const {TRAINING_ACTORS:a}=await import('./v2-production-training.js');
  const name='kd-training-test-'+crypto.randomUUID();
  const open=()=>new Promise((resolve,reject)=>{const r=indexedDB.open(name,1);r.onupgradeneeded=()=>r.result.createObjectStore('meta',{keyPath:'key'});r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
  let db=await open(),active=true;
  const actor={id:'owner-a',role:'owner'},now='2026-11-29T10:00:00.000Z';
  let store=createTrainingStore(db,actor,()=>active);
  const route=await store.create('painted',now),id=route.tasks[0].id;
  let rejected=0;const fail=async f=>{try{await f()}catch{rejected++}};
  await fail(()=>store.create('bare',now));
  const assign={instanceId:route.instanceId,actor:a.owner,taskId:id,action:'assign',expectedRevision:0,now,assignee:a.welder.id,dueDate:null};
  const competing=await Promise.allSettled([store.transition(assign),store.transition(assign)]);
  await store.transition({instanceId:route.instanceId,actor:a.welder,taskId:id,action:'start',expectedRevision:1,now});
  const other=await createTrainingStore(db,{id:'owner-b',role:'owner'},()=>true).load();
  active=false;await fail(()=>store.load());
  await fail(()=>createTrainingStore(db,{id:'w',role:'welder'},()=>true));
  db.close();db=await open();store=createTrainingStore(db,actor,()=>true);
  const restored=await store.load();
  await fail(()=>store.reset(route.instanceId,0,'bare',now));
  const reset=await store.reset(route.instanceId,2,'painted',now);
  await fail(()=>store.transition(assign));
  if(reset.instanceId===route.instanceId)throw Error('Учебная версия не обновилась');
  db.close();indexedDB.deleteDatabase(name);
  return {rejected,competing:competing.filter(x=>x.status==='fulfilled').length,other,restored,reset};
 });
 expect(result).toMatchObject({rejected:5,competing:1,other:null,restored:{revision:2,canReleaseProduction:false,tasks:[{role:'welder',status:'working'},{role:'painter',status:'waiting'}]},reset:{revision:0,scenario:'painted',canReleaseProduction:false}});
});


test('owner training shop floor assigns, rejects, accepts and restores tasks offline',async({page,context})=>{
 await login(page,'admin');const home=page.locator('#v2HomeScreen');await home.locator('[data-v2-action="factory"]').click();const board=page.locator('[data-production-board]');
 await board.locator('[data-production-scenario]').selectOption('painted');await board.locator('[data-production-create]').click();
 const w=board.locator('[data-production-task="welder"]'),p=board.locator('[data-production-task="painter"]');
 const action=(card,key)=>card.locator('[data-production-action="'+key+'"]');
 await action(w,'assign').click();await expect(w).toHaveAttribute('data-production-state','assigned');
 await action(p,'assign').click();await expect(action(p,'start')).toBeDisabled();
 await board.locator('[data-production-role]').selectOption('welder');await expect(p).toHaveCount(0);
 await action(w,'start').click();await expect(w).toHaveAttribute('data-production-state','working');
 await context.setOffline(true);
 try{
  await action(w,'complete').click();await expect(w).toHaveAttribute('data-production-state','completed');await expect(action(w,'accept')).toHaveCount(0);
  await board.locator('[data-production-role]').selectOption('owner');await w.locator('[data-production-reason]').fill('Учебная доработка');await action(w,'return').click();await expect(w).toHaveAttribute('data-production-state','assigned');
  await action(w,'start').click();await action(w,'complete').click();await action(w,'accept').click();await expect(w).toHaveAttribute('data-production-state','accepted');
  await expect(action(p,'start')).toBeEnabled();await board.locator('[data-production-close]').click();await home.locator('[data-v2-action="factory"]').click();await expect(w).toHaveAttribute('data-production-state','accepted');await expect(action(p,'start')).toBeEnabled();
  await expect(board).toContainText('реальные задания заблокированы');
  await expect(board.locator('[data-production-wage-entry]')).toHaveCount(1);await board.locator('[data-production-role]').selectOption('painter');await expect(board.locator('[data-production-wage-entry]')).toHaveCount(0);await board.locator('[data-production-role]').selectOption('welder');await expect(board.locator('[data-production-wages]')).toContainText('Моя зарплата · учебная');await expect(board.locator('[data-production-wage-entry]')).toHaveCount(1);await board.locator('[data-production-role]').selectOption('owner');
  await board.locator('[data-production-history] > summary').click();
  const history=board.locator('[data-production-history]');await expect(history).toContainText('Изготовление · Вернуть на доработку');await expect(history).toContainText('Причина: Учебная доработка');await expect(history).toContainText('Покраска · Назначить');await expect(history).toContainText('Мелеуз, UTC+5');
 }finally{await context.setOffline(false)}
});


test('v2 legacy canopy calculation cannot expose production release or old job entry',async({page})=>{
 await login(page,'admin');const home=page.locator('#v2HomeScreen');
 await home.locator('[data-v2-action="ruler"]').click();
 await page.locator('.kd-v2-nav[data-screen="surveys"]').click();
 await page.locator('#newSurveyBtn').click();await page.locator('#saveSurveyBtn').click();
 await expect(page.locator('#surveyDetailsDialog')).toBeVisible();
 await page.evaluate(async()=>{
  const db=await new Promise((ok,err)=>{const r=indexedDB.open('kd-surveyor-stage1');r.onsuccess=()=>ok(r.result);r.onerror=()=>err(r.error)});
  const survey=await new Promise((ok,err)=>{const r=db.transaction('surveys').objectStore('surveys').getAll();r.onsuccess=()=>ok(r.result[0]);r.onerror=()=>err(r.error)});
  const now=new Date().toISOString();
  survey.configuration={...survey.configuration,calculations:[{id:'calc_canopy',type:'canopy',title:'Учебный арочный навес',total:40000,updatedAt:now,estimateRole:'included',payload:{configuration:{canopy:{input:{farmType:'Арочный',trussType:'Треугольная',widthPostsM:3,lengthM:5,coverage:'Поликарбонат',postsNeeded:true,delivery:1000}}},deliveryPending:false}}],productionJobs:[{version:1,type:'canopy',calculationId:'calc_canopy',sourceUpdatedAt:now}]};
  await new Promise((ok,err)=>{const tx=db.transaction('surveys','readwrite');tx.oncomplete=ok;tx.onabort=()=>err(tx.error);tx.objectStore('surveys').put(survey)});db.close();
 });
 await page.locator('#closeDetailsBtn').click();await page.locator('.survey-card').first().click();
 const detail=page.locator('#surveyDetailsDialog');await expect(detail.locator('.canopy-production-state')).toHaveText('КД 2.0 · выпуск ТЗ заблокирован до проверенного договора');
 await expect(detail.locator('[data-send-canopy-production],[data-open-canopy-production]')).toHaveCount(0);
 const jobs=await page.evaluate(async()=>{
  const db=await new Promise((ok,err)=>{const r=indexedDB.open('kd-surveyor-stage1');r.onsuccess=()=>ok(r.result);r.onerror=()=>err(r.error)});
  const rows=await new Promise((ok,err)=>{const r=db.transaction('surveys').objectStore('surveys').getAll();r.onsuccess=()=>ok(r.result);r.onerror=()=>err(r.error)});db.close();return rows[0].configuration.productionJobs;
 });
 expect(jobs).toHaveLength(1);expect(jobs[0]).toMatchObject({calculationId:'calc_canopy',version:1});
});


test('stock separates preliminary demand from a synthetic ledger and prevents excess movements',async({page})=>{
 await login(page,'admin');
 const result=await page.evaluate(async()=>{
  const {preliminaryOrderDemand,newTrainingStock,changeTrainingStock,trainingStockSummary,restoreTrainingStock}=await import('./v2-stock-training.js');
  const now='2026-11-29T10:00:00.000Z',owner={id:'admin',role:'owner'},worker={id:'w',role:'welder'};
  const order={id:'o1',configurationRevision:2,canReleaseProduction:true,finance:{profit:999},source:{clientId:'private',items:[{id:'f1',kind:'frames',draft:{}},{id:'p1',kind:'pickets',draft:{}}]}};
  const demand=preliminaryOrderDemand([order],owner),foreign=preliminaryOrderDemand([order],worker);
  let s=newTrainingStock(now),n=0,rejected=0;
  const initial=trainingStockSummary(s)[0];
  const step=(action,quantity,reference,reason,extra={})=>{
   const event={id:'event-'+(++n),materialId:'training-bar',action,quantity,at:now,...(reference===undefined?{}:{reference}),...(reason===undefined?{}:{reason}),...extra};
   s=changeTrainingStock(s,{expectedRevision:s.revision,event});
  };
  const fail=f=>{try{f()}catch{rejected++}};
  fail(()=>step('reserve',1,'r0'));step('plan',5,'p1');
  const plannedUnknown=trainingStockSummary(s)[0];
  step('count',10,undefined,'Учебный пересчёт');step('reserve',4,'r1');
  const reserved=trainingStockSummary(s)[0];
  fail(()=>step('reserve',7,'r2'));fail(()=>step('reserve',1,'r1'));
  step('receive',2,'p1');fail(()=>step('receive',4,'p1'));
  step('issue',3,'r1');fail(()=>step('issue',2,'r1'));
  step('return',1,'r1');fail(()=>step('return',3,'r1'));
  step('release',1,'r1');fail(()=>step('release',1,'r1'));
  const last=s.events[s.events.length-1];fail(()=>changeTrainingStock(s,{expectedRevision:s.revision,event:last}));
  fail(()=>changeTrainingStock(s,{expectedRevision:0,event:{...last,id:'stale'}}));
  fail(()=>step('count',-1,undefined,'test'));fail(()=>step('reserve',1,'r2',undefined,{materialId:'real-sku'}));
  const restored=restoreTrainingStock({...s,materials:[{onHand:9999}]});
  return {initial,plannedUnknown,reserved,final:trainingStockSummary(restored)[0],rejected,demand,foreign,privateFields:JSON.stringify(demand).includes('private')||JSON.stringify(demand).includes('profit')};
 });
 expect(result.initial).toMatchObject({onHand:null,free:null,forecast:null});
 expect(result.plannedUnknown).toMatchObject({onHand:null,free:null,incoming:5,forecast:null});
 expect(result.reserved).toMatchObject({onHand:10,reserved:4,free:6,incoming:5,forecast:11});
 expect(result.final).toMatchObject({onHand:10,reserved:0,free:10,incoming:3,forecast:13});
 expect(result).toMatchObject({rejected:11,foreign:[],privateFields:false});
 expect(result.demand[0]).toMatchObject({orderId:'o1',configurationRevision:2,canReserve:false,canPurchase:false,canIssue:false});
 expect(result.demand[0].lines[0].rows.length).toBeGreaterThan(0);
 expect(result.demand[0].lines.flatMap(l=>l.rows).every(r=>r.materialId===null&&!['front','back','sheet-area'].includes(r.rowKey))).toBe(true);
});


test('training stock store commits one concurrent movement, restores history and isolates sessions',async({page})=>{
 await login(page,'admin');
 const result=await page.evaluate(async()=>{
  const {createTrainingStockStore}=await import('./v2-stock-store.js');
  const {trainingStockSummary,changeTrainingStock,newTrainingStock}=await import('./v2-stock-training.js');
  const name='kd-stock-test-'+crypto.randomUUID();
  const open=()=>new Promise((resolve,reject)=>{const r=indexedDB.open(name,1);r.onupgradeneeded=()=>r.result.createObjectStore('meta',{keyPath:'key'});r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
  let db=await open(),active=true,rejected=0;
  const actor={id:'owner-a',role:'owner'},now='2026-11-29T10:00:00.000Z';
  let store=createTrainingStockStore(db,actor,()=>active);
  const state=await store.create(now);
  const fail=async f=>{try{await f()}catch{rejected++}};
  const count={instanceId:state.instanceId,expectedRevision:0,event:{id:'e1',materialId:'training-bar',action:'count',quantity:10,reason:'Учебный пересчёт',at:now}};
  const results=await Promise.allSettled([store.move(count),store.move(count)]);
  await fail(()=>store.move({...count,expectedRevision:1}));
  await store.move({instanceId:state.instanceId,expectedRevision:1,event:{id:'e2',materialId:'training-bar',action:'reserve',quantity:4,reference:'r1',at:now}});
  const other=await createTrainingStockStore(db,{id:'owner-b',role:'owner'},()=>true).load();
  await fail(()=>createTrainingStockStore(db,{id:'w',role:'welder'},()=>true));
  active=false;await fail(()=>store.load());
  db.close();db=await open();store=createTrainingStockStore(db,actor,()=>true);
  const restored=await store.load();
  await fail(()=>store.reset(state.instanceId,0,now));
  const reset=await store.reset(state.instanceId,2,now);
  await fail(()=>store.move(count));
  const huge=changeTrainingStock(newTrainingStock(now),{expectedRevision:0,event:{id:'big',materialId:'training-bar',action:'plan',quantity:Number.MAX_SAFE_INTEGER,reference:'p1',at:now}});
  await fail(()=>changeTrainingStock(huge,{expectedRevision:1,event:{id:'overflow',materialId:'training-bar',action:'plan',quantity:1,reference:'p2',at:now}}));
  await fail(()=>changeTrainingStock(huge,{expectedRevision:1,event:{id:'overflow2',materialId:'training-bar',action:'count',quantity:1,reason:'test',at:now}}));
  db.close();indexedDB.deleteDatabase(name);
  return {committed:results.filter(x=>x.status==='fulfilled').length,rejected,other,history:restored.events.map(e=>e.id),restored:trainingStockSummary(restored)[0],reset:trainingStockSummary(reset)[0],newInstance:reset.instanceId!==state.instanceId};
 });
 expect(result).toMatchObject({committed:1,rejected:7,other:null,history:['e1','e2'],restored:{onHand:10,reserved:4,free:6},reset:{onHand:null,free:null},newInstance:true});
});


test('owner stock shows order demand without movements and saves isolated stock operations offline',async({page,context})=>{
 await login(page,'admin');const home=page.locator('#v2HomeScreen');
 await home.locator('[data-v2-action="ruler"]').click();await home.locator('[data-v2-action="catalog"]').click();await home.locator('[data-v2-action="frames"]').click();await home.locator('[data-basket-add]').click();await home.locator('[data-basket-save]').click();
 const detail=page.locator('#surveyDetailsDialog');await expect(detail).toBeVisible();await detail.evaluate(d=>d.close());await page.locator('.nav-btn[data-screen="v2Home"]:visible').click();
 await home.locator('[data-v2-action="sales"]').click();const sales=page.locator('[data-sales-board]');await sales.locator('[data-sales-new]').click();await sales.locator('[data-sales-field="description"]').fill('Учебная потребность');
 const select=sales.locator('[data-sales-field="surveyId"]');await expect(select.locator('option')).toHaveCount(2);await select.selectOption({index:1});await sales.locator('[data-sales-save]').click();await sales.locator('[data-sales-edit]').click();await sales.locator('[data-sales-create-order]').click();
 const order=page.locator('[data-order-board]');await expect(order).toContainText('Производство: заблокировано');await order.locator('[data-order-close]').click();await home.locator('[data-v2-action="workspace"]').click();
 const open=()=>home.locator('.kd-v2-tile[data-v2-action="stock"]').click();await open();const board=page.locator('[data-stock-board]');
 const demand=board.locator('[data-stock-demand-order]');await expect(demand).toHaveCount(1);await demand.locator('summary').click();await expect(demand.locator('[data-stock-demand-row]').first()).toBeVisible();await expect(demand).toContainText('Чистый расход');
 await board.locator('details').filter({has:page.locator('[data-stock-tab="training"]')}).first().locator('summary').click();await board.locator('[data-stock-tab="training"]').click();await board.locator('[data-stock-create]').click();
 const metric=k=>board.locator('[data-stock-metric="'+k+'"]');await expect(metric('onHand')).toHaveText('Не определено');
 const move=async(a,q,reason)=>{await board.locator('[data-stock-action]').selectOption(a);await board.locator('[data-stock-quantity]').fill(String(q));if(reason)await board.locator('[data-stock-reason]').fill(reason);await board.locator('[data-stock-submit]').click();await expect(board.locator('[data-stock-status]')).toHaveText('Сохранено')};
 await move('count',10,'Учебная инвентаризация');await expect(metric('onHand')).toHaveText('10 шт.');
 await context.setOffline(true);try{
  await move('plan',5);await expect(metric('incoming')).toHaveText('5 шт.');await expect(metric('onHand')).toHaveText('10 шт.');
  await move('reserve',4);await expect(metric('free')).toHaveText('6 шт.');await move('issue',3);await expect(metric('onHand')).toHaveText('7 шт.');await expect(metric('reserved')).toHaveText('1 шт.');
  await board.locator('[data-stock-close]').click();await open();await board.locator('details').filter({has:page.locator('[data-stock-tab="training"]')}).first().locator('summary').click();await board.locator('[data-stock-tab="training"]').click();await expect(metric('onHand')).toHaveText('7 шт.');await expect(metric('reserved')).toHaveText('1 шт.');await expect(board.locator('[data-stock-history] summary')).toHaveText('Журнал движений · 4');
 }finally{await context.setOffline(false)}
});


test('finance keeps draft plans separate from debt and checks synthetic receipts and refunds',async({page})=>{
 await login(page,'admin');
 const r=await page.evaluate(async()=>{
  const {draftFinanceQueue,newTrainingFinance,changeTrainingFinance,trainingFinanceSummary,restoreTrainingFinance}=await import('./v2-finance-training.js');
  const now='2026-12-20T10:00:00.000Z',today='2026-12-20',owner={id:'admin',role:'owner'};
  const orders=[{id:'order1',configurationRevision:1,contractStatus:'signed',canIssueContract:true,finance:{totalKop:100000,actualPaidKop:50000,profit:999,plannedPayments:[{id:'p1',label:'Аванс',dueDate:'2026-12-01',amountKop:50000}]},source:{clientId:'secret'}}];
  const draft=draftFinanceQueue(orders,owner,today);
  let s=newTrainingFinance(now),n=0,rejected=0;
  const step=(action,amountKop,occurredDate,extra={})=>{s=changeTrainingFinance(s,{expectedRevision:s.revision,event:{id:'e'+(++n),action,amountKop,occurredDate,method:'bank',at:now,...extra}})};
  const fail=f=>{try{f()}catch{rejected++}};
  step('receipt',5000000,'2026-12-02',{installmentId:'advance'});
  fail(()=>step('receipt',1,'2026-12-03',{installmentId:'advance'}));
  step('expense',2000000,'2026-12-05',{category:'materials'});
  step('refund',1000000,'2026-12-07',{reference:'e1',reason:'Учебный возврат'});
  fail(()=>step('receipt',1000000,'2026-12-03',{installmentId:'advance'}));
  fail(()=>step('refund',4000001,'2026-12-08',{reference:'e1',reason:'test'}));
  step('receipt',1000000,'2026-12-08',{installmentId:'advance'});
  step('expenseReturn',500000,'2026-12-10',{reference:'e3',reason:'Учебный возврат поставщика'});
  fail(()=>step('expenseReturn',2000000,'2026-12-11',{reference:'e3',reason:'test'}));
  fail(()=>step('receipt',1,'2026-12-21',{installmentId:'balance'}));
  fail(()=>changeTrainingFinance(s,{expectedRevision:0,event:s.events[0]}));
  const restored=restoreTrainingFinance(s);
  return {draft,foreign:draftFinanceQueue(orders,{id:'w',role:'welder'},today),final:trainingFinanceSummary(restored,today),before:trainingFinanceSummary(restored,'2026-12-04'),rejected,privateFields:JSON.stringify(draft).includes('secret')||JSON.stringify(draft).includes('"profit":')};
 });
 expect(r.draft[0]).toMatchObject({approvedTotalKop:null,actualPaidKop:null,debtKop:null,overdueKop:null,profitKop:null,knownPlanSubtotalKop:50000,canPostPayment:false,canConfirmHandover:false,plannedPayments:[{scheduleState:'pastPlanDate'}]});
 expect(r.final).toMatchObject({netPaidKop:5000000,debtKop:5000000,overdueKop:5000000,netCashExpensesKop:1500000,cashFlowKop:3500000,profitKop:null});
 expect(r.before).toMatchObject({netPaidKop:5000000,netCashExpensesKop:0,overdueKop:0});
 expect(r).toMatchObject({rejected:6,foreign:[],privateFields:false});
});


test('fulfillment plan is revisioned, respects selected installation and does not confirm delivery',async({page})=>{
 await login(page,'admin');
 const r=await page.evaluate(async()=>{
  const {createOrderDraft,changeOrderFulfillmentPlan,draftFulfillmentQueue,refreshOrderDraft}=await import('./v2-order-draft.js');
  const now='2026-11-29T10:00:00.000Z',later='2026-11-29T11:00:00.000Z',actor={id:'a',role:'owner'};
  const lead={id:'r1',revision:1,createdBy:'a',clientId:'',surveyId:'s1',stage:'proposalDraft',source:'synthetic',description:'synthetic',nextContactDate:null,nextAction:'',lostReason:'',createdAt:now,updatedAt:now};
  const survey={id:'s1',createdBy:'a',clientId:'',status:'draft',updatedAt:now,configuration:{basketDraft:{version:1,items:[{id:'f1',kind:'frames',draft:{gateWidthMm:3400,installation:'none'}}],sitePlacements:[]}}};
  const o=createOrderDraft({lead,survey,actor,now});let rejected=0;
  const fail=f=>{try{f()}catch{rejected++}};
  const plan={mode:'pickup',date:'2026-12-05',responsible:'Учебный исполнитель'};
  fail(()=>changeOrderFulfillmentPlan(o,{plan:{...plan,mode:'installation'},actor,expectedRevision:1,now}));
  fail(()=>changeOrderFulfillmentPlan(o,{plan:{...plan,date:'2026-02-30'},actor,expectedRevision:1,now}));
  fail(()=>changeOrderFulfillmentPlan(o,{plan,actor:{id:'a',role:'surveyor'},expectedRevision:1,now}));
  const next=changeOrderFulfillmentPlan(o,{plan,actor,expectedRevision:1,now});
  fail(()=>changeOrderFulfillmentPlan(next,{plan,actor,expectedRevision:1,now}));
  survey.configuration.basketDraft.items[0].draft.gateWidthMm=4000;survey.updatedAt=later;
  const refreshed=refreshOrderDraft(next,{lead,survey,actor,expectedRevision:2,now:later});
  const stale=draftFulfillmentQueue([refreshed],actor)[0];
  const replanned=changeOrderFulfillmentPlan(refreshed,{plan,actor,expectedRevision:3,now:later});
  const cleared=changeOrderFulfillmentPlan(replanned,{plan:null,actor,expectedRevision:4,now:later});
  return {rejected,next,stale,replanned:draftFulfillmentQueue([replanned],actor)[0],cleared:draftFulfillmentQueue([cleared],actor)[0],foreign:draftFulfillmentQueue([next],{id:'a',role:'surveyor'})};
 });
 expect(r).toMatchObject({rejected:4,next:{revision:2,fulfillmentStatus:'notScheduled',productionStatus:'blocked',fulfillmentPlan:{mode:'pickup',configurationRevision:1}},stale:{status:'outdated',configurationRevision:2,canConfirmHandover:false,actualAt:null},replanned:{status:'draft',plan:{configurationRevision:2}},cleared:{status:'notPlanned',plan:null},foreign:[]});
});


test('training finance store restores events and rejects competing or stale operations',async({page})=>{
 await login(page,'admin');
 const r=await page.evaluate(async()=>{
  const {createTrainingFinanceStore}=await import('./v2-finance-store.js');
  const {trainingFinanceSummary,financeBusinessDate}=await import('./v2-finance-training.js');
  const name='kd-finance-test-'+crypto.randomUUID();
  const open=()=>new Promise((resolve,reject)=>{const r=indexedDB.open(name,1);r.onupgradeneeded=()=>r.result.createObjectStore('meta',{keyPath:'key'});r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
  let db=await open(),active=true,rejected=0;
  const actor={id:'a',role:'owner'},now='2026-12-01T21:00:00.000Z';
  let store=createTrainingFinanceStore(db,actor,()=>active),s=await store.create(now);
  const input={instanceId:s.instanceId,expectedRevision:0,event:{id:'e1',action:'receipt',amountKop:12345,occurredDate:'2026-12-02',method:'bank',installmentId:'advance',at:now}};
  const results=await Promise.allSettled([store.post(input),store.post(input)]);
  const fail=async f=>{try{await f()}catch{rejected++}};
  await fail(()=>store.post({...input,expectedRevision:1}));const other=await createTrainingFinanceStore(db,{id:'b',role:'owner'},()=>true).load();
  active=false;await fail(()=>store.load());db.close();db=await open();store=createTrainingFinanceStore(db,actor,()=>true);
  const saved=await store.load();const reset=await store.reset(s.instanceId,1,now);await fail(()=>store.post(input));db.close();indexedDB.deleteDatabase(name);
  return {committed:results.filter(x=>x.status==='fulfilled').length,rejected,other,events:saved.events.length,summary:trainingFinanceSummary(saved,'2026-12-02'),reset:reset.events.length,businessDate:financeBusinessDate(now)};
 });
 expect(r).toMatchObject({committed:1,rejected:3,other:null,events:1,summary:{netPaidKop:12345,profitKop:null},reset:0,businessDate:'2026-12-02'});
});


test('owner plans pickup and preserves separate training receipt offline',async({page,context})=>{
 await login(page,'admin');const home=page.locator('#v2HomeScreen');
 await home.locator('[data-v2-action="ruler"]').click();await home.locator('[data-v2-action="catalog"]').click();await home.locator('[data-v2-action="frames"]').click();await home.locator('[data-basket-add]').click();await home.locator('[data-basket-save]').click();
 const detail=page.locator('#surveyDetailsDialog');await expect(detail).toBeVisible();await detail.evaluate(d=>d.close());await page.locator('.nav-btn[data-screen="v2Home"]:visible').click();
 await home.locator('[data-v2-action="sales"]').click();const sales=page.locator('[data-sales-board]');await sales.locator('[data-sales-new]').click();await sales.locator('[data-sales-field="description"]').fill('Учебный самовывоз');
 const select=sales.locator('[data-sales-field="surveyId"]');await expect(select.locator('option')).toHaveCount(2);await select.selectOption({index:1});await sales.locator('[data-sales-save]').click();await sales.locator('[data-sales-edit]').click();await sales.locator('[data-sales-create-order]').click();
 const order=page.locator('[data-order-board]');await expect(order).toContainText('Производство: заблокировано');await order.locator('[data-order-close]').click();await home.locator('[data-v2-action="workspace"]').click();
 const open=()=>home.locator('.kd-v2-tile[data-v2-action="truck"]').click();await open();const board=page.locator('[data-finance-board]');
 const row=board.locator('[data-delivery-order]');await expect(row).toHaveCount(1);await row.locator('summary').click();
 await row.locator('[data-delivery-mode]').selectOption('pickup');await row.locator('[data-delivery-date]').fill('2026-12-05');await row.locator('[data-delivery-responsible]').fill('Учебный исполнитель');
 await context.setOffline(true);try{
  await row.locator('[data-delivery-save]').click();await expect(row.locator('summary')).toContainText('2026-12-05');
  await board.locator('[data-finance-tab="training"]').click();await board.locator('[data-finance-create]').click();await board.locator('[data-finance-amount]').fill('123,45');await board.locator('[data-finance-submit]').click();await expect(board.locator('[data-finance-status]')).toHaveText('Сохранено');
  await expect(board.locator('[data-finance-metric="netPaidKop"]')).toContainText('123,45');await expect(board.locator('[data-finance-metric="profitKop"]')).toHaveText('Не определено');
  await board.locator('[data-finance-close]').click();await open();await expect(row.locator('summary')).toContainText('2026-12-05');await board.locator('[data-finance-tab="training"]').click();await expect(board.locator('[data-finance-metric="netPaidKop"]')).toContainText('123,45');
  await board.locator('[data-finance-tab="delivery"]').click();await row.locator('summary').click();await row.locator('[data-finance-open-order]').click();await expect(order).toContainText('Выдача: Самовывоз · 2026-12-05 · предварительно');await expect(order).toContainText('Фактически оплачено: нет данных');
 }finally{await context.setOffline(false)}
});


test('surveyor contact calendar uses existing CRM record and changes its date without duplicates',async({page,context})=>{
 await login(page,'zamer');const home=page.locator('#v2HomeScreen');
 await home.locator('[data-v2-action="sales"]').click();const board=page.locator('[data-sales-board]');
 await board.locator('[data-sales-new]').click();await board.locator('[data-sales-field="description"]').fill('Учебный контакт календаря');
 await board.locator('[data-sales-field="nextContactDate"]').fill('2020-01-01');await board.locator('[data-sales-field="nextAction"]').fill('Позвонить');await board.locator('[data-sales-save]').click();
 const record=board.locator('[data-sales-record]');await expect(record).toHaveCount(1);const id=await record.getAttribute('data-sales-record');await board.locator('[data-sales-close]').click();
 await home.locator('[data-v2-action="calendar"]').click();await expect(board).toContainText('Календарь контактов');await expect(record).toHaveAttribute('data-sales-record',id);
 await board.locator('[data-sales-calendar-filter]').selectOption('overdue');await expect(record).toHaveCount(1);
 await context.setOffline(true);try{
  await record.locator('[data-sales-edit]').click();await board.locator('[data-sales-field="nextContactDate"]').fill('2099-12-31');await board.locator('[data-sales-save]').click();await expect(record).toHaveCount(0);
  await board.locator('[data-sales-calendar-filter]').selectOption('planned');await expect(record).toHaveCount(1);await expect(record).toHaveAttribute('data-sales-record',id);await expect(record).toContainText('2099-12-31');await board.locator('[data-sales-close]').click();
  await home.locator('[data-v2-action="calendar"]').click();await expect(record).toHaveCount(1);await expect(record).toHaveAttribute('data-sales-record',id);
 }finally{await context.setOffline(false)}
});


test('metre site placement editor preserves untouched legacy fractional coordinates',async({page})=>{
 await login(page,'zamer');
 const result=await page.evaluate(async()=>{
  const {mountSitePlacementEditor}=await import('./v2-site-geometry.js');
  const items=[{id:'qa-profile',kind:'profileFence',draft:{lengthMm:12000,heightMm:1800}}];
  const original=[{itemId:'qa-profile',sideId:'А',xMm:1234.5,yMm:-250.125,angleDeg:0}];
  const root=document.createElement('div');document.body.append(root);
  let saved=structuredClone(original),writes=0;
  try{
   mountSitePlacementEditor(root,items,original,{onChange:next=>{saved=structuredClone(next);writes++;return true}});
   const x=root.querySelector('[data-site-field="xMm"]'),y=root.querySelector('[data-site-field="yMm"]'),angle=root.querySelector('[data-site-field="angleDeg"]'),apply=root.querySelector('[data-site-apply]'),status=root.querySelector('[data-site-status]');
   const initial=[x.value,y.value];angle.value='90';apply.click();const rotated=structuredClone(saved);
   x.value='2,345';apply.click();const edited=structuredClone(saved);
   y.value='-0.2501';apply.click();const rejected={writes,status:status.textContent,saved:structuredClone(saved)};
   return {initial,rotated,edited,rejected};
  }finally{root.remove()}
 });
 expect(result.initial).toEqual(['1.2345','-0.250125']);
 expect(result.rotated).toEqual([{itemId:'qa-profile',sideId:'А',xMm:1234.5,yMm:-250.125,angleDeg:90}]);
 expect(result.edited).toEqual([{itemId:'qa-profile',sideId:'А',xMm:2345,yMm:-250.125,angleDeg:90}]);
 expect(result.rejected.writes).toBe(2);
 expect(result.rejected.saved).toEqual(result.edited);
 expect(result.rejected.status).toContain('0,001 м');
});


test('measured sizes use metres in basket and proposal without altering millimetre source',async({page})=>{
 await login(page,'zamer');
 const result=await page.evaluate(async()=>{
  const {basketLine}=await import('./v2-basket.js');
  const {prepareProposal}=await import('./v2-proposal-preparation.js');
  const {SWING_DEFAULTS}=await import('./v2-swing-frame.js');
  const input={...SWING_DEFAULTS,gateWidthMm:3651,wicketWidthMm:950};
  const line=basketLine('frames',input),proposal=prepareProposal([{id:'qa-frame',kind:'frames',draft:input}]);
  return {summary:line.summary,details:proposal.lines[0].details,source:line.draft,price:proposal.totalRub,release:proposal.canReleaseProduction};
 });
 expect(result.summary).toBe('Ворота 3,651 × 1,8 м · отдельная калитка 0,95 × 1,8 м');
 expect(result.details).toContainEqual(['Ворота','3,651 × 1,8 м']);
 expect(result.source.gateWidthMm).toBe(3651);expect(result.source.wicketWidthMm).toBe(950);
 expect(result.price).toBeNull();expect(result.release).toBe(false);
});


// QA-06: internal proposal must not reinterpret a preliminary wicket zone
// as fabricated dimensions or silently change the measured offset units.
test('built-in wicket proposal preserves preliminary placement, metres and release guards',async({page})=>{
 await login(page,'zamer');
 const result=await page.evaluate(async()=>{
  const {basketLine}=await import('./v2-basket.js');
  const {prepareProposal,mountProposalPreparation}=await import('./v2-proposal-preparation.js');
  const input={product:'set',gapMode:'serialConstructionV2',purpose:'chess',profile:'60x40x2',gateWidthMm:3400,gateHeightMm:1800,wicketWidthMm:1000,wicketHeightMm:1800,wicketType:'builtIn',wicketSide:'right',wicketPositionMode:'manual',wicketOffsetMm:'150'};
  const original=structuredClone(input);
  function collect(d){const line=basketLine('frames',d),items=[{id:'qa-built-in',kind:'frames',draft:line.draft}],p=prepareProposal(items);return {summary:line.summary,proposal:p,items,details:Object.fromEntries(p.lines[0].details)};}
  const full=collect(input),shorter=collect({...input,wicketHeightMm:1600,wicketSide:'left',wicketPositionMode:'center'}),legacy=collect({wicketType:'builtIn',wicketHeightMm:1600});
  const root=document.createElement('div');mountProposalPreparation(root,full.items);
  return {full,shorter,legacy,rendered:root.textContent,unchanged:JSON.stringify(input)===JSON.stringify(original),priceDisabled:root.querySelector('[data-proposal-quote]').disabled};
 });
 expect(result.full.details['Запрошенная зона калитки']).toBe('1 × 1,8 м');
 expect(result.full.details['Калитка']).toBeUndefined();
 expect(result.full.details['Створка']).toBe('Правая');
 expect(result.full.details['Положение']).toBe('Отступ 0,15 м от края со стороны петель');
 expect(result.full.details['Конструктив']).toBe('На всю высоту створки');
 expect(result.full.details['Размеры полотна и технологические зазоры']).toBe('Не утверждены');
 expect(result.full.proposal.lines[0].summary).toBe(result.full.summary);
 expect(result.full.items[0].draft.wicketOffsetMm).toBe('150');
 expect(result.shorter.details['Створка']).toBe('Левая');
 expect(result.shorter.details['Положение']).toBe('По центру');
 expect(result.shorter.details['Конструктив']).toBe('Предварительная схема');
 expect(result.legacy.details['Створка']).toBeUndefined();
 expect(result.legacy.details['Конструктив']).toContain('не утверждены');
 for(const c of [result.full,result.shorter,result.legacy]){
  expect(c.proposal.totalRub).toBeNull();expect(c.proposal.lines[0].priceRub).toBeNull();expect(c.proposal.canIssue).toBe(false);expect(c.proposal.canReleaseProduction).toBe(false);
 }
 expect(result.unchanged).toBe(true);expect(result.priceDisabled).toBe(true);
 expect(result.rendered).toContain('Отступ 0,15 м от края со стороны петель');
 expect(result.rendered).toContain('Размеры полотна и технологические зазоры: Не утверждены');
});


test('sliding rollback measurement survives offline basket editing without changing legacy quote',async({page,context})=>{
 test.setTimeout(90000);await login(page,'zamer');const home=page.locator('#v2HomeScreen');
 const contract=await page.evaluate(async()=>{
  const {slidingQuoteMm,buildSlidingCalculation}=await import('./v2-product-editor.js');
  const {normalizeBasketDraft}=await import('./v2-basket-input.js');
  const {prepareProposal}=await import('./v2-proposal-preparation.js');
  const old=normalizeBasketDraft('sliding',{}),base=slidingQuoteMm(old);
  const variants=[{rollbackSide:'left',rollbackFreeMm:0},{rollbackSide:'right',rollbackFreeMm:'6000'},{rollbackSide:'right'},{rollbackSide:'left',rollbackFreeMm:7000}];
  const measurements=variants.map(v=>{const q=slidingQuoteMm(v);return {same:q.total===base.total&&JSON.stringify(q.configuration)===JSON.stringify(base.configuration),site:q.siteMeasurement}});
  const invalid=[{rollbackSide:'unknown',rollbackFreeMm:100},{rollbackSide:'right',rollbackFreeMm:-1},{rollbackSide:'left',rollbackFreeMm:'invalid'},{rollbackSide:'bad'},{rollbackSide:'left',rollbackFreeMm:[]},{rollbackSide:'right',rollbackFreeMm:null}].map(v=>slidingQuoteMm(v).total);
  const row={id:'qa-slide',kind:'sliding',draft:{rollbackSide:'left',rollbackFreeMm:0}};
  const proposal=prepareProposal([row]);const snapshot=buildSlidingCalculation(row.draft,'qa-slide');
  return {old,measurements,invalid,details:Object.fromEntries(proposal.lines[0].details),release:proposal.canReleaseProduction,price:proposal.totalRub,snapshot:snapshot.payload.configuration};
 });
 expect(contract.old).not.toHaveProperty('rollbackSide');expect(contract.old).not.toHaveProperty('rollbackFreeMm');
 expect(contract.measurements.every(x=>x.same)).toBe(true);
 expect(contract.measurements.map(x=>x.site.status)).toEqual(['short','nominalFits','distanceUnknown','nominalFits']);
 expect(contract.measurements.every(x=>x.site.installationVerified===false)).toBe(true);
 expect(contract.invalid).toEqual([null,null,null,null,null,null]);
 expect(contract.details['Свободно от края проёма']).toBe('0 м');expect(contract.release).toBe(false);expect(contract.price).toBeNull();
 expect(contract.snapshot.rollbackSide).toBe('left');expect(contract.snapshot.rollbackFreeMm).toBe(0);
 await expect.poll(()=>page.evaluate(async()=>Boolean((await navigator.serviceWorker.getRegistration('./'))?.active)),{timeout:20000}).toBe(true);
 await page.reload();await expect(home).toBeVisible({timeout:20000});
 await expect.poll(()=>page.evaluate(()=>Boolean(navigator.serviceWorker.controller)),{timeout:15000}).toBe(true);
 await context.setOffline(true);
 try{
  await home.locator('[data-v2-action="catalog"]').click();await home.locator('[data-v2-action="sliding"]').click();
  const field=k=>home.locator('[data-product-field="'+k+'"]'),side=field('rollbackSide'),free=field('rollbackFreeMm');
  await expect(side).toHaveValue('unknown');await expect(free).toBeHidden();
  await side.selectOption('left');await free.fill('5,8');await expect(home.locator('[data-sliding-rollback-summary]')).toContainText('0,2 м');
  await side.selectOption('right');await expect(free).toHaveValue('');await expect(home.locator('[data-sliding-rollback-summary]')).toContainText('не измерено');
  await free.fill('6,1');await expect(home.locator('[data-sliding-rollback-summary]')).toHaveAttribute('data-sliding-rollback-summary','nominalFits');
  await home.locator('[data-sliding-live-details]>summary').click();await expect(home.locator('[data-sliding-rollback-plan]')).toHaveAttribute('data-sliding-rollback-plan','right');
  await home.locator('[data-basket-add]').click();await expect(home.locator('[data-basket-line]')).toContainText('свободно 6,1 м');
  await home.locator('[data-basket-save]').click();const dialog=page.locator('#surveyDetailsDialog');await expect(dialog).toBeVisible({timeout:20000});
  const view=dialog.locator('[data-saved-sliding-drawing]');await view.locator('summary').click();await expect(view.locator('[data-sliding-rollback-plan]')).toHaveAttribute('data-sliding-rollback-plan','right');
  await dialog.locator('[data-restore-basket]').click();await home.locator('[data-basket-edit]').first().click();await expect(side).toHaveValue('right');await expect(free).toHaveValue('6.1');
  await free.fill('0');await expect(home.locator('[data-sliding-rollback-summary]')).toHaveAttribute('data-sliding-rollback-summary','short');
  await home.locator('[data-basket-add]').click();await home.locator('[data-basket-save]').click();await expect(dialog.locator('[data-saved-basket-line]')).toHaveCount(1);await expect(dialog.locator('[data-saved-basket-line]')).toContainText('свободно 0 м');
 }finally{await context.setOffline(false)}
});

test('approximate materials balance never treats draft demand or unknown consumption as stock movements',async({page})=>{
 await login(page,'admin');
 const result=await page.evaluate(async()=>{
  const {approximateMaterialBalance:p}=await import('./v2-stock-training.js');
  const actor={role:'owner',id:'demo'},materialId='demo-tube',at='2026-12-04T05:30:00.000Z';
  const event=(id,kind,quantity,extra={})=>({id,materialId,kind,quantity,at,...(kind==='count'?{reason:'synthetic count'}:{sourceId:id}),...extra});
  const events=[event('a','count',50),event('b','purchase',20),event('c','consumption',30)];
  const run=(events,demand=45,a=actor)=>p({materialId,events,demand},a);
  let rejected=0;for(const fn of [()=>run([...events,event('d','consumption',1,{sourceId:'c'})]),()=>run([...events,events[2]]),()=>run(events,45,{role:'welder',id:'w'})])try{fn()}catch{rejected++}
  return {normal:run(events),draft:run(events,99),unknown:run([...events,event('d','consumption',null)]),noCount:run([events[1]]),negative:run([...events,event('d','consumption',99)]),recount:run([...events,event('d','consumption',null),event('e','count',7)]),rejected};
 });
 expect(result.normal).toMatchObject({estimatedBalance:40,shortage:5,trainingOnly:true,canAffectRealStock:false,canPurchase:false});
 expect(result.draft).toMatchObject({estimatedBalance:40,shortage:59});
 expect(result.unknown).toMatchObject({estimatedBalance:null,shortage:null,unknownSinceCount:1});
 expect(result.noCount).toMatchObject({estimatedBalance:null,shortage:null});
 expect(result.negative).toMatchObject({estimatedBalance:-59,shortage:null,needsReconciliation:true});
 expect(result.recount).toMatchObject({estimatedBalance:7,unknownSinceCount:0});
 expect(result.rejected).toBe(3);
});

test('simple material inputs are isolated, persistent offline and reject duplicate receipts',async({page,context})=>{
 await login(page,'admin');
 const home=page.locator('#v2HomeScreen');await expect(home.locator('[data-v2-action="stock"]')).toBeVisible();
 const open=()=>home.locator('.kd-v2-tile[data-v2-action="stock"]').click();await open();
 const board=page.locator('[data-stock-board]');const simple=()=>board.locator('[data-stock-tab="simple"]').click();await simple();
 await expect(board.locator('[data-simple-balance]')).toHaveText('Не определено');
 const put=async(action,qty,ref)=>{await board.locator('[data-simple-action]').selectOption(action);await board.locator('[data-simple-quantity]').fill(String(qty));await board.locator('[data-simple-reference]').fill(ref);await board.locator('[data-simple-submit]').click()};
 await put('purchase',20,'batch-1');await expect(board.locator('[data-stock-status]')).toHaveText('Сохранено');
 await expect(board.locator('[data-simple-balance]')).toHaveText('Не определено');
 await context.setOffline(true);try{
  await put('count',15,'Учебная сверка');await expect(board.locator('[data-stock-status]')).toHaveText('Сохранено');
  await put('purchase',5,'batch-2');await expect(board.locator('[data-stock-status]')).toHaveText('Сохранено');
  await expect(board.locator('[data-simple-balance]')).toHaveText('20 шт.');
  await put('purchase',5,'batch-2');await expect(board.locator('[data-stock-status]')).toContainText('Повтор');
  await expect(board.locator('[data-simple-balance]')).toHaveText('20 шт.');
  await board.locator('[data-stock-close]').click();await open();await simple();
  await expect(board.locator('[data-simple-balance]')).toHaveText('20 шт.');
  await expect(board.locator('[data-simple-history] summary')).toHaveText('История · 3');
  await expect(board.locator('[data-simple-warning]')).toContainText('не определены');
 }finally{await context.setOffline(false)}
 await board.locator('details').filter({has:page.locator('[data-stock-tab="training"]')}).first().locator('summary').click();
 await board.locator('[data-stock-tab="training"]').click();await expect(board.locator('[data-stock-create]')).toBeVisible();
});

test('synthetic accrual settlement separates accepted costs, payments, stock batches and unknown tariffs',async({page})=>{
 await login(page,'admin');
 const r=await page.evaluate(async()=>{
  const {trainingAccrualSettlement}=await import('./v2-finance-training.js');
  const actor={role:'owner',id:'demo'},at='2026-12-04T05:30:00.000Z';
  const a=(instanceId,amountKop,costGroup='wages',costTarget='product',payeeId='worker')=>({trainingOnly:true,instanceId,operationId:'same-task:5',payeeId,targetId:'demo-target',costGroup,costTarget,acceptedAt:at,tariffRevision:amountKop===null?null:'training-test-v1',amountKop});
  const entries=[a('one',1000),a('two',2000),a('three',3000,'installation','product','contractor'),a('four',4000,'wages','stockBatch')];
  const p={trainingOnly:true,id:'payment-1',instanceId:'two',operationId:'same-task:5',payeeId:'worker',paidAt:at,amountKop:500};
  const run=(accruals,payments=[],who=actor)=>trainingAccrualSettlement({accruals,payments},who);
  let rejected=0;for(const f of [()=>run([...entries,entries[0]]),()=>run(entries,[p,p]),()=>run(entries,[{...p,amountKop:2001}]),()=>run(entries,[{...p,payeeId:'other'}]),()=>run(entries,[],{role:'welder',id:'worker'})])try{f()}catch{rejected++}
  return {before:run(entries),after:run(entries,[p]),unknown:run([...entries,a('unknown',null)],[p]),rejected};
 });
 expect(r.before).toMatchObject({totalAccruedKop:10000,totalRemainingKop:10000,paidKop:0,knownProductWagesKop:3000,knownInstallationKop:3000,knownBatchWagesKop:4000});
 expect(r.after).toMatchObject({totalAccruedKop:10000,totalRemainingKop:9500,paidKop:500,knownProductWagesKop:3000,knownInstallationKop:3000,knownBatchWagesKop:4000,profitKop:null,canAffectRealFinance:false});
 expect(r.unknown).toMatchObject({totalAccruedKop:null,totalRemainingKop:null,knownAccruedKop:10000,unknownCount:1});
 expect(r.rejected).toBe(5);
});

test('modern training acceptance archives accruals atomically and reset keeps partial settlement',async({page})=>{
 await login(page,'admin');
 const r=await page.evaluate(async()=>{
  const {createTrainingStore}=await import('./v2-production-store.js'),{createTrainingFinanceStore}=await import('./v2-finance-store.js'),{TRAINING_ACTORS:a}=await import('./v2-production-training.js'),{trainingAccrualSettlement:summary}=await import('./v2-finance-training.js');
  const name='kd-settlement-test-'+crypto.randomUUID(),owner={id:'owner-a',role:'owner'},now='2026-12-04T05:30:00.000Z';
  const open=()=>new Promise((resolve,reject)=>{const r=indexedDB.open(name,1);r.onupgradeneeded=()=>r.result.createObjectStore('meta',{keyPath:'key'});r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
  let db=await open(),p=createTrainingStore(db,owner,()=>true),f=createTrainingFinanceStore(db,owner,()=>true),route=await p.create('masterBatch',now);
  const step=async(action,extra={})=>{route=await p.transition({instanceId:route.instanceId,expectedRevision:route.revision,taskId:route.tasks[0].id,actor:a.owner,action,now,...extra})};
  const prepare=async()=>{await step('assign',{assignee:a.master.id,dueDate:null});await step('start');await step('complete')};
  await prepare();const before=await f.loadSettlement();
  const input={instanceId:route.instanceId,expectedRevision:route.revision,taskId:route.tasks[0].id,actor:a.owner,action:'accept',acceptedQuantity:200,now};
  const competing=await Promise.allSettled([p.transition(input),p.transition(input)]);route=await p.load();
  let ledger=await f.loadSettlement(),first=ledger.accruals[0],payment={trainingOnly:true,id:'payment-1',instanceId:first.instanceId,operationId:first.operationId,payeeId:first.payeeId,paidAt:now,amountKop:50000};
  const paid=await f.paySettlement({expectedRevision:ledger.revision,payment});
  let rejected=0;try{await f.paySettlement({expectedRevision:paid.revision,payment})}catch{rejected++}
  route=await p.reset(route.instanceId,route.revision,'masterBatch',now);await prepare();await step('accept',{acceptedQuantity:200});
  const other=await createTrainingFinanceStore(db,{id:'owner-b',role:'owner'},()=>true).loadSettlement();
  const oldFinance=await f.load();db.close();db=await open();f=createTrainingFinanceStore(db,owner,()=>true);
  ledger=await f.loadSettlement();const final=summary(ledger,owner);db.close();indexedDB.deleteDatabase(name);
  return {before,competing:competing.filter(x=>x.status==='fulfilled').length,rejected,other,oldFinance,ledger,final};
 });
 expect(r).toMatchObject({before:{revision:0},competing:1,rejected:1,other:{revision:0},oldFinance:null,ledger:{revision:3},final:{totalAccruedKop:600000,paidKop:50000,totalRemainingKop:550000,knownBatchWagesKop:600000,knownProductWagesKop:0,profitKop:null}});
 expect(new Set(r.ledger.accruals.map(a=>a.instanceId)).size).toBe(2);
 expect(r.ledger.accruals[0].operationId).toBe(r.ledger.accruals[1].operationId);
});


test('accepted work without a rate reaches the same personal archive exactly once and cannot be paid',async({page,context})=>{
 await login(page,'admin');
 const result=await page.evaluate(async()=>{
  const {createTrainingStore}=await import('./v2-production-store.js'),{createTrainingFinanceStore}=await import('./v2-finance-store.js'),{TRAINING_ACTORS:a,trainingWageSummary,trainingOperationTitle}=await import('./v2-production-training.js'),{trainingAccrualSettlement}=await import('./v2-finance-training.js'),{mountProductionBoard}=await import('./v2-production-ui.js');
  const name='kd-unknown-rate-'+crypto.randomUUID(),owner={id:'owner-demo',role:'owner'},now='2026-12-05T05:30:00.000Z';
  const open=()=>new Promise((resolve,reject)=>{const r=indexedDB.open(name,1);r.onupgradeneeded=()=>r.result.createObjectStore('meta',{keyPath:'key'});r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
  let db=await open(),store=createTrainingStore(db,owner,()=>true),finance=createTrainingFinanceStore(db,owner,()=>true),route=await store.create('unpricedSheathing',now);
  const step=async(task,action,actor=a.owner,extra={})=>{route=await store.transition({instanceId:route.instanceId,expectedRevision:route.revision,taskId:task.id,actor,action,now,...extra})};
  const [swing,sheath,mount]=route.tasks;
  await step(swing,'assign',a.owner,{assignee:a.master.id,dueDate:null});await step(swing,'start',a.master);await step(swing,'complete',a.master);await step(swing,'accept');
  await step(sheath,'assign',a.owner,{assignee:a.sheather.id,dueDate:null});await step(sheath,'start',a.sheather);await step(sheath,'complete',a.sheather);
  const before=await finance.loadSettlement();await step(sheath,'return',a.owner,{reason:'Учебная доработка'});await step(sheath,'start',a.sheather);await step(sheath,'complete',a.sheather);
  const input={instanceId:route.instanceId,expectedRevision:route.revision,taskId:sheath.id,actor:a.owner,action:'accept',now};
  const competing=await Promise.allSettled([store.transition(input),store.transition(input)]);route=await store.load();
  let ledger=await finance.loadSettlement(),row=ledger.accruals.find(x=>x.payeeId===a.sheather.id),paymentDenied=false;
  try{await finance.paySettlement({expectedRevision:ledger.revision,payment:{trainingOnly:true,id:'not-payable',instanceId:row.instanceId,operationId:row.operationId,payeeId:row.payeeId,paidAt:now,amountKop:1}})}catch{paymentDenied=true}
  await step(mount,'assign',a.owner,{assignee:a.contractor.id,dueDate:null});await step(mount,'start',a.contractor);await step(mount,'complete',a.contractor);await step(mount,'accept');
  const current=trainingWageSummary(route,a.owner),personal=await store.loadPersonalSettlement(a.sheather),contractor=await store.loadPersonalSettlement(a.contractor);
  db.close();db=await open();store=createTrainingStore(db,owner,()=>true);finance=createTrainingFinanceStore(db,owner,()=>true);route=await store.load();
  ledger=await finance.loadSettlement();const restored=trainingAccrualSettlement(ledger,owner),again=await store.loadPersonalSettlement(a.sheather);
  const dialog=document.createElement('dialog');document.body.append(dialog);mountProductionBoard(dialog,{store,orderStore:{list:async()=>[]},actor:owner});dialog.showModal();
  return {before,competing:competing.filter(x=>x.status==='fulfilled').length,row,paymentDenied,current,personal,contractor,ledger,restored,again,title:trainingOperationTitle(row.operationId)};
 });
 expect(result).toMatchObject({before:{revision:1},competing:1,paymentDenied:true,row:{amountKop:null,tariffRevision:null,costGroup:'wages'},current:{accruedKop:null,wagesKop:null,installationKop:88800,unknownCount:1,knownAccruedKop:155400,canAffectRealPayroll:false},personal:{totalAccruedKop:null,totalRemainingKop:null,paidKop:0,unknownCount:1},contractor:{totalAccruedKop:88800},ledger:{revision:3,payments:[]},restored:{totalAccruedKop:null,unknownCount:1},title:'Зашивка'});
 expect(result.personal.rows).toHaveLength(1);expect(result.again).toEqual(result.personal);
 const board=page.locator('[data-production-board]'),role=board.locator('[data-production-role]');
 await expect(board.locator('[data-production-wage-total]')).toHaveText('Ожидает расценки');
 await context.setOffline(true);try{
  await role.selectOption('sheather');
  await expect(board.locator('[data-production-wage-entry]')).toHaveCount(1);
  await expect(board.locator('[data-production-wage-entry]')).toContainText('Ожидает расценки');
  await expect(board.locator('[data-personal-metric="totalAccruedKop"]')).toHaveText('Не определено');
  await expect(board.locator('[data-production-personal-settlement]')).toContainText('Есть начисления с неизвестной суммой: 1');
 }finally{await context.setOffline(false)}
});

test('sheet procurement draft uses existing sheet counts and never invents missing specifications',async({page})=>{
 await login(page,'admin');
 const r=await page.evaluate(async()=>{
  const {preliminarySheetProcurement:p}=await import('./v2-material-quantities.js'),{canopyPlan}=await import('./v2-canopy.js'),{profileFencePlan}=await import('./v2-profile-fence.js');
  const items=[{id:'f',kind:'profileFence',draft:{lengthMm:12000,heightMm:1800,fullMm:1200,workingMm:1140}},{id:'r',kind:'canopy',draft:{coverage:'Профнастил'}},{id:'p',kind:'canopy',draft:{coverage:'Поликарбонат'}},{id:'bare',kind:'canopy',draft:{coverage:'Без покрытия'}},{id:'open',kind:'artFences',draft:{fill:'open'}},{id:'filled',kind:'artFences',draft:{fill:'sheet'}},{id:'s',kind:'frames',draft:{fill:'none'}}];
  const q=p(items),f=profileFencePlan(items[0].draft).plan,roof=canopyPlan(items[1].draft).plan.roof,poly=canopyPlan(items[2].draft).plan.roof;
  let duplicateDenied=false;try{p([...items,items[0]])}catch{duplicateDenied=true}
  return {q,f:f.sheets,roof,poly,duplicateDenied};
 });
 expect(r.q).toMatchObject({status:'preliminary',canPurchase:false});
 const rows=r.q.rows,f=rows.find(x=>x.itemId==='f'),roof=rows.find(x=>x.itemId==='r'),poly=rows.filter(x=>x.itemId==='p');
 expect(f).toMatchObject({material:'profileSheet',lengthMm:1800,widthMm:1200,workingWidthMm:1140,quantity:r.f});
 expect(roof).toMatchObject({lengthMm:r.roof.partLengthMm,widthMm:r.roof.fullWidthMm,quantity:r.roof.totalParts});
 expect(poly.reduce((n,x)=>n+x.lengthMm*x.quantity,0)).toBe(r.poly.buyMeters*1000);
 expect(poly.every(x=>x.cutLengthMm===r.poly.arcMm&&x.widthMm===r.poly.fullWidthMm)).toBe(true);
 expect(rows.find(x=>x.itemId==='filled')).toMatchObject({material:'profileSheet',quantity:null});
 expect(rows.some(x=>['bare','open','s'].includes(x.itemId))).toBe(false);
 expect(rows.every(x=>x.color===null&&x.thicknessMm===null&&x.canPurchase===false)).toBe(true);
 expect(r.duplicateDenied).toBe(true);
});
test('sheet procurement context reads current object address only for owner',async({page})=>{
 await login(page,'admin');
 const r=await page.evaluate(async()=>{
  const {createLocalOrderStore}=await import('./v2-order-store.js'),name='kd-sheet-context-'+crypto.randomUUID();
  const db=await new Promise((ok,err)=>{const r=indexedDB.open(name,1);r.onupgradeneeded=()=>{for(const s of ['meta','clients','surveys'])r.result.createObjectStore(s,{keyPath:s==='meta'?'key':'id'})};r.onsuccess=()=>ok(r.result);r.onerror=()=>err(r.error)});
  const now='2026-11-29T10:00:00.000Z',later='2026-11-29T11:00:00.000Z',actor={id:'a',role:'owner'};
  const lead={id:'r1',revision:1,createdBy:'a',clientId:'c1',surveyId:'s1',stage:'proposalDraft',source:'synthetic',description:'synthetic',nextContactDate:null,nextAction:'',lostReason:'',createdAt:now,updatedAt:now};
  const survey={id:'s1',createdBy:'a',clientId:'c1',status:'draft',updatedAt:now,address:'Учебный объект 1',configuration:{basketDraft:{version:1,items:[{id:'f1',kind:'frames',draft:{gateWidthMm:3400}}],sitePlacements:[]}}};
  const seed=()=>new Promise((resolve,reject)=>{const tx=db.transaction(['meta','clients','surveys'],'readwrite');tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);tx.objectStore('meta').put({key:'kd-v2-sales-draft:r1',value:lead});tx.objectStore('clients').put({id:'c1',address:'Другой адрес клиента'});tx.objectStore('surveys').put(survey)});
  await seed();const store=createLocalOrderStore(db,actor,()=>true),o=await store.save({id:'r1',expectedRevision:0,now});
  const current=await store.sheetProcurementContext(o.id,o.revision);
  survey.address='Учебный объект 2';survey.updatedAt=later;await seed();const stale=await store.sheetProcurementContext(o.id,o.revision);
  const updated=await store.save({id:o.id,expectedRevision:o.revision,operation:'refresh',now:later}),newContext=await store.sheetProcurementContext(o.id,updated.revision),oldVersion=await store.sheetProcurementContext(o.id,o.revision);
  let denied=false;try{await createLocalOrderStore(db,{id:'a',role:'surveyor'},()=>true).sheetProcurementContext(o.id,updated.revision)}catch{denied=true}
  db.close();indexedDB.deleteDatabase(name);return {current,stale,newContext,oldVersion,denied};
 });
 expect(r).toMatchObject({current:{address:'Учебный объект 1',sourceStatus:'current',canPurchase:false},stale:{address:null,sourceStatus:'sourceChanged'},newContext:{address:'Учебный объект 2',sourceStatus:'current'},oldVersion:{address:null,sourceStatus:'orderChanged'},denied:true});
});

test('owner sheet list shows draft sizes, unknown color and filters offline',async({page,context})=>{
 await login(page,'admin');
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
 }finally{await context.setOffline(false)}
});

test('optional sheet specification survives normalization and stays bound to its material',async({page})=>{
 await login(page,'admin');
 const r=await page.evaluate(async()=>{
  const {normalizeBasketDraft,recoveryDraft}=await import('./v2-basket-input.js'),{preliminarySheetProcurement}=await import('./v2-material-quantities.js');
  const spec={material:'profileSheet',color:'Учебный RAL',thicknessMm:'0,5',profile:'Учебный профиль',coating:'Двусторонний'};
  const d=normalizeBasketDraft('profileFence',{sheetSpec:spec}),old=normalizeBasketDraft('profileFence',{}),poly=normalizeBasketDraft('canopy',{coverage:'Поликарбонат',sheetSpec:spec});
  const roof=normalizeBasketDraft('canopy',{coverage:'Поликарбонат',sheetSpec:{material:'polycarbonate',color:'Учебная бронза',thicknessMm:'8',polyType:'Сотовый'}});
  let denied=false;try{normalizeBasketDraft('profileFence',{sheetSpec:{...spec,thicknessMm:'-1'}})}catch{denied=true}
  return {d,old,poly,roof,recovery:recoveryDraft('profileFence',{sheetSpec:{...spec,thicknessMm:'0.'}}),denied,rows:preliminarySheetProcurement([{id:'f',kind:'profileFence',draft:d},{id:'r',kind:'canopy',draft:roof}]).rows};
 });
 expect(r.d.sheetSpec).toMatchObject({color:'Учебный RAL',thicknessMm:0.5,profile:'Учебный профиль',coating:'Двусторонний'});
 expect(r.old.sheetSpec).toBeUndefined();expect(r.poly.sheetSpec).toBeUndefined();expect(r.recovery.sheetSpec.thicknessMm).toBe('0.');expect(r.denied).toBe(true);
 expect(r.rows.find(x=>x.itemId==='f')).toMatchObject({color:'Учебный RAL',thicknessMm:0.5,needsDetails:false,canPurchase:false});
 expect(r.rows.filter(x=>x.itemId==='r').every(x=>x.color==='Учебная бронза'&&x.polyType==='Сотовый'&&x.thicknessMm===8&&x.needsDetails===false&&!x.canPurchase)).toBe(true);
});

test('gate sheet choices are optional and never fabricate a purchase layout',async({page})=>{
 await login(page,'admin');
 const r=await page.evaluate(async()=>{
  const {normalizeBasketDraft}=await import('./v2-basket-input.js'),{preliminarySheetProcurement}=await import('./v2-material-quantities.js'),{ART_GATE_CATALOG}=await import('./v2-art-gates.js');
  const spec={material:'profileSheet',color:'Учебный цвет',thicknessMm:'0,5',profile:'Учебный',coating:'Двусторонний'},a=ART_GATE_CATALOG[0].article;
  const art=normalizeBasketDraft('artGates',{article:a,fill:'sheet',sheetSpec:spec}),old=normalizeBasketDraft('artGates',{article:a}),open=normalizeBasketDraft('artGates',{article:a,fill:'open',sheetSpec:spec});
  const fence=normalizeBasketDraft('artFences',{fill:'sheet',sheetSpec:spec}),frames=normalizeBasketDraft('frames',{fill:'none',sheetSpec:spec}),sliding=normalizeBasketDraft('sliding',{frame:'prof',fill:true,sheetSpec:spec});
  return {art,old,open,fence,frames,sliding,rows:preliminarySheetProcurement([{id:'art',kind:'artGates',draft:art},{id:'open',kind:'artGates',draft:open},{id:'fence',kind:'artFences',draft:fence},{id:'sliding',kind:'sliding',draft:sliding}]).rows};
 });
 expect(r.old.fill).toBeUndefined();expect(r.open.sheetSpec).toBeUndefined();expect(r.frames.sheetSpec).toBeUndefined();
 expect(r.art.sheetSpec).toMatchObject({color:'Учебный цвет',thicknessMm:0.5});expect(r.fence.sheetSpec).toEqual(r.art.sheetSpec);expect(r.sliding.sheetSpec).toEqual(r.art.sheetSpec);
 expect(r.rows).toHaveLength(3);expect(r.rows.every(x=>x.material==='profileSheet'&&x.quantity===null&&x.color==='Учебный цвет'&&x.needsDetails&&!x.canPurchase)).toBe(true);
});

test('owner settlement board registers a partial synthetic payment and preserves archive offline',async({page,context})=>{
 await login(page,'admin');
 await page.evaluate(async()=>{
  const {createTrainingStore}=await import('./v2-production-store.js'),{createTrainingFinanceStore}=await import('./v2-finance-store.js'),{TRAINING_ACTORS:a}=await import('./v2-production-training.js'),{mountFinanceDeliveryBoard}=await import('./v2-finance-ui.js');
  const db=await new Promise((ok,err)=>{const r=indexedDB.open('kd-settlement-board-'+crypto.randomUUID(),1);r.onupgradeneeded=()=>r.result.createObjectStore('meta',{keyPath:'key'});r.onsuccess=()=>ok(r.result);r.onerror=()=>err(r.error)});
  const actor={id:'owner-demo',role:'owner'},now='2026-12-04T05:30:00.000Z',p=createTrainingStore(db,actor,()=>true),store=createTrainingFinanceStore(db,actor,()=>true);let route=await p.create('masterBatch',now);
  for(const action of ['assign','start','complete','accept'])route=await p.transition({instanceId:route.instanceId,expectedRevision:route.revision,taskId:route.tasks[0].id,actor:a.owner,action,now,...(action==='assign'?{assignee:a.master.id,dueDate:null}:action==='accept'?{acceptedQuantity:200}:{})});
  const dialog=document.createElement('dialog');document.body.append(dialog);mountFinanceDeliveryBoard(dialog,{store,orderStore:{list:async()=>[]},actor,initialTab:'settlement'});dialog.showModal();
 });
 const board=page.locator('[data-finance-board]');const value=key=>board.locator('[data-settlement-metric="'+key+'"]');
 const rub=n=>new Intl.NumberFormat('ru-RU',{style:'currency',currency:'RUB'}).format(n);
 await expect(value('totalAccruedKop')).toHaveText(rub(3000));await expect(board.locator('[data-settlement-payee="training-master"]')).toContainText('Универсальный мастер');
 await context.setOffline(true);try{
  await board.locator('[data-settlement-amount]').fill('5000');await board.locator('[data-settlement-submit]').click();await expect(board.locator('[data-finance-status]')).toContainText('превышает остаток');
  await board.locator('[data-settlement-amount]').fill('500');await board.locator('[data-settlement-submit]').click();await expect(board.locator('[data-finance-status]')).toHaveText('Сохранено');await expect(value('paidKop')).toHaveText(rub(500));await expect(value('totalRemainingKop')).toHaveText(rub(2500));await expect(board.locator('[data-settlement-history] > summary')).toHaveText('История выплат · 1');await expect(board.locator('[data-settlement-history] > [data-settlement-payment-group]')).toHaveCount(1);
  await board.locator('[data-settlement-refresh]').click();await expect(value('paidKop')).toHaveText(rub(500));await expect(board.locator('[data-settlement-history] > summary')).toHaveText('История выплат · 1');await expect(board.locator('[data-settlement-history] > [data-settlement-payment-group]')).toHaveCount(1);
 }finally{await context.setOffline(false)}
});

test('training personal settlement returns only own archived payments and hides other totals',async({page})=>{
 await login(page,'admin');
 const r=await page.evaluate(async()=>{
  const {newTrainingSettlement,mergeTrainingAccruals,postTrainingSettlementPayment,trainingPersonalSettlement}=await import('./v2-finance-training.js'),{TRAINING_ACTORS:a}=await import('./v2-production-training.js');
  const owner={role:'owner',id:'owner-demo'},at='2026-12-04T05:30:00.000Z';
  const mk=(role,group,n)=>({trainingOnly:true,instanceId:'same',operationId:'op:'+role,payeeId:a[role].id,targetId:'private-target',costGroup:group,costTarget:'product',acceptedAt:at,tariffRevision:'test',amountKop:n});
  let ledger=mergeTrainingAccruals(newTrainingSettlement(),[mk('master','wages',10000),mk('contractor','installation',20000),mk('painter','wages',30000)],owner);
  ledger=postTrainingSettlementPayment(ledger,{expectedRevision:ledger.revision,payment:{trainingOnly:true,id:'p',instanceId:'same',operationId:'op:master',payeeId:a.master.id,paidAt:at,amountKop:5000}},owner);
  let denied=0;for(const actor of [{role:'master',id:a.painter.id},a.owner,{role:'surveyor',id:'fake'}])try{trainingPersonalSettlement(ledger,owner,actor)}catch{denied++}
  return {master:trainingPersonalSettlement(ledger,owner,a.master),contractor:trainingPersonalSettlement(ledger,owner,a.contractor),sheather:trainingPersonalSettlement(ledger,owner,a.sheather),denied};
 });
 expect(r.master).toMatchObject({totalAccruedKop:10000,paidKop:5000,totalRemainingKop:5000});expect(r.master.rows).toHaveLength(1);expect(r.master.payments).toHaveLength(1);
 expect(r.contractor).toMatchObject({totalAccruedKop:20000,paidKop:0,totalRemainingKop:20000,payments:[]});expect(r.sheather).toMatchObject({totalAccruedKop:0,rows:[],payments:[]});expect(r.denied).toBe(3);
 expect(JSON.stringify(r.master)).not.toContain('private-target');expect(JSON.stringify(r.master)).not.toContain('contractor');expect(r.master.summary).toBeUndefined();expect(r.master.revision).toBeUndefined();
});

test('training role switch reads only own archive after reset and refresh offline',async({page,context})=>{
 await login(page,'admin');
 await page.evaluate(async()=>{
  const {createTrainingStore}=await import('./v2-production-store.js'),{createTrainingFinanceStore}=await import('./v2-finance-store.js'),{TRAINING_ACTORS:a}=await import('./v2-production-training.js'),{mountProductionBoard}=await import('./v2-production-ui.js');
  const db=await new Promise((ok,err)=>{const r=indexedDB.open('kd-personal-board-'+crypto.randomUUID(),1);r.onupgradeneeded=()=>r.result.createObjectStore('meta',{keyPath:'key'});r.onsuccess=()=>ok(r.result);r.onerror=()=>err(r.error)});
  const actor={id:'owner-demo',role:'owner'},now='2026-12-04T05:30:00.000Z',store=createTrainingStore(db,actor,()=>true),finance=createTrainingFinanceStore(db,actor,()=>true);
  let route=await store.create('filledContractor',now);
  for(const task of route.tasks){
   const assignee=task.role==='swing'?a.master.id:a[task.role].id;
   for(const action of ['assign','start','complete','accept'])route=await store.transition({instanceId:route.instanceId,expectedRevision:route.revision,taskId:task.id,actor:a.owner,action,now,...(action==='assign'?{assignee,dueDate:null}:{})});
  }
  const ledger=await finance.loadSettlement(),row=ledger.accruals.find(x=>x.payeeId===a.contractor.id);
  await finance.paySettlement({expectedRevision:ledger.revision,payment:{trainingOnly:true,id:'demo-payment',instanceId:row.instanceId,operationId:row.operationId,payeeId:row.payeeId,paidAt:now,amountKop:10000}});
  await store.reset(route.instanceId,route.revision,'masterBatch',now);
  const dialog=document.createElement('dialog');document.body.append(dialog);mountProductionBoard(dialog,{store,orderStore:{list:async()=>[]},actor});dialog.showModal();
 });
 const board=page.locator('[data-production-board]'),role=board.locator('[data-production-role]'),personal=board.locator('[data-production-personal-settlement]');
 const rub=n=>new Intl.NumberFormat('ru-RU',{style:'currency',currency:'RUB'}).format(n);
 const metric=k=>personal.locator('[data-personal-metric="'+k+'"]');
 await context.setOffline(true);try{
  await role.selectOption('contractor');await expect(metric('totalAccruedKop')).toHaveText(rub(888));await expect(metric('paidKop')).toHaveText(rub(100));await expect(metric('totalRemainingKop')).toHaveText(rub(788));
  await expect(personal.locator('[data-personal-accruals] summary')).toHaveText('Начисления · 1');await expect(personal.locator('[data-personal-payments] > summary')).toHaveText('Выплаты · 1');await expect(personal.locator('[data-personal-payments] > [data-personal-payment-group]')).toHaveCount(1);
  await role.selectOption('sheather');await expect(metric('totalAccruedKop')).toHaveText(rub(777));await expect(metric('paidKop')).toHaveText(rub(0));await expect(personal.locator('[data-personal-payments] > summary')).toHaveText('Выплаты · 0');
  await role.selectOption('master');await expect(metric('totalAccruedKop')).toHaveText(rub(666));await expect(personal.locator('[data-personal-accruals] summary')).toHaveText('Начисления · 1');
  await personal.locator('[data-personal-refresh]').click();await expect(metric('totalRemainingKop')).toHaveText(rub(666));
  await role.selectOption('owner');await expect(personal).toHaveCount(0);
 }finally{await context.setOffline(false)}
});


test('training sheet purchase price, partial receipt and correction survive offline and reject stale edits',async({page,context})=>{
 await login(page,'admin');
 await page.evaluate(async()=>{
  const {createTrainingStockStore}=await import('./v2-stock-store.js'),{mountStockBoard}=await import('./v2-stock-ui.js');
  const db=await new Promise((ok,err)=>{const r=indexedDB.open('kd-sheet-price-'+crypto.randomUUID(),1);r.onupgradeneeded=()=>r.result.createObjectStore('meta',{keyPath:'key'});r.onsuccess=()=>ok(r.result);r.onerror=()=>err(r.error)});
  const actor={role:'owner',id:'owner-demo'},store=createTrainingStockStore(db,actor,()=>true);
  const dialog=document.createElement('dialog');document.body.append(dialog);mountStockBoard(dialog,{store,orderStore:{list:async()=>[]},actor});dialog.showModal();
 });
 const board=page.locator('[data-stock-board]'),line=board.locator('[data-sheet-training-line="training-profile"]');
 const metric=k=>line.locator('[data-sheet-training-metric="'+k+'"]');
 const rub=n=>new Intl.NumberFormat('ru-RU',{style:'currency',currency:'RUB'}).format(n);
 const saved=()=>expect(board.locator('[data-stock-status]')).toHaveText('Сохранено');
 await board.getByText('Дополнительный учебный сценарий',{exact:true}).click();
 await board.locator('[data-stock-tab="sheetTraining"]').click();
 await expect(line.locator('[data-sheet-training-status]')).toHaveText('Черновик');
 await expect(line.locator('[data-sheet-training-order]')).toHaveCount(0);
 await context.setOffline(true);try{
  await line.locator('[data-sheet-training-rate]').fill('550');await line.locator('[data-sheet-training-estimate]').click();await saved();await expect(metric('estimate')).toHaveText(rub(6600));
  await line.locator('[data-sheet-training-review]').click();await saved();await line.locator('[data-sheet-training-order]').click();await saved();await expect(metric('actual')).toHaveText('Не указано');
  let batch=line.locator('[data-sheet-training-batch]');await batch.locator('summary').first().click();await batch.locator('[data-sheet-training-price-mode]').selectOption('unit');await batch.locator('[data-sheet-training-price]').fill('580');await batch.locator('[data-sheet-training-reason]').fill('Учебный счёт');await batch.locator('[data-sheet-training-actual]').click();await saved();
  await expect(metric('actual')).toHaveText(rub(6960));await expect(metric('variance')).toHaveText(rub(360));
  await line.locator('[data-sheet-training-quantity]').fill('5');await line.locator('[data-sheet-training-receive]').click();await saved();await expect(line.locator('[data-sheet-training-status]')).toHaveText('Частично получено');await expect(metric('actual')).toHaveText(rub(6960));
  await batch.locator('summary').first().click();await batch.locator('[data-sheet-training-price]').fill('6840');await batch.locator('[data-sheet-training-reason]').fill('Учебная корректировка');await batch.locator('[data-sheet-training-actual]').click();await saved();await expect(metric('variance')).toHaveText(rub(240));
  await board.locator('[data-sheet-training-refresh]').click();await expect(metric('actual')).toHaveText(rub(6840));await batch.locator('summary').first().click();await expect(batch.getByText('История цены · 2')).toBeVisible();
  await line.locator('[data-sheet-training-revise]').click();await saved();await expect(line.locator('[data-sheet-training-status]')).toHaveText('Требует сверки');await expect(metric('actual')).toHaveText(rub(6840));await expect(line.locator('[data-sheet-training-order]')).toHaveCount(0);
 }finally{await context.setOffline(false)}
});

test('training sheet ledger isolates owners, rejects stale revisions and restores purchase snapshots',async({page})=>{
 await login(page,'admin');
 const result=await page.evaluate(async()=>{
  const {createTrainingStockStore}=await import('./v2-stock-store.js');
  const db=await new Promise((ok,err)=>{const r=indexedDB.open('kd-sheet-store-'+crypto.randomUUID(),1);r.onupgradeneeded=()=>r.result.createObjectStore('meta',{keyPath:'key'});r.onsuccess=()=>ok(r.result);r.onerror=()=>err(r.error)});
  const actor={role:'owner',id:'owner-a'},store=createTrainingStockStore(db,actor,()=>true),other=createTrainingStockStore(db,{role:'owner',id:'owner-b'},()=>true);
  let s=await store.loadSheetTraining(),denied=0;
  const event=(id,action,fields={})=>({id,lineId:'training-profile',action,configurationRevision:1,...fields});
  const save=(state,event)=>store.saveSheetTraining({instanceId:state.instanceId,expectedRevision:state.revision,event});
  const initial=s;s=await save(s,event('estimate','estimate',{unitKop:55000}));
  try{await save(initial,event('stale','review'))}catch{denied++}
  s=await save(s,event('review','review'));s=await save(s,event('batch','order',{quantity:12}));
  const concurrent=s;const writes=await Promise.allSettled([save(concurrent,event('a','actualCost',{batchId:'batch',totalKop:696000,reason:'Счёт A'})),save(concurrent,event('b','actualCost',{batchId:'batch',totalKop:696000,reason:'Счёт B'}))]);
  const restored=await createTrainingStockStore(db,actor,()=>true).loadSheetTraining(),isolated=await other.loadSheetTraining();
  try{createTrainingStockStore(db,{role:'welder',id:'w'},()=>true)}catch{denied++}
  try{await createTrainingStockStore(db,actor,()=>false).loadSheetTraining()}catch{denied++}
  return {restored,isolated,denied,fulfilled:writes.filter(x=>x.status==='fulfilled').length};
 });
 expect(result.denied).toBe(3);expect(result.fulfilled).toBe(1);expect(result.isolated.revision).toBe(0);
 expect(result.restored.rows[0]).toMatchObject({actualOrderedKop:696000,plannedOrderedKop:660000,varianceOrderedKop:36000,canPostActualCost:false});
 expect(result.restored.rows[0].batches[0].costHistory).toHaveLength(1);
});


test('linked synthetic order economics separates consumption, accruals and payments',async({page})=>{
 await login(page,'admin');
 const data=await page.evaluate(async()=>{
  const {trainingOrderEconomics}=await import('./v2-economics.js'),{trainingSheetLifecycle,appendTrainingSheetLifecycle}=await import('./v2-stock-training.js'),{TRAINING_ACTORS:a,newTrainingRoute,transitionTrainingRoute,trainingRouteAccrualSnapshots}=await import('./v2-production-training.js'),{newTrainingSettlement,mergeTrainingAccruals,postTrainingSettlementPayment}=await import('./v2-finance-training.js');
  const owner={role:'owner',id:'owner-demo'},now='2026-12-04T05:30:00.000Z',instanceId='linked-route';
  let sheets={...trainingSheetLifecycle({version:1,kind:'trainingSheetLifecycle',trainingOnly:true,canPurchase:false,revision:0,events:[]},owner),instanceId:'linked-sheets'};
  function step(id,action,fields={},configurationRevision=1){sheets={...appendTrainingSheetLifecycle(sheets,{expectedRevision:sheets.revision,event:{id,lineId:'training-profile',action,configurationRevision,...fields}},owner),instanceId:'linked-sheets'}}
  step('estimate','estimate',{unitKop:55000});step('review','review');step('batch','order',{quantity:12});step('invoice','actualCost',{batchId:'batch',totalKop:696000,reason:'Учебный счёт'});
  let route={...newTrainingRoute('filledContractor',a.owner,now),instanceId};
  let settlement=newTrainingSettlement();
  const link={trainingOnly:true,orderId:'training-economics-order',sheetLineId:'training-profile',sheetInstanceId:sheets.instanceId,routeInstanceId:instanceId,configurationRevision:1};
  const planned={revenue:5600000,costs:{materials:1860000,wages:166500,installation:88800,processing:0,overhead:100000,delivery:0,other:0},sourceRevision:'training-plan'};
  const actualInputs={revenue:5600000,otherMaterials:1230000,processing:0,overhead:100000,delivery:0,other:0};
  const use={trainingOnly:true,configurationRevision:1,batchIds:['batch'],usedQuantity:12};
  const get=(extra={})=>trainingOrderEconomics({link,sheets,route,settlement,planned,actualInputs,...extra},owner);
  const before=get();let denied=0;const reject=fn=>{try{fn()}catch{denied++}};
  reject(()=>get({sheetUse:use}));
  step('receive-part','receive',{quantity:5});reject(()=>get({sheetUse:use}));step('receive-rest','receive',{quantity:7});
  const noLabor=get({sheetUse:use});
  for(const task of route.tasks){
   const assignee=task.role==='swing'?a.master.id:a[task.role].id;
   for(const action of ['assign','start','complete','accept'])route={...transitionTrainingRoute(route,{actor:a.owner,taskId:task.id,action,expectedRevision:route.revision,now,...(action==='assign'?{assignee,dueDate:null}:{})}),instanceId};
  }
  const snapshots=trainingRouteAccrualSnapshots(route);
  const beforeArchive=get({sheetUse:use});
  settlement=mergeTrainingAccruals(settlement,snapshots,owner);
  const complete=get({sheetUse:use});
  const wage=snapshots.find(s=>s.costGroup==='wages');
  settlement=postTrainingSettlementPayment(settlement,{expectedRevision:settlement.revision,payment:{trainingOnly:true,id:'part-pay',instanceId:wage.instanceId,operationId:wage.operationId,payeeId:wage.payeeId,paidAt:now,amountKop:10000}},owner);
  const paid=get({sheetUse:use});
  step('correction','actualCost',{batchId:'batch',totalKop:684000,reason:'Учебное исправление'});
  const corrected=get({sheetUse:use});
  const missing=get({sheetUse:use,actualInputs:{...actualInputs,otherMaterials:null}});
  reject(()=>get({link:{...link,routeInstanceId:'unrelated'}}));
  reject(()=>get({sheetUse:{...use,batchIds:['unknown']}}));
  reject(()=>get({actualInputs:{...actualInputs,wages:500}}));
  reject(()=>trainingOrderEconomics({link,sheets,route,settlement,planned,actualInputs}, {role:'welder',id:'w'}));
  step('revise','revise',{},2);reject(()=>get({sheetUse:use}));
  return {before,noLabor,beforeArchive,complete,paid,corrected,missing,denied};
 });
 expect(data.denied).toBe(7);
 expect(data.before.actual.result).toBeNull();expect(data.before.knownSheetPurchaseKop).toBe(696000);expect(data.before.usedSheetCostKop).toBeNull();
 expect(data.noLabor.actual.costs.materials).toBe(1926000);expect(data.noLabor.actual.costs.wages).toBeNull();
 expect(data.beforeArchive.actual.costs.wages).toBeNull();
 expect(data.complete.actual.costs).toMatchObject({materials:1926000,wages:166500,installation:88800});
 expect(data.complete.actual.cost).toBe(2281300);expect(data.complete.actual.result).toBe(3318700);
 expect(data.paid.actual).toEqual(data.complete.actual);
 expect(data.corrected.actual.cost).toBe(2269300);expect(data.corrected.actual.result).toBe(3330700);
 expect(data.missing.actual.cost).toBeNull();expect(data.missing.actual.result).toBeNull();
 expect(data.complete.canPost).toBe(false);expect(data.complete.canAffectRealFinance).toBe(false);
});


test('owner linked economics reads existing training sources and refreshes offline without double counting',async({page,context})=>{
 await page.setViewportSize({width:320,height:740});
 await login(page,'admin');
 await expect.poll(()=>page.evaluate(()=>Boolean(navigator.serviceWorker.controller))).toBe(true);
 const dbName=await page.evaluate(async()=>{
  const {createTrainingStockStore}=await import('./v2-stock-store.js'),{createTrainingStore}=await import('./v2-production-store.js'),{createTrainingFinanceStore}=await import('./v2-finance-store.js'),{mountFinanceDeliveryBoard}=await import('./v2-finance-ui.js'),{TRAINING_ACTORS:a}=await import('./v2-production-training.js');
  const db=await new Promise((ok,err)=>{const r=indexedDB.open('kd-linked-economics-'+crypto.randomUUID(),1);r.onupgradeneeded=()=>r.result.createObjectStore('meta',{keyPath:'key'});r.onsuccess=()=>ok(r.result);r.onerror=()=>err(r.error)});
  const actor={role:'owner',id:'owner-demo'},now='2026-12-04T05:30:00.000Z',stock=createTrainingStockStore(db,actor,()=>true),production=createTrainingStore(db,actor,()=>true),finance=createTrainingFinanceStore(db,actor,()=>true);
  const {mountStockBoard}=await import('./v2-stock-ui.js');
  const orderStore={list:async()=>[]};
  let sheets=await stock.loadSheetTraining();
  async function step(id,action,fields={}){sheets=await stock.saveSheetTraining({instanceId:sheets.instanceId,expectedRevision:sheets.revision,event:{id,lineId:'training-profile',action,configurationRevision:sheets.rows[0].configurationRevision,...fields}})}
  await step('estimate','estimate',{unitKop:55000});await step('review','review');await step('batch','order',{quantity:12});await step('invoice','actualCost',{batchId:'batch',totalKop:696000,reason:'Учебный счёт'});await step('receive','receive',{quantity:12});
  let route=await production.create('filledSheathingService',now);
  const workers=[a.master,a.painter,a.sheather,a.contractor],expectedAmounts=[66600,22200,54300,88800];
  const check=(condition,message)=>{if(!condition)throw Error('Role-to-economics: '+message)};
  const advance=(task,who,action,extra={})=>production.transition({instanceId:route.instanceId,expectedRevision:route.revision,taskId:task.id,actor:who,action,now,...extra});
  // The real training actors perform work; only the owner assigns and accepts.
  for(const [index,task] of route.tasks.entries()){
   const worker=workers[index];
   route=await advance(task,a.owner,'assign',{assignee:worker.id,dueDate:null});
   route=await advance(task,worker,'start');route=await advance(task,worker,'complete');
   const pending=await production.loadPersonalSettlement(worker);
   check(pending.rows.length===0,'completion must not accrue '+worker.role);
   let forbidden=false;try{await advance(task,worker,'accept')}catch{forbidden=true}
   check(forbidden,'worker must not self-accept '+worker.role);
   route=await advance(task,a.owner,'accept');
   const own=await production.loadPersonalSettlement(worker);
   check(own.rows.length===1&&own.rows[0].instanceId===route.instanceId&&own.rows[0].amountKop===expectedAmounts[index]&&own.totalRemainingKop===expectedAmounts[index],'personal accrual '+worker.role);
   const archive=await finance.loadSettlement();
   check(archive.accruals.length===index+1&&archive.accruals.every(x=>x.instanceId===route.instanceId),'one accrual per accepted task');
   check(archive.accruals.some(x=>x.payeeId===worker.id&&x.amountKop===expectedAmounts[index]&&x.costGroup===(worker.role==='contractor'?'installation':worker.role==='sheather'?'processing':'wages')),'correct cost group '+worker.role);
   for(const future of workers.slice(index+1))check((await production.loadPersonalSettlement(future)).rows.length===0,'no foreign accrual '+future.role);
  }
  check((await production.loadPersonalSettlement(a.welder)).rows.length===0,'unassigned welder sees no accrual');
  const settled=await finance.loadSettlement(),contractorAccrual=settled.accruals.find(x=>x.payeeId===a.contractor.id);
  await finance.paySettlement({expectedRevision:settled.revision,payment:{trainingOnly:true,id:'contractor-part-pay',instanceId:contractorAccrual.instanceId,operationId:contractorAccrual.operationId,payeeId:contractorAccrual.payeeId,paidAt:now,amountKop:20000}});
  const contractor=await production.loadPersonalSettlement(a.contractor);
  check(contractor.paidKop===20000&&contractor.totalRemainingKop===68800&&contractor.rows.length===1,'contractor partial payment');
  for(const employee of workers.slice(0,3))check((await production.loadPersonalSettlement(employee)).paidKop===0,'contractor payment must not affect employee '+employee.role);
  window.trainingEconomicsTest={finance,stock,production,route,actor,db,step,now};
  const dialog=document.createElement('dialog');dialog.className='kd-v2-sales-dialog';document.body.append(dialog);mountFinanceDeliveryBoard(dialog,{store:finance,orderStore,actor,initialTab:'economics',openSheetPurchase:onClose=>{
   const purchase=document.createElement('dialog');purchase.className='kd-v2-sales-dialog';document.body.append(purchase);
   mountStockBoard(purchase,{store:stock,orderStore,actor,initialTab:'sheetTraining'});
   purchase.addEventListener('close',onClose,{once:true});purchase.showModal();
  }});dialog.showModal();
  return db.name;
 });
 const board=page.locator('[data-finance-board]'),metric=k=>board.locator('[data-linked-economics-row="'+k+'"] [data-linked-economics-period="actual"]');
 const rub=n=>new Intl.NumberFormat('ru-RU',{style:'currency',currency:'RUB'}).format(n);
 await context.setOffline(true);try{
  await expect(board).toContainText('Источники готовы');
  for(const [k,v] of Object.entries({revenue:'56000',otherMaterials:'12300',processing:'0',overhead:'1000',delivery:'0',other:'0'}))await board.locator('[data-linked-economics-input="'+k+'"]').fill(v);
  await board.locator('[data-linked-economics-use]').check();
  page.once('dialog',d=>d.accept());await board.locator('[data-linked-economics-save]').click();
  await expect(metric('cost')).toHaveText(rub(22579));await expect(metric('result')).toHaveText(rub(33421));await expect(metric('processing')).toHaveText(rub(543));await expect(board).toContainText('Подрядная зашивка');
  // Existing isolated order, same accepted contractor operation and payment.
  // Read the week offline, then return to the same linked cost projection.
  await board.locator('[data-finance-tab="settlement"]').click();
  const contractorWeek=board.locator('[data-settlement-payee="training-contractor"] [data-settlement-week="2026-11-30"]');
  await expect(contractorWeek).toHaveCount(1);
  await expect(contractorWeek.locator('summary')).toContainText(rub(688));
  await contractorWeek.locator('summary').click();
  await expect(contractorWeek).toContainText('Начислено: '+rub(888));
  await expect(contractorWeek).toContainText('выплачено: '+rub(200));
  await expect(contractorWeek.locator('[data-settlement-operation]')).toHaveCount(1);
  await board.locator('[data-finance-tab="economics"]').click();
  await expect(metric('cost')).toHaveText(rub(22579));
  await expect(metric('installation')).toHaveText(rub(888));
  const missingProcessing=await page.evaluate(async()=>{
   const t=window.trainingEconomicsTest,v=await t.finance.loadEconomics(),sheets=await t.stock.loadSheetTraining(),settlement=await t.finance.loadSettlement();
   const {trainingOrderEconomics}=await import('./v2-economics.js');
   const {processing,...actualInputs}=v.actualInputs;
   const link={trainingOnly:true,orderId:'training-economics-order',sheetLineId:'training-profile',sheetInstanceId:sheets.instanceId,routeInstanceId:t.route.instanceId,configurationRevision:sheets.rows[0].configurationRevision};
   const sheetUse={trainingOnly:true,configurationRevision:link.configurationRevision,batchIds:sheets.rows[0].batches.map(b=>b.id),usedQuantity:sheets.rows[0].spec.quantity};
   const p=trainingOrderEconomics({link,sheets,route:t.route,settlement,sheetUse,planned:v.planned,actualInputs},t.actor);
   return [p.actual.costs.processing,p.actual.cost,p.actual.result,p.knownProcessingKop];
  });
  expect(missingProcessing).toEqual([null,null,null,54300]);
  await page.evaluate(async()=>{const t=window.trainingEconomicsTest;await t.step('correction','actualCost',{batchId:'batch',totalKop:684000,reason:'Учебная корректировка'})});
  await board.locator('[data-linked-economics-refresh]').click();await expect(metric('cost')).toHaveText(rub(22459));
  const result=await page.evaluate(async()=>{
   const t=window.trainingEconomicsTest,old=await t.finance.loadEconomics(),ledger=await t.finance.loadSettlement(),a=ledger.accruals.find(x=>x.costGroup==='wages');
   await t.finance.paySettlement({expectedRevision:ledger.revision,payment:{trainingOnly:true,id:'test-pay',instanceId:a.instanceId,operationId:a.operationId,payeeId:a.payeeId,paidAt:t.now,amountKop:10000}});
   let rejected=false;try{await t.finance.saveEconomics({expected:old.versions,actualInputs:old.actualInputs,confirmUse:true})}catch{rejected=true}
   const fresh=await t.finance.loadEconomics();
   const {createTrainingFinanceStore}=await import('./v2-finance-store.js');
   let workerDenied=false;try{createTrainingFinanceStore(t.db,{id:'worker',role:'welder'},()=>true)}catch{workerDenied=true}
   await t.step('revise','revise',{configurationRevision:2});
   const other=await createTrainingFinanceStore(t.db,{id:'other-owner',role:'owner'},()=>true).loadEconomics();
   await t.production.reset(t.route.instanceId,t.route.revision,'filledSheathingService',t.now);
   return {rejected,workerDenied,cost:fresh.projection.actual.cost,other:other.status,stale:(await t.finance.loadEconomics()).status};
  });
  expect(result).toEqual({rejected:true,workerDenied:true,cost:2245900,other:'missingSources',stale:'stale'});
  await board.locator('[data-linked-economics-refresh]').click();await expect(board.locator('[data-economics-link-stale]')).toBeVisible();await expect(metric('cost')).toHaveCount(0);
  await expect(board.locator('[data-economics-previous-link]')).toHaveCount(1);
  await board.locator('[data-economics-previous-link] > summary').click();
  const snapshot=board.locator('[data-economics-snapshot]');
  await expect(snapshot).toContainText('Последнее подтверждённое сохранение');
  await expect(snapshot).toContainText(rub(22579));
  await expect(snapshot).toContainText(rub(6960));
  await expect(snapshot).not.toContainText(rub(22459));
  // Capture the complete saved monetary snapshot before relinking and reloading.
  const confirmedSnapshotText=await snapshot.textContent();
  await expect(snapshot).toContainText(rub(0));
  expect(await snapshot.evaluate(el=>el.closest('dialog').scrollWidth<=el.closest('dialog').clientWidth)).toBe(true);
  await expect(board).toContainText('Сначала сверка текущей комплектации на складе.');
  await expect(board.locator('[data-linked-economics-sheet-warning]')).toHaveCount(0);
  await board.locator('[data-linked-economics-purchase]').click();
  const stock=page.locator('[data-stock-board]'),profile=stock.locator('[data-sheet-training-line="training-profile"]');
  await profile.locator('[data-sheet-training-review]').click();
  await stock.locator('[data-stock-close]').click();
  await expect(board.locator('[data-linked-economics-relink]')).toBeVisible();
  const old=await page.evaluate(async()=>{
   const t=window.trainingEconomicsTest,v=await t.finance.loadEconomics(),ledger=await t.finance.loadSettlement(),sheets=await t.stock.loadSheetTraining();
   let denied=0;for(const input of [{action:'relink',expected:v.versions,confirmRelink:false},{action:'relink',expected:{...v.versions,routeRevision:-1},confirmRelink:true},{action:'relink',expected:v.versions,confirmRelink:true,confirmUse:true}])try{await t.finance.saveEconomics(input)}catch{denied++}
   return {denied,ledgerRevision:ledger.revision,sheetRevision:sheets.revision,previous:v.previousLink};
  });
  expect(old.previous.snapshot).toMatchObject({version:1,versions:{linkRevision:old.previous.revision,sheetRevision:5},actual:{cost:2257900,sourceRevision:'training-linked-cost-v2',costs:{processing:54300}},knownSheetPurchaseKop:696000,usedSheetCostKop:696000,knownWagesKop:88800,knownInstallationKop:88800,knownProcessingKop:54300});
  expect(Date.parse(old.previous.snapshot.savedAt)).toBeGreaterThan(0);
  expect(old.denied).toBe(3);expect(old.previous.actualInputs.revenue).toBe(5600000);expect(old.previous.sheetUse.batchIds).toEqual(['batch']);
  page.once('dialog',d=>d.dismiss());await board.locator('[data-linked-economics-relink]').click();await expect(board.locator('[data-economics-link-stale]')).toBeVisible();
  page.once('dialog',d=>d.accept());await board.locator('[data-linked-economics-relink]').click();
  await expect(board.locator('[data-economics-link-history] > summary')).toHaveText('История связей · 1');
  await expect(metric('cost')).toHaveText('Не определено');await expect(metric('result')).toHaveText('Не определено');
  await board.locator('[data-linked-economics-refresh]').click();await expect(board.locator('[data-economics-link-history] > summary')).toHaveText('История связей · 1');
  const next=await page.evaluate(async()=>{
   const t=window.trainingEconomicsTest,v=await t.finance.loadEconomics(),ledger=await t.finance.loadSettlement(),sheets=await t.stock.loadSheetTraining();
   let denied=false;try{await t.finance.saveEconomics({action:'relink',expected:v.versions,confirmRelink:true})}catch{denied=true}
   return {v,denied,ledgerRevision:ledger.revision,sheetRevision:sheets.revision};
  });
  expect(next.denied).toBe(true);expect(next.v.status).toBe('linked');expect(next.v.history).toHaveLength(1);
  expect(next.v.history[0].link).toEqual(old.previous.link);expect(next.v.history[0].actualInputs).toEqual(old.previous.actualInputs);expect(next.v.history[0].sheetUse).toEqual(old.previous.sheetUse);
  expect(next.v.history[0].link.routeInstanceId).not.toBe(next.v.source.routeInstanceId);
  expect(Object.values(next.v.actualInputs).every(x=>x===null)).toBe(true);expect(next.v.confirmedUse).toBe(false);expect(next.v.projection.usedSheetCostKop).toBeNull();expect(next.v.projection.knownWagesKop).toBe(0);
  expect(next.v.history[0].snapshot).toEqual(old.previous.snapshot);
  expect(next.ledgerRevision).toBe(old.ledgerRevision);expect(next.sheetRevision).toBe(old.sheetRevision);
  await board.getByText('Уточнить фактические данные',{exact:true}).click();
  await expect(board.locator('[data-linked-economics-sheet-warning]')).toHaveText('Получено 12 из 14 листов, не хватает 2.');
  await expect(board.locator('[data-linked-economics-use]')).toBeDisabled();
  await board.locator('[data-linked-economics-input="revenue"]').fill('56000');
  await board.locator('[data-linked-economics-purchase]').click();
  await profile.locator('[data-sheet-training-order]').click();
  await expect(stock.locator('[data-stock-status]')).toHaveText('Сохранено');
  await profile.locator('[data-sheet-training-receive]').click();
  await expect(profile.locator('[data-sheet-training-counts]')).toContainText('получено 14');
  await stock.locator('[data-stock-close]').click();
  await expect(board.locator('[data-linked-economics-sheet-warning]')).toHaveCount(0);
  await expect(board.locator('[data-linked-economics-use]')).toBeEnabled();
  await expect(board.locator('[data-linked-economics-input="revenue"]')).toHaveValue('56000');
  await board.locator('[data-linked-economics-save]').click();
  await expect(metric('cost')).toHaveText('Не определено');

  // A pre-upgrade history entry has saved inputs but no monetary snapshot.
  await page.evaluate(async()=>{
   const {db,actor}=window.trainingEconomicsTest;
   await new Promise((ok,err)=>{
    const tx=db.transaction('meta','readwrite'),meta=tx.objectStore('meta'),read=meta.get('kd-v2-training-economics:'+actor.id);
    tx.oncomplete=ok;tx.onabort=()=>err(tx.error);
    read.onsuccess=()=>{
     const row=read.result,{snapshot,...legacy}=row.value.history[0];
     if(row.value.snapshot?.actual.cost!==null){tx.abort();return}
     row.value.history.push({...legacy,revision:0});meta.put(row);
    };
   });
   db.close();
  });
  await page.reload();
  await expect(page.locator('#v2HomeScreen')).toBeVisible();
  await page.evaluate(async name=>{
   const db=await new Promise((ok,err)=>{const r=indexedDB.open(name);r.onsuccess=()=>ok(r.result);r.onerror=()=>err(r.error)});
   const {createTrainingFinanceStore}=await import('./v2-finance-store.js'),{mountFinanceDeliveryBoard}=await import('./v2-finance-ui.js'),{createTrainingStore}=await import('./v2-production-store.js'),{TRAINING_ACTORS:a}=await import('./v2-production-training.js');
   const actor={role:'owner',id:'owner-demo'},dialog=document.createElement('dialog');
   const production=createTrainingStore(db,actor,()=>true),contractor=await production.loadPersonalSettlement(a.contractor);
   if(contractor.rows.length!==1||contractor.paidKop!==20000||contractor.totalRemainingKop!==68800)throw Error('Contractor payment lost after offline reload');
   for(const [worker,amount,paid] of [[a.master,66600,10000],[a.painter,22200,0],[a.sheather,54300,0]]){
    const personal=await production.loadPersonalSettlement(worker);
    if(personal.rows.length!==1||personal.totalAccruedKop!==amount||personal.paidKop!==paid||personal.totalRemainingKop!==amount-paid)throw Error('Personal archive lost after offline reload: '+worker.role);
   }
   dialog.className='kd-v2-sales-dialog';document.body.append(dialog);mountFinanceDeliveryBoard(dialog,{store:createTrainingFinanceStore(db,actor,()=>true),orderStore:{list:async()=>[]},actor,initialTab:'economics'});dialog.showModal();
  },dbName);
  await board.locator('[data-economics-link-history] > summary').click();
  const history=board.locator('[data-economics-previous-link]');
  await expect(history).toHaveCount(2);
  for(const entry of await history.all())await entry.locator('summary').click();
  await expect(board.locator('[data-economics-snapshot-missing]')).toContainText('Исторические суммы не определены');
  // Same confirmed filledSheathingService snapshot, not the live corrected cost.
  await expect(board.locator('[data-economics-snapshot]')).toHaveCount(1);
  await expect(board.locator('[data-economics-snapshot]')).toContainText(rub(22579));
  await expect(board.locator('[data-economics-snapshot]')).not.toContainText(rub(22459));
  expect(await board.locator('[data-economics-snapshot]').textContent()).toBe(confirmedSnapshotText);
  await expect(metric('revenue')).toHaveText(rub(56000));
  await expect(metric('cost')).toHaveText('Не определено');
 }finally{await context.setOffline(false)}
});


test('owner finance overview sums known draft amounts without declaring revenue or debt',async({page})=>{
 await login(page,'admin');
 const data=await page.evaluate(async()=>{
  const {draftFinanceQueue,draftFinanceOverview}=await import('./v2-finance-training.js');
  const actor={role:'owner',id:'owner-demo'},today='2026-12-04';
  const p=(id,amountKop,dueDate)=>({id,label:id,amountKop,dueDate});
  const o=(id,plannedPayments)=>({id,configurationRevision:1,finance:{plannedPayments}});
  const orders=[o('a',[p('a1',10000,today),p('a2',20000,'2026-12-03'),p('a3',null,null)]),o('b',[p('b1',30000,'2026-12-05'),p('b2',40000,null)]),o('c',[]),o('d',[p('d1',-1,today)])];
  const q=draftFinanceQueue(orders,actor,today),overview=draftFinanceOverview(q,actor,today);
  let denied=0;for(const rows of [[q[0],q[0]],[{...q[0],debtKop:100}]])try{draftFinanceOverview(rows,actor,today)}catch{denied++}
  try{draftFinanceOverview(q,{role:'welder',id:'w'},today)}catch{denied++}
  const empty=draftFinanceOverview([],actor,today),unavailable=draftFinanceOverview(null,actor,today);
  const tampered=draftFinanceOverview([{...q[0],knownPlanSubtotalKop:1}],actor,today);
  return {overview,empty,unavailable,tampered,denied};
 });
 expect(data.overview).toMatchObject({status:'partial',orderCount:4,ordersWithoutPlan:1,ordersWithMissingAmounts:1,ordersWithMissingDates:2,ordersToReview:4,knownPlanKop:100000,knownTodayKop:10000,knownPastPlanKop:20000,knownFutureKop:30000,knownUndatedKop:40000,unknownAmountCount:1,invalidOrderCount:1,confirmedRevenueKop:null,confirmedDebtKop:null,actualCostKop:null,profitKop:null});
 expect(data.empty).toMatchObject({status:'available',orderCount:0,knownPlanKop:null,profitKop:null});
 expect(data.unavailable).toMatchObject({status:'unavailable',orderCount:null,knownPlanKop:null});
 expect(data.tampered).toMatchObject({status:'partial',knownPlanKop:null,invalidOrderCount:1});expect(data.denied).toBe(3);
});


test('finance period and payroll month separate work month from payment month',async({page})=>{
 await login(page,'admin');
 const data=await page.evaluate(async()=>{
  const {draftFinanceQueue,draftFinanceByPeriod,newTrainingSettlement,mergeTrainingAccruals,postTrainingSettlementPayment,trainingPayrollMonth}=await import('./v2-finance-training.js');
  const actor={role:'owner',id:'owner-demo'},today='2027-01-11';
  const p=(id,amountKop,dueDate)=>({id,label:id,amountKop,dueDate});
  const q=draftFinanceQueue([{id:'order',configurationRevision:1,finance:{plannedPayments:[p('dec',10000,'2026-12-31'),p('jan',20000,'2027-01-01'),p('future',30000,'2027-02-01'),p('unknown',null,'2027-01-15'),p('undated',40000,null)]}}],actor,today);
  const period=draftFinanceByPeriod(q,actor,today,{from:'2026-12-01',to:'2027-01-31'});
  let s=newTrainingSettlement();
  const a=(operationId,payeeId,costGroup,acceptedAt,amountKop)=>({trainingOnly:true,instanceId:'route',operationId,payeeId,targetId:'order',costGroup,costTarget:'product',acceptedAt,tariffRevision:'training',amountKop});
  const w=a('w','training-master','wages','2026-12-24T10:00:00.000Z',100000),j=a('j','training-master','wages','2026-12-31T20:00:00.000Z',50000),c=a('c','training-contractor','installation','2026-12-24T10:00:00.000Z',30000);
  s=mergeTrainingAccruals(s,[w,j,c],actor);
  const pay=(id,a,paidAt,amountKop)=>{s=postTrainingSettlementPayment(s,{expectedRevision:s.revision,payment:{trainingOnly:true,id,instanceId:a.instanceId,operationId:a.operationId,payeeId:a.payeeId,paidAt,amountKop}},actor)};
  pay('adv',w,'2026-12-25T10:00:00.000Z',40000);pay('final',w,'2027-01-10T10:00:00.000Z',60000);pay('contract',c,'2027-01-10T10:00:00.000Z',30000);
  return {period,dec:trainingPayrollMonth(s,actor,'2026-12',today),jan:trainingPayrollMonth(s,actor,'2027-01',today),past:trainingPayrollMonth(s,actor,'2026-12','2026-12-31'),future:trainingPayrollMonth(s,actor,'2027-02',today)};
 });
 expect(data.period).toMatchObject({knownPlanKop:30000,unknownAmountCount:1,undatedKnownKop:40000,confirmedRevenueKop:null,profitKop:null});
 expect(data.period.months.map(m=>m.month)).toEqual(['2026-12','2027-01']);
 expect(data.dec).toMatchObject({advanceDate:'2026-12-25',finalDate:'2027-01-10',knownAccruedKop:100000,paidForMonthKop:100000,cashPaidInMonthKop:40000,advancePlanKop:null,finalPlanKop:null});
 expect(data.jan).toMatchObject({knownAccruedKop:50000,paidForMonthKop:0,cashPaidInMonthKop:60000});
 expect(data.past.payees[0].remainingKop).toBe(60000);expect(data.dec.payees[0].remainingKop).toBe(0);
 expect(data.dec.payees).toHaveLength(1);expect(data.future.finalDate).toBe('2027-03-10');
});


test('owner changes plan periods and payroll month in existing finance board offline',async({page,context})=>{
 await login(page,'admin');
 await page.evaluate(async()=>{
  const {mountFinanceDeliveryBoard}=await import('./v2-finance-ui.js'),{newTrainingSettlement,mergeTrainingAccruals,postTrainingSettlementPayment}=await import('./v2-finance-training.js');
  const actor={role:'owner',id:'owner-demo'},p=(id,amountKop,dueDate)=>({id,label:id,amountKop,dueDate});
  const orders=[{id:'period-order',configurationRevision:1,finance:{plannedPayments:[p('dec',10000,'2026-12-31'),p('jan',20000,'2027-01-01'),p('undated',30000,null)]}}];
  const a={trainingOnly:true,instanceId:'route',operationId:'w',payeeId:'training-master',targetId:'order',costGroup:'wages',costTarget:'product',acceptedAt:'2026-11-20T10:00:00.000Z',tariffRevision:'training',amountKop:100000};
  let ledger=mergeTrainingAccruals(newTrainingSettlement(),[a],actor);
  ledger=postTrainingSettlementPayment(ledger,{expectedRevision:ledger.revision,payment:{trainingOnly:true,id:'advance',instanceId:a.instanceId,operationId:a.operationId,payeeId:a.payeeId,paidAt:'2026-11-25T10:00:00.000Z',amountKop:40000}},actor);
  const dialog=document.createElement('dialog');document.body.append(dialog);mountFinanceDeliveryBoard(dialog,{actor,orderStore:{list:async()=>orders},store:{load:async()=>null,loadSettlement:async()=>ledger},initialTab:'plans'});dialog.showModal();
 });
 const board=page.locator('[data-finance-board]'),period=board.locator('[data-finance-period]'),rub=n=>new Intl.NumberFormat('ru-RU',{style:'currency',currency:'RUB'}).format(n);
 await context.setOffline(true);try{
  await period.locator('[data-finance-period-mode]').selectOption('year');await period.locator('[data-finance-period-year]').fill('2027');await period.locator('[data-finance-period-apply]').click();
  await expect(period.locator('[data-finance-period-metric="known"]')).toHaveText(rub(200));await expect(period.locator('[data-finance-period-month-row="2027-01"]')).toBeVisible();
  await period.locator('[data-finance-period-mode]').selectOption('custom');await period.locator('[data-finance-period-from]').fill('2026-12-01');await period.locator('[data-finance-period-to]').fill('2027-01-31');await period.locator('[data-finance-period-apply]').click();
  await expect(period.locator('[data-finance-period-metric="known"]')).toHaveText(rub(300));await expect(period.locator('[data-finance-period-metric="undated"]')).toHaveText(rub(300));
  await board.locator('[data-finance-tab="settlement"]').click();
  const payroll=board.locator('[data-payroll-month-board]');await payroll.locator('[data-payroll-month]').fill('2026-11');await payroll.locator('[data-payroll-month-apply]').click();
  await expect(payroll.locator('[data-payroll-advance-date]')).toHaveText('Аванс: 2026-11-25');await expect(payroll.locator('[data-payroll-final-date]')).toHaveText('Окончательный расчёт: 2026-12-10');
  await expect(payroll.locator('[data-payroll-month-metric="employeeRemaining"]')).toHaveText(rub(600));
 }finally{await context.setOffline(false)}
});


test('personal payroll month exposes only own archived jobs and dates, contractor excluded',async({page,context})=>{
 await login(page,'admin');
 await page.evaluate(async()=>{
  const {createTrainingStore}=await import('./v2-production-store.js'),{createTrainingFinanceStore}=await import('./v2-finance-store.js'),{mountProductionBoard}=await import('./v2-production-ui.js'),{TRAINING_ACTORS:a}=await import('./v2-production-training.js');
  const db=await new Promise((ok,err)=>{const r=indexedDB.open('kd-personal-month-'+crypto.randomUUID(),1);r.onupgradeneeded=()=>r.result.createObjectStore('meta',{keyPath:'key'});r.onsuccess=()=>ok(r.result);r.onerror=()=>err(r.error)});
  const actor={role:'owner',id:'owner-demo'},now='2026-11-20T05:30:00.000Z',store=createTrainingStore(db,actor,()=>true),finance=createTrainingFinanceStore(db,actor,()=>true);
  let route=await store.create('filledContractor',now);
  for(const task of route.tasks){const assignee=task.role==='swing'?a.master.id:a[task.role].id;for(const action of ['assign','start','complete','accept'])route=await store.transition({instanceId:route.instanceId,expectedRevision:route.revision,taskId:task.id,actor:a.owner,action,now,...(action==='assign'?{assignee,dueDate:null}:{})})}
  const ledger=await finance.loadSettlement(),w=ledger.accruals.find(x=>x.payeeId===a.master.id);
  await finance.paySettlement({expectedRevision:ledger.revision,payment:{trainingOnly:true,id:'adv',instanceId:w.instanceId,operationId:w.operationId,payeeId:w.payeeId,paidAt:'2026-11-25T05:30:00.000Z',amountKop:10000}});
  window.personalMonthStore=store;
  const dialog=document.createElement('dialog');document.body.append(dialog);mountProductionBoard(dialog,{store,orderStore:{list:async()=>[]},actor});dialog.showModal();
 });
 const board=page.locator('[data-production-board]'),role=board.locator('[data-production-role]'),month=board.locator('[data-personal-payroll-month]'),rub=n=>new Intl.NumberFormat('ru-RU',{style:'currency',currency:'RUB'}).format(n);
 await context.setOffline(true);try{
  await role.selectOption('master');await month.locator('[data-personal-payroll-select]').fill('2026-11');await month.locator('[data-personal-payroll-apply]').click();
  await expect(month.locator('[data-personal-payroll-metric="totalAccruedKop"]')).toHaveText(rub(666));await expect(month.locator('[data-personal-payroll-metric="remainingKop"]')).toHaveText(rub(566));await expect(month.locator('[data-personal-payroll-final]')).toHaveText('Окончательный расчёт: 2026-12-10');
  await role.selectOption('painter');await expect(month.locator('[data-personal-payroll-metric="totalAccruedKop"]')).toHaveText(rub(222));
  await role.selectOption('contractor');await expect(month).toHaveCount(0);
  const r=await page.evaluate(async()=>{const {TRAINING_ACTORS:a}=await import('./v2-production-training.js');const s=window.personalMonthStore;let denied=0;for(const actor of [a.contractor,{role:'master',id:a.painter.id},a.owner])try{await s.loadPersonalPayrollMonth(actor,'2026-11','2026-12-04')}catch{denied++}const own=await s.loadPersonalPayrollMonth(a.master,'2026-11','2026-12-04');return {own,denied}});
  expect(r.denied).toBe(3);expect(r.own.rows).toHaveLength(1);expect(r.own.payees).toBeUndefined();expect(JSON.stringify(r.own)).not.toContain('painter');expect(r.own.remainingKop).toBe(56600);
 }finally{await context.setOffline(false)}
});


test('training payroll calendar keeps advance targets separate from accepted wages and payments',async({page})=>{
 await login(page,'admin');
 const data=await page.evaluate(async()=>{
  const {newTrainingPayrollPlans,changeTrainingPayrollPlan,trainingPayrollCalendar,newTrainingSettlement,mergeTrainingAccruals,postTrainingSettlementPayment}=await import('./v2-finance-training.js');
  const actor={role:'owner',id:'owner-demo'},at='2026-12-01T10:00:00.000Z',payeeId='training-master';
  let plans=newTrainingPayrollPlans(),settlement=newTrainingSettlement();
  const event=(id,month,amountKop,extra={})=>({id,month,payeeId,amountKop,reason:'Учебный план',at,...extra});
  const apply=e=>{plans=changeTrainingPayrollPlan(plans,{expectedRevision:plans.revision,event:e},actor)};
  apply(event('a','2026-12',250000));apply(event('b','2027-01',300000));
  const empty=trainingPayrollCalendar({plans,settlement,month:'2026-12',asOf:'2026-12-01'},actor);
  const a={trainingOnly:true,instanceId:'route',operationId:'w',payeeId,targetId:'order',costGroup:'wages',costTarget:'product',acceptedAt:'2026-12-20T10:00:00.000Z',tariffRevision:'training',amountKop:650000};
  settlement=mergeTrainingAccruals(settlement,[a],actor);
  settlement=postTrainingSettlementPayment(settlement,{expectedRevision:settlement.revision,payment:{trainingOnly:true,id:'paid',instanceId:a.instanceId,operationId:a.operationId,payeeId,paidAt:'2026-12-25T10:00:00.000Z',amountKop:250000}},actor);
  const jan=trainingPayrollCalendar({plans,settlement,month:'2027-01',asOf:'2027-01-01'},actor);
  let denied=0;for(const e of [event('c','2026-11',100),event('a','2026-12',100),event('d','2026-12',-1),event('e','2026-12',100,{payeeId:'training-contractor'})])try{apply(e)}catch{denied++}
  try{changeTrainingPayrollPlan(plans,{expectedRevision:0,event:event('f','2026-12',1)},actor)}catch{denied++}
  apply(event('clear','2027-01',null,{at:'2027-01-02T10:00:00.000Z'}));
  const historical=trainingPayrollCalendar({plans,settlement,month:'2027-01',asOf:'2027-01-01'},actor);
  const cleared=trainingPayrollCalendar({plans,settlement,month:'2027-01',asOf:'2027-01-02'},actor);
  return {empty,jan,denied,historical,cleared,settlementRevision:settlement.revision,planRevision:plans.revision};
 });
 expect(data.empty.entries[1]).toMatchObject({kind:'advance',dueDate:'2026-12-25',knownAdvanceTargetKop:250000,knownRemainingAcceptedKop:null,approvedDueKop:null});
 expect(data.jan.entries[0]).toMatchObject({kind:'final',workMonth:'2026-12',dueDate:'2027-01-10',knownRemainingAcceptedKop:400000,approvedDueKop:null});
 expect(data.jan.entries[1]).toMatchObject({kind:'advance',workMonth:'2027-01',dueDate:'2027-01-25',knownAdvanceTargetKop:300000});
 expect(data.historical.entries[1].knownAdvanceTargetKop).toBe(300000);expect(data.cleared.entries[1].knownAdvanceTargetKop).toBeNull();
 expect(data.denied).toBe(5);expect(data.settlementRevision).toBe(2);expect(data.planRevision).toBe(3);
});


test('owner payroll calendar saves editable individual advance targets offline without posting wages',async({page,context})=>{
 await login(page,'admin');
 const date=await page.evaluate(async()=>{
  const {createTrainingFinanceStore}=await import('./v2-finance-store.js'),{mountFinanceDeliveryBoard}=await import('./v2-finance-ui.js'),{financeBusinessDate}=await import('./v2-business-date.js');
  const db=await new Promise((ok,err)=>{const r=indexedDB.open('kd-advance-plan-'+crypto.randomUUID(),1);r.onupgradeneeded=()=>r.result.createObjectStore('meta',{keyPath:'key'});r.onsuccess=()=>ok(r.result);r.onerror=()=>err(r.error)});
  const actor={role:'owner',id:'owner-demo'},store=createTrainingFinanceStore(db,actor,()=>true),day=financeBusinessDate(new Date().toISOString()),month=day.slice(0,7),[y,m]=month.split('-').map(Number),next=m===12?String(y+1)+'-01':String(y)+'-'+String(m+1).padStart(2,'0');
  window.payrollCalendarTest={store,db,actor,day,next};
  const dialog=document.createElement('dialog');document.body.append(dialog);mountFinanceDeliveryBoard(dialog,{store,orderStore:{list:async()=>[]},actor,initialTab:'payroll'});dialog.showModal();
  return {day,next};
 });
 const board=page.locator('[data-finance-board]'),form=board.locator('[data-payroll-advance-form]'),advance=board.locator('[data-payroll-calendar-entry="advance"]'),rub=n=>new Intl.NumberFormat('ru-RU',{style:'currency',currency:'RUB'}).format(n);
 await context.setOffline(true);try{
  await board.locator('[data-payroll-calendar-month]').fill(date.next);await board.locator('[data-payroll-calendar-apply]').click();
  await expect(advance).toContainText(date.next+'-25');
  await form.locator('[data-payroll-advance-payee]').selectOption('training-master');await form.locator('[data-payroll-advance-amount]').fill('2500');await form.locator('[data-payroll-advance-reason]').fill('Учебный план');await form.locator('[data-payroll-advance-save]').click();
  await expect(advance.locator('[data-payroll-calendar-metric="advance"]')).toHaveText(rub(2500));
  await form.locator('[data-payroll-advance-payee]').selectOption('training-painter');await form.locator('[data-payroll-advance-amount]').fill('1500');await form.locator('[data-payroll-advance-reason]').fill('Второй сотрудник');await form.locator('[data-payroll-advance-save]').click();
  await expect(advance.locator('[data-payroll-calendar-metric="advance"]')).toHaveText(rub(4000));
  await board.locator('[data-payroll-calendar-refresh]').click();await expect(advance.locator('[data-payroll-calendar-metric="advance"]')).toHaveText(rub(4000));
  await form.locator('[data-payroll-advance-payee]').selectOption('training-painter');await form.locator('[data-payroll-advance-amount]').fill('');await form.locator('[data-payroll-advance-reason]').fill('Снять план');await form.locator('[data-payroll-advance-save]').click();
  await expect(advance.locator('[data-payroll-calendar-metric="advance"]')).toHaveText(rub(2500));
  const result=await page.evaluate(async()=>{const t=window.payrollCalendarTest,{createTrainingFinanceStore}=await import('./v2-finance-store.js');const calendar=await t.store.loadPayrollCalendar(t.next,t.day),ledger=await t.store.loadSettlement(),other=await createTrainingFinanceStore(t.db,{role:'owner',id:'other-owner'},()=>true).loadPayrollCalendar(t.next,t.day);return {revision:calendar.planRevision,ledgerRevision:ledger.revision,other:other.entries[1].knownAdvanceTargetKop,approved:calendar.entries[0].approvedDueKop}});
  expect(result).toEqual({revision:3,ledgerRevision:0,other:null,approved:null});
 }finally{await context.setOffline(false)}
});


test('payroll closing freezes accepted wage totals and flags late work instead of reapproving',async({page})=>{
 await login(page,'admin');
 const data=await page.evaluate(async()=>{
  const {newTrainingSettlement,mergeTrainingAccruals,postTrainingSettlementPayment,newTrainingPayrollClosures,closeTrainingPayrollMonth,trainingPayrollClosureStatus,newTrainingPayrollPlans,trainingPayrollCalendar}=await import('./v2-finance-training.js');
  const actor={role:'owner',id:'owner-demo'},month='2026-11',at='2026-12-01T10:00:00.000Z';
  const a=(operationId,payeeId,costGroup,amountKop)=>({trainingOnly:true,instanceId:'route',operationId,payeeId,targetId:'order',costGroup,costTarget:'product',acceptedAt:'2026-11-20T10:00:00.000Z',tariffRevision:amountKop===null?null:'training',amountKop});
  const w=a('w','training-master','wages',650000),c=a('c','training-contractor','installation',300000);
  let ledger=mergeTrainingAccruals(newTrainingSettlement(),[w,c],actor),closures=newTrainingPayrollClosures();
  const pay=(id,paidAt,amountKop)=>{ledger=postTrainingSettlementPayment(ledger,{expectedRevision:ledger.revision,payment:{trainingOnly:true,id,instanceId:w.instanceId,operationId:w.operationId,payeeId:w.payeeId,paidAt,amountKop}},actor)};
  pay('adv','2026-11-25T10:00:00.000Z',250000);
  const event={id:'close',month,at,reason:'Сверены принятые работы',confirmed:true};
  const close=(e=event,l=ledger,revision=closures.revision)=>closeTrainingPayrollMonth(closures,l,{expectedRevision:revision,expectedSettlementRevision:l.revision,event:e},actor);
  let denied=0;for(const f of [()=>close({...event,confirmed:false}),()=>close({...event,at:'2026-11-30T10:00:00.000Z'}),()=>close(event,ledger,1),()=>close(event,mergeTrainingAccruals(ledger,[a('unknown','training-painter','wages',null)],actor)),()=>closeTrainingPayrollMonth(closures,ledger,{expectedRevision:0,expectedSettlementRevision:0,event},actor)])try{f()}catch{denied++}
  closures=close();
  const initial=trainingPayrollClosureStatus(closures,ledger,month,'2026-12-01',actor);
  const before=trainingPayrollClosureStatus(closures,ledger,month,'2026-11-30',actor);
  try{close({...event,id:'again'})}catch{denied++}
  pay('final','2026-12-10T10:00:00.000Z',400000);
  const paid=trainingPayrollClosureStatus(closures,ledger,month,'2026-12-10',actor);
  const calendar=trainingPayrollCalendar({plans:newTrainingPayrollPlans(),settlement:ledger,closures,month:'2026-12',asOf:'2026-12-10'},actor);
  const late=mergeTrainingAccruals(ledger,[a('late','training-painter','wages',100000)],actor),changed=trainingPayrollClosureStatus(closures,late,month,'2026-12-10',actor);
  return {initial,before,paid,changed,calendar,denied,count:closures.months[0].accruals.length};
 });
 expect(data.initial).toMatchObject({status:'closed',approvedAccruedKop:650000,approvedRemainingKop:400000});
 expect(data.before.status).toBe('open');expect(data.paid).toMatchObject({approvedAccruedKop:650000,approvedRemainingKop:0});
 expect(data.calendar.entries[0]).toMatchObject({closureStatus:'closed',approvedDueKop:0});
 expect(data.changed).toMatchObject({status:'requiresReview',approvedRemainingKop:null});
 expect(data.denied).toBe(6);expect(data.count).toBe(1);
});


test('owner approves monthly training wages offline and worker sees own approved balance',async({page,context})=>{
 await login(page,'admin');
 await page.evaluate(async()=>{
  const {createTrainingFinanceStore}=await import('./v2-finance-store.js'),{createTrainingStore}=await import('./v2-production-store.js'),{mountFinanceDeliveryBoard}=await import('./v2-finance-ui.js'),{newTrainingSettlement,mergeTrainingAccruals,trainingSettlementStorageKey,postTrainingSettlementPayment}=await import('./v2-finance-training.js');
  const db=await new Promise((ok,err)=>{const r=indexedDB.open('kd-close-'+crypto.randomUUID(),1);r.onupgradeneeded=()=>r.result.createObjectStore('meta',{keyPath:'key'});r.onsuccess=()=>ok(r.result);r.onerror=()=>err(r.error)});
  const actor={role:'owner',id:'owner-demo'},store=createTrainingFinanceStore(db,actor,()=>true),production=createTrainingStore(db,actor,()=>true);
  const a=(operationId,payeeId,amountKop)=>({trainingOnly:true,instanceId:'route',operationId,payeeId,targetId:'order',costGroup:'wages',costTarget:'product',acceptedAt:'2026-11-20T10:00:00.000Z',tariffRevision:'training',amountKop});
  const w=a('w','training-master',650000);let ledger=mergeTrainingAccruals(newTrainingSettlement(),[w,a('p','training-painter',200000)],actor);
  ledger=postTrainingSettlementPayment(ledger,{expectedRevision:ledger.revision,payment:{trainingOnly:true,id:'adv',instanceId:w.instanceId,operationId:w.operationId,payeeId:w.payeeId,paidAt:'2026-11-25T10:00:00.000Z',amountKop:250000}},actor);
  await new Promise((ok,err)=>{const tx=db.transaction('meta','readwrite');tx.objectStore('meta').put({key:trainingSettlementStorageKey(actor.id),value:ledger});tx.oncomplete=ok;tx.onerror=err});
  window.payrollCloseTest={store,production,w,actor};
  const dialog=document.createElement('dialog');document.body.append(dialog);mountFinanceDeliveryBoard(dialog,{store,orderStore:{list:async()=>[]},actor,initialTab:'payroll'});dialog.showModal();
 });
 const board=page.locator('[data-finance-board]'),final=board.locator('[data-payroll-calendar-entry="final"]'),rub=n=>new Intl.NumberFormat('ru-RU',{style:'currency',currency:'RUB'}).format(n);
 await context.setOffline(true);try{
  await board.locator('[data-payroll-calendar-month]').fill('2026-12');await board.locator('[data-payroll-calendar-apply]').click();
  await expect(final.locator('[data-payroll-closure-status]')).toHaveText('Месяц не закрыт');
  await final.locator('summary').click();await final.locator('[data-payroll-close-reason]').fill('Работы сверены');await final.locator('[data-payroll-close-confirmed]').check();
  page.once('dialog',d=>d.accept());await final.locator('[data-payroll-close-submit]').click();
  await expect(final.locator('[data-payroll-closure-status]')).toHaveText('Месяц закрыт');
  await expect(final.locator('[data-payroll-calendar-metric="approved"]')).toHaveText(rub(6000));
  const result=await page.evaluate(async()=>{
   const t=window.payrollCloseTest,{financeBusinessDate}=await import('./v2-business-date.js');const at=new Date().toISOString(),day=financeBusinessDate(at),s=await t.store.loadSettlement();
   const own=await t.production.loadPersonalPayrollMonth({role:'master',id:'training-master'},'2026-11',day);
   await t.store.paySettlement({expectedRevision:s.revision,payment:{trainingOnly:true,id:'final',instanceId:t.w.instanceId,operationId:t.w.operationId,payeeId:t.w.payeeId,paidAt:at,amountKop:400000}});
   const after=await t.production.loadPersonalPayrollMonth({role:'master',id:'training-master'},'2026-11',day);
   return {own,after};
  });
  expect(result.own).toMatchObject({closureStatus:'closed',approvedAccruedKop:650000,finalPlanKop:400000});expect(result.own.rows).toHaveLength(1);
  expect(result.after).toMatchObject({approvedAccruedKop:650000,finalPlanKop:0});expect(result.after.payees).toBeUndefined();
  await board.locator('[data-payroll-calendar-refresh]').click();await expect(final.locator('[data-payroll-calendar-metric="approved"]')).toHaveText(rub(2000));
 }finally{await context.setOffline(false)}
});


test('monthly training payment allocates across own accepted jobs atomically without new accruals',async({page})=>{
 await login(page,'admin');
 const data=await page.evaluate(async()=>{
  const {newTrainingSettlement,mergeTrainingAccruals,newTrainingPayrollClosures,closeTrainingPayrollMonth,postTrainingMonthlyPayment,trainingPayrollClosureStatus}=await import('./v2-finance-training.js');
  const actor={role:'owner',id:'owner-demo'},payeeId='training-master',month='2026-11';
  const a=(operationId,payeeId,amountKop,acceptedAt,costGroup='wages')=>({trainingOnly:true,instanceId:'route',operationId,payeeId,targetId:'order',costGroup,costTarget:'product',acceptedAt,tariffRevision:amountKop===null?null:'training',amountKop});
  const first=a('first',payeeId,200000,'2026-11-10T10:00:00.000Z'),second=a('second',payeeId,450000,'2026-11-20T10:00:00.000Z');
  let ledger=mergeTrainingAccruals(newTrainingSettlement(),[second,first,a('p','training-painter',100000,'2026-11-20T10:00:00.000Z'),a('c','training-contractor',90000,'2026-11-20T10:00:00.000Z','installation')],actor),closures=newTrainingPayrollClosures();
  const e={id:'adv',month,payeeId,kind:'advance',paidAt:'2026-11-25T10:00:00.000Z',amountKop:250000};
  const post=(event=e,revision=ledger.revision)=>postTrainingMonthlyPayment(ledger,closures,{expectedRevision:revision,expectedClosureRevision:closures.revision,event},actor);
  let denied=0;for(const f of [()=>post({...e,amountKop:650001}),()=>post({...e,paidAt:'2026-11-01T10:00:00.000Z'}),()=>post({...e,payeeId:'training-contractor'}),()=>post({...e,kind:'final',paidAt:'2026-12-10T10:00:00.000Z'}),()=>post(e,0)])try{f()}catch{denied++}
  ledger=post();const advance=ledger.payments.map(p=>[p.operationId,p.amountKop]);try{post()}catch{denied++}
  closures=closeTrainingPayrollMonth(closures,ledger,{expectedRevision:0,expectedSettlementRevision:ledger.revision,event:{id:'close',month,at:'2026-12-01T10:00:00.000Z',reason:'Сверка',confirmed:true}},actor);
  ledger=post({...e,id:'balance',kind:'final',paidAt:'2026-12-10T10:00:00.000Z',amountKop:400000});
  const closed=trainingPayrollClosureStatus(closures,ledger,month,'2026-12-10',actor);
  try{post({...e,id:'over',kind:'final',paidAt:'2026-12-10T10:00:00.000Z',amountKop:1})}catch{denied++}
  return {advance,closed,denied,count:ledger.accruals.length,payments:ledger.payments.map(p=>[p.payeeId,p.operationId,p.amountKop])};
 });
 expect(data.advance).toEqual([['first',200000],['second',50000]]);
 expect(data.closed).toMatchObject({status:'closed',approvedAccruedKop:750000,approvedRemainingKop:100000});
 expect(data.closed.payees.find(p=>p.payeeId==='training-master')).toMatchObject({approvedAccruedKop:650000,approvedRemainingKop:0});
 expect(data.count).toBe(4);expect(data.denied).toBe(7);expect(data.payments).toEqual([['training-master','first',200000],['training-master','second',50000],['training-master','second',400000]]);
});


test('grouped monthly payment history shows one cash operation and only own allocations',async({page})=>{
 await login(page,'admin');
 const data=await page.evaluate(async()=>{
  const {newTrainingSettlement,mergeTrainingAccruals,postTrainingMonthlyPayment,newTrainingPayrollClosures,postTrainingSettlementPayment,trainingSettlementPayees,trainingPersonalSettlement}=await import('./v2-finance-training.js');
  const actor={role:'owner',id:'owner-demo'},payeeId='training-master',month='2026-11';
  const a=(operationId,payeeId,amountKop)=>({trainingOnly:true,instanceId:'route',operationId,payeeId,targetId:'order',costGroup:'wages',costTarget:'product',acceptedAt:'2026-11-20T10:00:00.000Z',tariffRevision:'training',amountKop});
  const first=a('first',payeeId,200000),second=a('second',payeeId,450000),painter=a('paint','training-painter',100000);
  let ledger=mergeTrainingAccruals(newTrainingSettlement(),[first,second,painter],actor);
  const paidAt='2026-11-25T10:00:00.000Z';
  ledger=postTrainingMonthlyPayment(ledger,newTrainingPayrollClosures(),{expectedRevision:ledger.revision,expectedClosureRevision:0,event:{id:'advance-1',month,payeeId,kind:'advance',paidAt,amountKop:250000}},actor);
  ledger=postTrainingSettlementPayment(ledger,{expectedRevision:ledger.revision,payment:{trainingOnly:true,id:'legacy',instanceId:painter.instanceId,operationId:painter.operationId,payeeId:painter.payeeId,paidAt,amountKop:10000}},actor);
  const owner=trainingSettlementPayees(ledger,actor),own=trainingPersonalSettlement(ledger,actor,{role:'master',id:payeeId});
  return {owner,own};
 });
 expect(data.owner.payments).toHaveLength(3);expect(data.owner.paymentHistory).toHaveLength(2);
 expect(data.owner.summary.paidKop).toBe(260000);
 expect(data.own.paymentHistory).toHaveLength(1);
 expect(data.own.paymentHistory[0]).toMatchObject({kind:'advance',month:'2026-11',amountKop:250000});
 expect(data.own.paymentHistory[0].allocations).toHaveLength(2);
 expect(data.own.paidKop).toBe(250000);expect(JSON.stringify(data.own)).not.toContain('training-painter');
});


test('advance credit preview separates cash before work from cost and never nets employees against each other',async({page})=>{
 await login(page,'admin');
 const data=await page.evaluate(async()=>{
  const {newTrainingSettlement,mergeTrainingAccruals,newTrainingPayrollClosures,newTrainingAdvanceCredits,recordTrainingAdvanceCredit,trainingAdvanceCreditOverview,postTrainingMonthlyPayment}=await import('./v2-finance-training.js');
  const actor={role:'owner',id:'owner-demo'},payeeId='training-master',month='2026-11',closed=newTrainingPayrollClosures();
  let settlement=newTrainingSettlement(),credits=newTrainingAdvanceCredits();
  const e={id:'credit',month,payeeId,paidAt:'2026-11-05T10:00:00.000Z',amountKop:250000};
  const add=(event=e,revision=credits.revision)=>recordTrainingAdvanceCredit(credits,settlement,closed,{expectedRevision:revision,expectedSettlementRevision:settlement.revision,expectedClosureRevision:0,event},actor);
  const view=(asOf)=>trainingAdvanceCreditOverview({credits,settlement,month,asOf},actor);
  credits=add();const before=view('2026-11-04'),early=view('2026-11-05');
  const a=(operationId,payeeId,amountKop,acceptedAt)=>({trainingOnly:true,instanceId:'route',operationId,payeeId,targetId:'order',costGroup:'wages',costTarget:'product',acceptedAt,tariffRevision:amountKop===null?null:'training',amountKop});
  settlement=mergeTrainingAccruals(settlement,[a('w1',payeeId,100000,'2026-11-10T10:00:00.000Z'),a('p','training-painter',200000,'2026-11-10T10:00:00.000Z')],actor);
  const partial=view('2026-11-10');
  settlement=mergeTrainingAccruals(settlement,[a('w2',payeeId,550000,'2026-11-20T10:00:00.000Z')],actor);
  const complete=view('2026-11-20');
  let denied=0;for(const f of [()=>add(),()=>add({...e,id:'neg',amountKop:-1}),()=>add({...e,id:'wrong',month:'2026-12'}),()=>add({...e,id:'contractor',payeeId:'training-contractor'}),()=>add({...e,id:'stale'},0)])try{f()}catch{denied++}
  const duplicated=postTrainingMonthlyPayment(settlement,closed,{expectedRevision:settlement.revision,expectedClosureRevision:0,event:{id:e.id,month,payeeId,kind:'advance',paidAt:'2026-11-25T10:00:00.000Z',amountKop:10000}},actor);
  try{trainingAdvanceCreditOverview({credits,settlement:duplicated,month,asOf:'2026-11-25'},actor)}catch{denied++}
  return {before,early,partial,complete,denied,ledgerPayments:settlement.payments.length};
 });
 expect(data.before.paidForMonthKop).toBe(0);
 expect(data.early).toMatchObject({knownAccruedKop:0,paidForMonthKop:250000,unappliedAdvanceKop:250000,remainingKop:0,cashPaidInMonthKop:250000});
 expect(data.partial).toMatchObject({knownAccruedKop:300000,remainingKop:200000,unappliedAdvanceKop:150000});
 expect(data.complete).toMatchObject({knownAccruedKop:850000,remainingKop:600000,unappliedAdvanceKop:0,paidForMonthKop:250000});
 expect(data.denied).toBe(6);expect(data.ledgerPayments).toBe(0);
});


test('unified payroll account rejects paying the same advance twice through either payment path',async({page})=>{
 await login(page,'admin');
 const data=await page.evaluate(async()=>{
  const {newTrainingPayrollAccount,changeTrainingPayrollAccount,trainingPayrollAccountMonth}=await import('./v2-finance-training.js');
  const actor={role:'owner',id:'owner-demo'},payeeId='training-master',month='2026-11';
  let account=newTrainingPayrollAccount();
  const apply=(action,event,revision=account.revision)=>changeTrainingPayrollAccount(account,{expectedRevision:revision,action,event},actor);
  const view=asOf=>trainingPayrollAccountMonth(account,actor,month,asOf);
  account=apply('advanceCredit',{id:'credit',month,payeeId,paidAt:'2026-11-05T10:00:00.000Z',amountKop:250000});
  const a={trainingOnly:true,instanceId:'route',operationId:'w',payeeId,targetId:'order',costGroup:'wages',costTarget:'product',acceptedAt:'2026-11-20T10:00:00.000Z',tariffRevision:'training',amountKop:650000};
  account=apply('accrue',[a]);
  const before=view('2026-11-25');
  const monthly={id:'monthly',month,payeeId,kind:'advance',paidAt:'2026-11-25T10:00:00.000Z',amountKop:400001};
  const operation={trainingOnly:true,id:'manual',instanceId:a.instanceId,operationId:a.operationId,payeeId,paidAt:monthly.paidAt,amountKop:400001};
  let denied=0;for(const f of [()=>apply('monthlyPayment',monthly),()=>apply('operationPayment',operation),()=>apply('operationPayment',{...operation,amountKop:100},0)])try{f()}catch{denied++}
  account=apply('close',{id:'close',month,at:'2026-12-01T10:00:00.000Z',reason:'Сверка',confirmed:true});
  const approved=view('2026-12-01');
  account=apply('monthlyPayment',{...monthly,id:'final',kind:'final',paidAt:'2026-12-10T10:00:00.000Z',amountKop:400000});
  const after=view('2026-12-10');
  try{apply('operationPayment',{...operation,id:'again',paidAt:'2026-12-10T10:00:00.000Z',amountKop:1})}catch{denied++}
  return {before,approved,after,denied,accruals:account.settlement.accruals.length,credits:account.credits.events.length};
 });
 expect(data.before).toMatchObject({knownAccruedKop:650000,paidForMonthKop:250000,remainingKop:400000});
 expect(data.approved).toMatchObject({closureStatus:'closed',approvedRemainingKop:400000});
 expect(data.after).toMatchObject({knownAccruedKop:650000,paidForMonthKop:650000,approvedRemainingKop:0,unappliedAdvanceKop:0});
 expect(data.denied).toBe(4);expect(data.accruals).toBe(1);expect(data.credits).toBe(1);
});


test('payroll store reads one consistent account and does not persist preview advance credit',async({page})=>{
 await login(page,'admin');
 const data=await page.evaluate(async()=>{
  const {createTrainingFinanceStore}=await import('./v2-finance-store.js');
  const {newTrainingSettlement,mergeTrainingAccruals,trainingSettlementStorageKey,newTrainingAdvanceCredits,trainingAdvanceCreditStorageKey,recordTrainingAdvanceCredit,newTrainingPayrollClosures}=await import('./v2-finance-training.js');
  const db=await new Promise((ok,err)=>{const r=indexedDB.open('kd-account-'+crypto.randomUUID(),1);r.onupgradeneeded=()=>r.result.createObjectStore('meta',{keyPath:'key'});r.onsuccess=()=>ok(r.result);r.onerror=()=>err(r.error)});
  const actor={role:'owner',id:'owner-demo'},store=createTrainingFinanceStore(db,actor,()=>true),month='2026-11',day='2026-11-25',paidAt=day+'T10:00:00.000Z',payeeId='training-master';
  const w={trainingOnly:true,instanceId:'route',operationId:'w',payeeId,targetId:'order',costGroup:'wages',costTarget:'product',acceptedAt:'2026-11-20T10:00:00.000Z',tariffRevision:'training',amountKop:650000};
  const ledger=mergeTrainingAccruals(newTrainingSettlement(),[w],actor);
  const put=async(key,value)=>new Promise((ok,err)=>{const tx=db.transaction('meta','readwrite');tx.objectStore('meta').put({key,value});tx.oncomplete=ok;tx.onerror=err});
  await put(trainingSettlementStorageKey(actor.id),ledger);
  const before=await store.loadPayrollAccount(month,day),e={id:'credit',month,payeeId,paidAt,amountKop:250000};
  const preview=await store.previewPayrollCredit(month,day,{expectedRevision:before.revision,event:e});
  const after=await store.loadPayrollAccount(month,day);
  const manual={expectedRevision:ledger.revision,payment:{trainingOnly:true,id:'manual',instanceId:w.instanceId,operationId:w.operationId,payeeId,paidAt,amountKop:100000}};
  await store.paySettlement(manual);
  const paid=await store.loadPayrollAccount(month,day),current=await store.loadSettlement();
  let denied=0;try{await store.previewPayrollCredit(month,day,{expectedRevision:before.revision,event:e})}catch{denied++}
  const credits=recordTrainingAdvanceCredit(newTrainingAdvanceCredits(),current,newTrainingPayrollClosures(),{expectedRevision:0,expectedSettlementRevision:current.revision,expectedClosureRevision:0,event:e},actor);
  await put(trainingAdvanceCreditStorageKey(actor.id),credits);
  const loaded=await store.loadPayrollAccount(month,day);
  try{await store.paySettlement({...manual,expectedRevision:current.revision,payment:{...manual.payment,id:'again'}})}catch{denied++}
  const calendar=await store.loadPayrollCalendar(month,day);
  return {before,preview,after,paid,loaded,denied,calendar,unchanged:(await store.loadSettlement()).revision===current.revision};
 });
 expect(data.before.remainingKop).toBe(650000);expect(data.preview).toMatchObject({previewOnly:true,remainingKop:400000,paidForMonthKop:250000});
 expect(data.after).toMatchObject({previewOnly:false,remainingKop:650000,paidForMonthKop:0});
 expect(data.paid.remainingKop).toBe(550000);expect(data.loaded.remainingKop).toBe(300000);
 expect(data.denied).toBe(2);expect(data.unchanged).toBe(true);
 expect(data.calendar.entries[1].payees[0].remainingAcceptedKop).toBe(300000);
});


test('account projections reconcile credits across owner calendar and personal history without changing costs',async({page})=>{
 await login(page,'admin');
 const data=await page.evaluate(async()=>{
  const {newTrainingPayrollAccount,changeTrainingPayrollAccount,trainingPayrollAccountSettlement,trainingPayrollAccountCalendar,trainingPersonalAccountSettlement,trainingPersonalAccountMonth,newTrainingPayrollPlans}=await import('./v2-finance-training.js');
  const actor={role:'owner',id:'owner-demo'},payeeId='training-master',month='2026-11',day='2026-11-25',paidAt=day+'T10:00:00.000Z',plans=newTrainingPayrollPlans();
  let account=newTrainingPayrollAccount();
  const apply=(action,event)=>{account=changeTrainingPayrollAccount(account,{expectedRevision:account.revision,action,event},actor)};
  apply('advanceCredit',{id:'credit',month,payeeId,paidAt,amountKop:250000});
  const empty=trainingPersonalAccountMonth(account,plans,actor,{role:'master',id:payeeId},month,day);
  const a=(operationId,payeeId,amountKop,acceptedAt)=>({trainingOnly:true,instanceId:'route',operationId,payeeId,targetId:'order',costGroup:'wages',costTarget:'product',acceptedAt,tariffRevision:'training',amountKop});
  apply('accrue',[a('w1',payeeId,200000,'2026-11-20T10:00:00.000Z'),a('w2',payeeId,450000,'2026-11-21T10:00:00.000Z'),a('p','training-painter',100000,'2026-11-20T10:00:00.000Z'),a('old',payeeId,50000,'2026-10-20T10:00:00.000Z')]);
  const owner=trainingPayrollAccountSettlement(account,actor),calendar=trainingPayrollAccountCalendar(account,plans,actor,month,day),own=trainingPersonalAccountSettlement(account,actor,{role:'master',id:payeeId}),personal=trainingPersonalAccountMonth(account,plans,actor,{role:'master',id:payeeId},month,day);
  return {empty,owner,calendar,own,personal,ledgerPayments:account.settlement.payments.length};
 });
 expect(data.empty).toMatchObject({totalAccruedKop:0,paidForMonthKop:250000,unappliedAdvanceKop:250000,remainingKop:0});
 expect(data.owner.summary).toMatchObject({totalAccruedKop:800000,paidKop:250000,totalRemainingKop:550000});
 expect(data.owner.paymentHistory).toHaveLength(1);
 expect(data.own).toMatchObject({totalAccruedKop:700000,paidKop:250000,totalRemainingKop:450000});
 expect(data.personal).toMatchObject({totalAccruedKop:650000,paidForMonthKop:250000,remainingKop:400000,cashPaidInMonthKop:250000});
 expect(data.personal.rows.map(r=>r.remainingKop)).toEqual([0,400000]);
 expect(data.calendar.entries[1].payees.find(p=>p.payeeId==='training-master')).toMatchObject({remainingAcceptedKop:400000,advanceCreditKop:250000});
 expect(JSON.stringify(data.own)).not.toContain('training-painter');expect(data.ledgerPayments).toBe(0);
});


test('owner records one advance before work offline and both payment paths honor the reconciled balance',async({page,context})=>{
 await login(page,'admin');
 const data=await page.evaluate(async()=>{
  const {createTrainingFinanceStore}=await import('./v2-finance-store.js'),{createTrainingStore}=await import('./v2-production-store.js');
  const {newTrainingSettlement,mergeTrainingAccruals,trainingSettlementStorageKey}=await import('./v2-finance-training.js');
  const db=await new Promise((ok,err)=>{const r=indexedDB.open('kd-credit-write-'+crypto.randomUUID(),1);r.onupgradeneeded=()=>r.result.createObjectStore('meta',{keyPath:'key'});r.onsuccess=()=>ok(r.result);r.onerror=()=>err(r.error)});
  const actor={role:'owner',id:'owner-demo'},store=createTrainingFinanceStore(db,actor,()=>true),production=createTrainingStore(db,actor,()=>true),month='2026-11',day='2026-11-05',payeeId='training-master',e={id:'credit',month,payeeId,paidAt:day+'T10:00:00.000Z',amountKop:250000};
  const initial=await store.loadPayrollCalendar(month,day);
  const input={expectedAccountRevision:initial.accountRevision,expectedPlanRevision:initial.planRevision,event:e};
  await store.recordPayrollCredit(month,day,input);
  const early=await production.loadPersonalPayrollMonth({role:'master',id:payeeId},month,day);
  let denied=0;try{await store.recordPayrollCredit(month,day,input)}catch{denied++}
  const a={trainingOnly:true,instanceId:'route',operationId:'w',payeeId,targetId:'order',costGroup:'wages',costTarget:'product',acceptedAt:'2026-11-20T10:00:00.000Z',tariffRevision:'training',amountKop:650000};
  const ledger=mergeTrainingAccruals(newTrainingSettlement(),[a],actor);
  await new Promise((ok,err)=>{const tx=db.transaction('meta','readwrite');tx.objectStore('meta').put({key:trainingSettlementStorageKey(actor.id),value:ledger});tx.oncomplete=ok;tx.onerror=err});
  const v=await store.loadPayrollCalendar(month,'2026-11-25');
  const payment={trainingOnly:true,id:'manual',instanceId:a.instanceId,operationId:a.operationId,payeeId,paidAt:'2026-11-25T10:00:00.000Z',amountKop:400001};
  try{await store.paySettlement({expectedRevision:v.settlementRevision,expectedAccountRevision:v.accountRevision,payment})}catch{denied++}
  try{await store.paySettlement({expectedRevision:v.settlementRevision,payment:{...payment,amountKop:1}})}catch{denied++}
  const dec=await store.loadPayrollCalendar('2026-12','2026-12-01');
  const closed=await store.closePayrollMonth('2026-12','2026-12-01',{expectedAccountRevision:dec.accountRevision,expectedPlanRevision:dec.planRevision,expectedRevision:dec.closureRevision,expectedSettlementRevision:dec.settlementRevision,event:{id:'close',month,at:'2026-12-01T10:00:00.000Z',reason:'Сверка',confirmed:true}});
  const final=await store.payPayrollMonth('2026-12','2026-12-10',{expectedAccountRevision:closed.accountRevision,expectedPlanRevision:closed.planRevision,expectedRevision:closed.settlementRevision,expectedClosureRevision:closed.closureRevision,event:{id:'final',month,payeeId,kind:'final',paidAt:'2026-12-10T10:00:00.000Z',amountKop:400000}});
  const own=await production.loadPersonalPayrollMonth({role:'master',id:payeeId},month,'2026-12-10'),history=await production.loadPersonalSettlement({role:'master',id:payeeId}),raw=await store.loadSettlement();
  return {early,denied,closed,final,own,history,count:raw.accruals.length,allocated:raw.payments.reduce((n,p)=>n+p.amountKop,0)};
 });
 expect(data.early).toMatchObject({totalAccruedKop:0,paidForMonthKop:250000,unappliedAdvanceKop:250000});
 expect(data.denied).toBe(3);expect(data.closed.entries[0].approvedDueKop).toBe(400000);expect(data.final.entries[0].approvedDueKop).toBe(0);
 expect(data.own).toMatchObject({totalAccruedKop:650000,paidForMonthKop:650000,remainingKop:0,finalPlanKop:0});
 expect(data.history.paymentHistory).toHaveLength(2);expect(data.history.paidKop).toBe(650000);expect(data.count).toBe(1);expect(data.allocated).toBe(400000);
});


test('period analytics separates dated cash, accepted work, paid advances and undated purchases',async({page})=>{
 await login(page,'admin');
 const data=await page.evaluate(async()=>{
  const {newTrainingFinance,changeTrainingFinance,newTrainingPayrollAccount,changeTrainingPayrollAccount,trainingFinancePeriodSources}=await import('./v2-finance-training.js');
  const actor={role:'owner',id:'owner-demo'},payeeId='training-master',month='2026-11';
  let journal=newTrainingFinance('2026-11-01T10:00:00.000Z'),account=newTrainingPayrollAccount();
  const post=event=>{journal=changeTrainingFinance(journal,{expectedRevision:journal.revision,event},actor)};
  post({id:'r',action:'receipt',amountKop:100000,at:'2026-11-20T10:00:00.000Z',occurredDate:'2026-11-20',method:'bank',installmentId:'advance'});
  post({id:'e',action:'expense',amountKop:30000,at:'2026-11-21T10:00:00.000Z',occurredDate:'2026-11-21',method:'bank',category:'materials'});
  post({id:'return',action:'expenseReturn',amountKop:10000,at:'2026-12-01T10:00:00.000Z',occurredDate:'2026-12-01',method:'bank',reference:'e',reason:'Возврат'});
  const apply=(action,event)=>{account=changeTrainingPayrollAccount(account,{expectedRevision:account.revision,action,event},actor)};
  apply('advanceCredit',{id:'credit',month,payeeId,paidAt:'2026-11-05T10:00:00.000Z',amountKop:25000});
  const a=(operationId,payeeId,costGroup,amountKop)=>({trainingOnly:true,instanceId:'route',operationId,payeeId,targetId:'order',costGroup,costTarget:'product',acceptedAt:'2026-11-20T10:00:00.000Z',tariffRevision:amountKop===null?null:'training',amountKop});
  const w=a('w',payeeId,'wages',65000);
  apply('accrue',[w,a('c','training-contractor','installation',10000),a('u','training-painter','wages',null)]);
  apply('operationPayment',{trainingOnly:true,id:'salary',instanceId:w.instanceId,operationId:w.operationId,payeeId,paidAt:'2026-12-02T10:00:00.000Z',amountKop:40000});
  const report=(from,to,asOf='2026-12-04')=>trainingFinancePeriodSources({journal,account},actor,{from,to},asOf);
  // Unknown painter amount must not prevent known master payment or be shown as zero.
  return {nov:report('2026-11-01','2026-11-30'),dec:report('2026-12-01','2026-12-31'),year:report('2026-01-01','2026-12-31'),future:report('2027-01-01','2027-12-31')};
 });
 expect(data.nov.cashJournal).toMatchObject({netReceiptsKop:100000,netExpensesKop:30000,netMaterialExpensesKop:30000,cashFlowKop:70000});
 expect(data.nov.payroll).toMatchObject({knownWagesAccruedKop:65000,wagesAccruedKop:null,wagesPaidKop:25000,installationAccruedKop:10000,unknownWages:1});
 expect(data.dec.cashJournal.netMaterialExpensesKop).toBe(-10000);expect(data.dec.payroll.wagesPaidKop).toBe(40000);
 expect(data.year.payroll.wagesPaidKop).toBe(65000);expect(data.year.months.map(m=>m.month)).toEqual(['2026-11','2026-12']);expect(data.year.profitKop).toBeNull();
 expect(data.future.cashJournal).toBeNull();expect(data.future.payroll).toBeNull();expect(data.future.actualThrough).toBeNull();
});


test('owner period report reads saved financial sources offline and separates future plans',async({page,context})=>{
 await login(page,'admin');
 await page.evaluate(async()=>{
  const {createTrainingFinanceStore}=await import('./v2-finance-store.js'),{mountFinanceDeliveryBoard}=await import('./v2-finance-ui.js'),{newTrainingSettlement,mergeTrainingAccruals,trainingSettlementStorageKey}=await import('./v2-finance-training.js');
  const db=await new Promise((ok,err)=>{const r=indexedDB.open('kd-period-ui-'+crypto.randomUUID(),1);r.onupgradeneeded=()=>r.result.createObjectStore('meta',{keyPath:'key'});r.onsuccess=()=>ok(r.result);r.onerror=()=>err(r.error)});
  const actor={role:'owner',id:'owner-demo'},store=createTrainingFinanceStore(db,actor,()=>true),now='2026-11-25T10:00:00.000Z';
  let journal=await store.create('2026-11-01T10:00:00.000Z');
  journal=await store.post({instanceId:journal.instanceId,expectedRevision:journal.revision,event:{id:'receipt',action:'receipt',amountKop:100000,at:now,occurredDate:'2026-11-25',method:'bank',installmentId:'advance'}});
  journal=await store.post({instanceId:journal.instanceId,expectedRevision:journal.revision,event:{id:'material',action:'expense',amountKop:30000,at:now,occurredDate:'2026-11-25',method:'bank',category:'materials'}});
  const v=await store.loadPayrollCalendar('2026-11','2026-11-05');
  await store.recordPayrollCredit('2026-11','2026-11-05',{expectedAccountRevision:v.accountRevision,expectedPlanRevision:v.planRevision,event:{id:'advance',month:'2026-11',payeeId:'training-master',paidAt:'2026-11-05T10:00:00.000Z',amountKop:25000}});
  const a=(operationId,payeeId,costGroup,amountKop)=>({trainingOnly:true,instanceId:'route',operationId,payeeId,targetId:'order',costGroup,costTarget:'product',acceptedAt:'2026-11-20T10:00:00.000Z',tariffRevision:'training',amountKop});
  const ledger=mergeTrainingAccruals(newTrainingSettlement(),[a('w','training-master','wages',65000),a('c','training-contractor','installation',10000)],actor);
  const event=(id,action,extra={})=>({id,lineId:'training-profile',action,configurationRevision:1,...extra});
  const events=[event('review','review'),event('batch','order',{quantity:12}),event('price','actualCost',{batchId:'batch',totalKop:696000,reason:'Счёт'})];
  await new Promise((ok,err)=>{const tx=db.transaction('meta','readwrite'),meta=tx.objectStore('meta');meta.put({key:trainingSettlementStorageKey(actor.id),value:ledger});meta.put({key:'kd-v2-training-sheet-lifecycle:'+actor.id,value:{version:1,kind:'trainingSheetLifecycle',trainingOnly:true,canPurchase:false,revision:events.length,events}});tx.oncomplete=ok;tx.onerror=err});
  const orders=[{id:'period-order',configurationRevision:1,finance:{plannedPayments:[{id:'past',label:'Ноябрь',amountKop:200000,dueDate:'2026-11-25'},{id:'future',label:'Январь',amountKop:400000,dueDate:'2027-01-15'}]}}];
  const dialog=document.createElement('dialog');document.body.append(dialog);mountFinanceDeliveryBoard(dialog,{actor,orderStore:{list:async()=>orders},store,initialTab:'plans'});dialog.showModal();
 });
 const period=page.locator('[data-finance-period]'),sources=period.locator('[data-finance-period-sources]'),metric=k=>sources.locator('[data-period-source-metric="'+k+'"]'),rub=n=>new Intl.NumberFormat('ru-RU',{style:'currency',currency:'RUB'}).format(n);
 await context.setOffline(true);try{
  await period.locator('[data-finance-period-mode]').selectOption('month');
  await period.locator('[data-finance-period-month]').fill('2026-11');await period.locator('[data-finance-period-apply]').click();
  await expect(period.locator('[data-finance-period-metric="known"]')).toHaveText(rub(2000));
  await expect(metric('receipts')).toHaveText(rub(1000));await expect(metric('materials')).toHaveText(rub(300));await expect(metric('wagesAccrued')).toHaveText(rub(650));await expect(metric('wagesPaid')).toHaveText(rub(250));await expect(metric('installationAccrued')).toHaveText(rub(100));
  await sources.getByText('Закупки листовых материалов — вне периода',{exact:true}).click();
  await expect(metric('undatedSheetCosts')).toHaveText(rub(6960));await expect(metric('profit')).toHaveText('Не определено');
  await period.locator('[data-finance-period-mode]').selectOption('year');await period.locator('[data-finance-period-year]').fill('2027');await period.locator('[data-finance-period-apply]').click();
  await expect(period.locator('[data-finance-period-metric="known"]')).toHaveText(rub(4000));await expect(sources.getByText('Будущий период: только планы, фактические данные ещё отсутствуют.')).toBeVisible();await expect(metric('receipts')).toHaveCount(0);await expect(metric('profit')).toHaveText('Не определено');
 }finally{await context.setOffline(false)}
});


test('dot F01 F02: legacy wicket explicitly leads to serial position and universal profile without hidden mode',async({page})=>{
 await login(page,'zamer');const h=page.locator('#v2HomeScreen'),f=k=>h.locator('[data-swing-field="'+k+'"]');
 await h.locator('[data-v2-action="catalog"]').click();await h.locator('[data-v2-action="frames"]').click();
 await expect(f('gapMode')).toBeVisible();await f('gapMode').selectOption('excel');
 await f('gateWidthMm').fill('3.92');await f('gateHeightMm').fill('1.93');await f('wicketWidthMm').fill('1.08');await f('wicketHeightMm').fill('1.73');await f('wicketType').selectOption('builtIn');
 await expect(h.locator('[data-swing-use-serial]')).toBeVisible();await expect(f('wicketSide')).toBeHidden();
 await h.locator('[data-swing-use-serial]').click();await expect(f('gapMode')).toHaveValue('serialConstructionV2');await expect(f('wicketSide')).toBeVisible();
 await f('wicketSide').selectOption('right');await f('wicketPositionMode').selectOption('manual');await f('wicketOffsetMm').fill('0.15');
 await expect(h.locator('[data-swing-sketch] [data-built-in-preview]')).toHaveCount(1);await expect(h.locator('[data-swing-live-leaf]')).toHaveCount(2);
 await expect(h.locator('[data-built-in-full-height]')).toBeVisible();
 await expect(f('profile')).toHaveValue('40x25x2');await expect(f('wicketHeightMm')).toHaveValue('1.73');
 await h.locator('[data-built-in-full-height]').click();
 await expect(f('profile')).toHaveValue('60x40x2');await expect(f('wicketHeightMm')).toHaveValue('1.93');await expect(f('wicketOffsetMm')).toHaveValue('0.15');await expect(f('wicketSide')).toHaveValue('right');
 await expect(h.locator('[data-built-in-full-height]')).toBeHidden();
 await h.locator('[data-swing-live-details]>summary').click();
 const dim=h.locator('[data-built-in-dimensions]');await expect(dim).toBeVisible();
 const chain=()=>dim.locator('[data-zone-segment]').evaluateAll(els=>els.map(e=>Number(e.dataset.mm)));
 expect(await chain()).toEqual([680,1080,150]);
 await expect(h.locator('[data-built-in-topology] [data-independent-middle]')).toHaveCount(3);
 await expect(dim.locator('[data-built-in-approved="door"]')).toContainText('990 × 1 830 мм');
 await expect(h.locator('[data-swing-plan]')).toContainText('990 × 1 830 мм');
 await h.locator('[data-swing-view="volume"]').click();
 await expect(h.locator('[data-built-in-volume-member="door"]').first()).toBeVisible();
 await h.locator('[data-swing-view="front"]').click();
 await f('wicketSide').selectOption('left');expect(await chain()).toEqual([150,1080,680]);
 await page.reload();await expect(h).toBeVisible({timeout:20000});
 await h.locator('[data-v2-action="catalog"]').click();await h.locator('[data-v2-action="frames"]').click();
 await expect(f('wicketSide')).toHaveValue('left');await expect(f('wicketHeightMm')).toHaveValue('1.93');
 if(!await h.locator('[data-swing-live-details]').evaluate(el=>el.open))await h.locator('[data-swing-live-details]>summary').click();
 await expect(dim.locator('[data-built-in-approved="door"]')).toBeVisible();expect(await chain()).toEqual([150,1080,680]);
 await f('wicketHeightMm').fill('1.6');await expect(h.locator('[data-built-in-topology]')).toHaveCount(0);await expect(dim).toContainText('Вертикальное положение не определено');
 await f('wicketType').selectOption('separate');await expect(f('purpose')).toBeVisible();await f('purpose').selectOption('universal');await expect(f('profile')).toHaveValue('40x20x2');await expect(f('includeReceivers')).not.toBeChecked();
});
test('dot F04: incomplete contact pair shows inline focused error and saves once when fixed',async({page})=>{
 await login(page,'admin');const h=page.locator('#v2HomeScreen');await h.locator('[data-v2-action="sales"]').click();
 const b=page.locator('[data-sales-board]'),f=k=>b.locator('[data-sales-field="'+k+'"]');await b.locator('[data-sales-new]').click();
 await f('description').fill('Учебная заявка QA');await f('nextAction').fill('Позвонить');await expect(f('nextContactDate')).toHaveAttribute('required','');
 await b.locator('[data-sales-save]').click();await expect(f('nextContactDate')).toBeFocused();await expect(b.locator('[data-sales-field-error="nextContactDate"]')).toHaveText('Укажите дату следующего контакта.');
 await f('nextContactDate').fill('2026-12-07');await expect(b.locator('[data-sales-field-error="nextContactDate"]')).toBeHidden();await b.locator('[data-sales-save]').click();await expect(b.locator('[data-sales-record]')).toHaveCount(1);
});
test('dot F05: procurement cost is a primary visible tab and labels do not touch',async({page})=>{
 await login(page,'admin');const h=page.locator('#v2HomeScreen');await h.locator('[data-v2-action="stock"]').click();const b=page.locator('[data-stock-board]'),tab=b.locator('[data-stock-tab="sheetTraining"]');
 await expect(tab).toBeVisible();await tab.click();const line=b.locator('[data-sheet-training-line="training-profile"]');await expect(line).toBeVisible();
 const metric=line.locator('.kd-product-row').first();await expect(metric).toHaveCSS('display','grid');await expect(metric).toHaveCSS('column-gap','12px');
});
test('dot F06: no WebGL shows an actionable fallback instead of scene instructions',async({page})=>{
 await page.addInitScript(()=>{const original=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(type,...args){if(String(type).toLowerCase().includes('webgl'))return null;return original.call(this,type,...args)}});
 await login(page,'zamer');await page.locator('#v2HomeScreen [data-v2-action="threeD"]').click();const root=page.locator('#kd3dRoot');await expect(root).toHaveAttribute('data-webgl-unavailable','true',{timeout:20000});await expect(root.locator('[data-tap-hint]')).toBeHidden();await expect(root.locator('[data-webgl-fallback]')).toBeVisible();await root.locator('[data-webgl-fallback]').click();await expect(root.locator('[data-parts]')).toBeVisible();await expect(root.locator('[data-error]')).toBeHidden();
});


test('dot F07: bare welding accrual reaches finance once, including recovery of current old route',async({page,context})=>{
 await login(page,'admin');
 const result=await page.evaluate(async()=>{
  const {createTrainingStore}=await import('./v2-production-store.js'),{createTrainingFinanceStore}=await import('./v2-finance-store.js'),{TRAINING_ACTORS:a,newTrainingRoute,transitionTrainingRoute}=await import('./v2-production-training.js'),{mountFinanceDeliveryBoard}=await import('./v2-finance-ui.js');
  const db=await new Promise((ok,err)=>{const r=indexedDB.open('kd-f07-'+crypto.randomUUID(),1);r.onupgradeneeded=()=>r.result.createObjectStore('meta',{keyPath:'key'});r.onsuccess=()=>ok(r.result);r.onerror=()=>err(r.error)});
  const actor={role:'owner',id:'owner-demo'},now=new Date().toISOString(),p=createTrainingStore(db,actor,()=>true),f=createTrainingFinanceStore(db,actor,()=>true);
  let route=await p.create('bare',now);
  const step=async(action,who,extra={})=>{route=await p.transition({instanceId:route.instanceId,expectedRevision:route.revision,taskId:route.tasks[0].id,actor:who,action,now,...extra})};
  await step('assign',a.owner,{assignee:a.welder.id,dueDate:null});await step('start',a.welder);await step('complete',a.welder);
  const before=await f.loadSettlement();await step('accept',a.owner);
  const first=await f.loadSettlement(),own=await p.loadPersonalSettlement(a.welder),foreign=await p.loadPersonalSettlement(a.painter);
  await p.reset(route.instanceId,route.revision,'bare',now);
  // Reproduce a still-present route accepted under the previous version, which did not archive it.
  let old=newTrainingRoute('bare',a.owner,now);
  for(const action of ['assign','start','complete','accept'])old=transitionTrainingRoute(old,{actor:a.owner,taskId:old.tasks[0].id,action,expectedRevision:old.revision,now,...(action==='assign'?{assignee:a.welder.id,dueDate:null}:{})});
  await new Promise((ok,err)=>{const tx=db.transaction('meta','readwrite');tx.oncomplete=ok;tx.onabort=()=>err(tx.error);tx.objectStore('meta').put({key:'kd-v2-training-production:'+actor.id,value:{...old,instanceId:'f07-old-route'}})});
  const recovered=await f.loadSettlement(),again=await f.loadSettlement(),other=await createTrainingFinanceStore(db,{role:'owner',id:'other-owner'},()=>true).loadSettlement();
  const dialog=document.createElement('dialog');document.body.append(dialog);mountFinanceDeliveryBoard(dialog,{store:f,orderStore:{list:async()=>[]},actor,initialTab:'settlement'});dialog.showModal();
  window.f07PersonalTest={store:p,actor};
  return {before,first,own,foreign,recovered,again,other};
 });
 expect(result.before.revision).toBe(0);
 expect(result.first.accruals).toHaveLength(1);
 expect(result.first.accruals[0]).toMatchObject({payeeId:'training-welder',amountKop:11100,costGroup:'wages',tariffRevision:'training-pay-v1'});
 expect(result.own).toMatchObject({totalAccruedKop:11100,totalRemainingKop:11100});
 expect(result.foreign.rows).toHaveLength(0);expect(result.other.revision).toBe(0);
 expect(result.recovered.accruals).toHaveLength(2);expect(result.again).toEqual(result.recovered);
 const board=page.locator('[data-finance-board]'),rub=n=>new Intl.NumberFormat('ru-RU',{style:'currency',currency:'RUB'}).format(n);
 const group=board.locator('[data-settlement-payee="training-welder"]');
 await expect(group.locator('[data-settlement-payee-metric="totalAccruedKop"]')).toContainText(rub(222));
 await expect(board.locator('[data-payroll-payee="training-welder"] [data-payroll-month-metric="employeeAccrued"]')).toHaveText(rub(222));
 await expect(board.locator('[data-settlement-related] option')).toHaveCount(2);
 await context.setOffline(true);try{
  await board.locator('[data-settlement-refresh]').click();
  await expect(board.locator('[data-settlement-related] option')).toHaveCount(2);
  await expect(group.locator('[data-settlement-payee-metric="totalAccruedKop"]')).toContainText(rub(222));
  await expect(group.locator('[data-settlement-operation] b')).toHaveText(['Изготовление','Изготовление']);
  await board.locator('[data-finance-close]').click();
  await page.evaluate(async()=>{
   const {mountProductionBoard}=await import('./v2-production-ui.js'),{store,actor}=window.f07PersonalTest;
   const dialog=document.createElement('dialog');document.body.append(dialog);mountProductionBoard(dialog,{store,orderStore:{list:async()=>[]},actor});dialog.showModal();
  });
  const production=page.locator('[data-production-board]'),role=production.locator('[data-production-role]'),personal=production.locator('[data-production-personal-settlement]');
  await role.selectOption('welder');
  await expect(personal.locator('[data-personal-metric="totalAccruedKop"]')).toHaveText(rub(222));
  await expect(production.locator('[data-production-wage-total]')).toHaveText(rub(111));
  await expect(production.locator('[data-production-wages]')).toContainText('Только текущий учебный маршрут');
  await expect(personal).not.toContainText('Старые учебные маршруты не включены');
  await personal.locator('[data-personal-accruals] > summary').click();
  await expect(personal.locator('[data-personal-accrual]')).toHaveCount(2);
  for(const row of await personal.locator('[data-personal-accrual]').all())await expect(row).toContainText('Изготовление');
  await role.selectOption('painter');await expect(personal.locator('[data-personal-metric="totalAccruedKop"]')).toHaveText(rub(0));await expect(personal.locator('[data-personal-accrual]')).toHaveCount(0);
  await role.selectOption('installer');await expect(personal).toContainText('не включаются в финансовый архив');
  await role.selectOption('owner');await expect(personal).toHaveCount(0);
 }finally{await context.setOffline(false)}
});


test('forged frame preset reuses catalogue, retains hardware and product after reload, and never gets finished gate price',async({page})=>{
 await login(page,'zamer');const home=page.locator('#v2HomeScreen');
 await home.locator('[data-v2-action="catalog"]').click();await home.locator('[data-v2-action="artFrames"]').click();
 await expect(home.locator('[data-art-article]')).toHaveCount(38);
 await expect(home.locator('[data-art-article="Арт.6"]')).not.toContainText('56 600');
 await home.locator('[data-art-article="Арт.6"]').click();
 await expect(home.locator('[data-art-fill]')).toHaveValue('open');
 await expect(home.locator('[data-art-fill] option[value="sheet"]')).toHaveCount(0);
 await expect(home.locator('[data-art-calculate]')).toBeDisabled();
 await home.locator('[data-forged-product]').selectOption('wicket');
 await expect(home.locator('[data-art-field="gateWidthMm"]')).toHaveCount(0);
 await home.locator('summary').filter({hasText:'Дополнительная комплектация'}).click();
 await home.locator('[data-forged-hardware="wicketHinges"]').selectOption('installed');
 await home.locator('[data-forged-hardware="lock"]').selectOption('loose');
 await home.locator('[data-forged-paint]').check();
 await home.locator('[data-basket-add]').click();
 await expect(home.locator('[data-basket-line]')).toContainText('Каркасы кованых ворот');
 await expect(home.locator('[data-basket-line]')).toContainText('Только калитка');
 const warning=home.locator('[data-basket-storage-status]');
 await expect(warning).toBeHidden();
 const storedBefore=await page.evaluate(()=>JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k=>k.startsWith('kd-v2-basket-recovery-v2:')))));
 expect(storedBefore.items).toHaveLength(1);
 expect(storedBefore.items[0].draft.forgedFrame).toMatchObject({product:'wicket',paint:true,hardware:{wicketHinges:'installed',lock:'loose'}});
 await page.reload();await expect(home).toBeVisible({timeout:20000});
 await home.locator('[data-v2-action="basket"]').click();
 await expect(warning).toBeHidden();
 await home.locator('[data-basket-edit]').click();
 await expect(home.locator('[data-forged-product]')).toHaveValue('wicket');
 await expect(home.locator('[data-forged-hardware="wicketHinges"]')).toHaveValue('installed');
 await expect(home.locator('[data-forged-hardware="lock"]')).toHaveValue('loose');
 await expect(home.locator('[data-forged-paint]')).toBeChecked();
 const check=await page.evaluate(async()=>{
  const {normalizeBasketDraft,recoveryDraft}=await import('./v2-basket-input.js');
  const {prepareProposal}=await import('./v2-proposal-preparation.js');
  const {requestEstimate}=await import('./v2-estimate-quote.js');
  const {artGateDimensionModel}=await import('./v2-art-dimensions.js');
  const d=normalizeBasketDraft('artGates',{article:'Арт.6',fill:'open',forgedFrame:{version:1,product:'wicket',paint:false,hardware:{lock:'loose'}}});
  const items=[{id:'forged',kind:'artGates',draft:d}];
  let calls=0;const q=await requestEstimate(items,()=>{calls++;throw Error('Legacy provider called')});
  const p=prepareProposal(items);return {calls,unavailable:q.unavailableCount,price:q.lines[0].priceRub,issue:p.canIssue,title:p.lines[0].title,details:p.lines[0].details,shape:artGateDimensionModel(d).envelopes.map(x=>x.kind),recovered:recoveryDraft('artGates',d).forgedFrame,old:normalizeBasketDraft('artGates',{article:'Арт.6'})};
 });
 expect(check.calls).toBe(0);expect(check.unavailable).toBe(1);expect(check.price).toBeNull();expect(check.issue).toBe(false);
 expect(check.title).toBe('Каркасы кованых ворот');expect(check.details).toContainEqual(['Замок','Отдельно']);expect(check.shape).toEqual(['wicket']);expect(check.recovered.hardware.lock).toBe('loose');expect(check.old).not.toHaveProperty('forgedFrame');
 // QA-AF-01: an external write (simulated second tab) must not be overwritten.
 const external=await page.evaluate(()=>{
  const key=Object.keys(localStorage).find(k=>k.startsWith('kd-v2-basket-recovery-v2:'));
  const value=JSON.parse(localStorage.getItem(key));
  value.edit=null;value.clientId='qa-external-write';
  const raw=JSON.stringify(value);localStorage.setItem(key,raw);return {key,raw};
 });
 await home.locator('[data-basket-add]').click();
 await expect(warning).toBeVisible();
 expect(await page.evaluate(key=>localStorage.getItem(key),external.key)).toBe(external.raw);
 await page.reload();await expect(home).toBeVisible({timeout:20000});
 await home.locator('[data-v2-action="basket"]').click();
 await expect(warning).toBeHidden();
 await expect(home.locator('[data-basket-line]')).toHaveCount(1);
});


test('reviewed forged sheet layout reuses preliminary procurement and rejects changed configuration',async({page})=>{
 await login(page,'admin');
 const q=await page.evaluate(async()=>{
  const {normalizeBasketDraft}=await import('./v2-basket-input.js');
  const {preliminarySheetProcurement}=await import('./v2-material-quantities.js');
  const d=normalizeBasketDraft('artGates',{article:'Арт.6',dimensions:{gateWidthMm:3350,wicketWidthMm:950},fill:'sheet',sheetSpec:{material:'profileSheet',color:'RAL 7024',thicknessMm:0.5,profile:'C-test',coating:'test'},forgedFrame:{version:1,product:'set',paint:false,hardware:{}}});
  const item={id:'reviewed',kind:'artGates',draft:d};
  const evidence={itemId:item.id,sourceDraft:d,sourceRevision:'synthetic-layout-r1',layout:[{lengthMm:1500,widthMm:1100,workingWidthMm:1050,quantity:4},{lengthMm:1400,widthMm:1100,workingWidthMm:1050,quantity:2}]};
  const before=JSON.stringify([item,evidence]);
  const result=preliminarySheetProcurement([item],[evidence]);
  const rejected=[];
  for(const changed of [{...d,article:'Арт.18'},{...d,dimensions:{...d.dimensions,gateWidthMm:3351}},{...d,sheetSpec:{...d.sheetSpec,color:'RAL 9005'}},{...d,forgedFrame:{...d.forgedFrame,paint:true}},{...d,fill:'open'}]){
   try{preliminarySheetProcurement([{...item,draft:changed}],[evidence]);rejected.push(false)}catch{rejected.push(true)}
  }
  for(const bad of [[{...evidence,itemId:'other'}],[{...evidence,sourceRevision:''}],[{...evidence,layout:[...evidence.layout,evidence.layout[0]]}],[evidence,evidence]]){
   try{preliminarySheetProcurement([item],bad);rejected.push(false)}catch{rejected.push(true)}
  }
  return {result,old:preliminarySheetProcurement([item]),rejected,unchanged:before===JSON.stringify([item,evidence])};
 });
 expect(q.result.canPurchase).toBe(false);expect(q.result.rows).toHaveLength(2);
 expect(q.result.rows.map(r=>[r.lengthMm,r.quantity,r.color,r.sourceRevision,r.canPurchase,r.needsDetails])).toEqual([[1500,4,'RAL 7024','synthetic-layout-r1',false,false],[1400,2,'RAL 7024','synthetic-layout-r1',false,false]]);
 expect(q.old.rows).toHaveLength(1);expect(q.old.rows[0].quantity).toBeNull();expect(q.old.rows[0].needsDetails).toBe(true);
 expect(q.rejected).toEqual(Array(9).fill(true));expect(q.unchanged).toBe(true);
});


test('server production adapter preserves pending work across offline reopen, idempotent retry and conflict',async({page,context})=>{
 await login(page,'admin');
 // The public preview has no API. Exercise the actual IndexedDB adapter
 // against a deterministic transport here; SQL/HTTP are tested separately.
 const result=await page.evaluate(async()=>{
  const {createProductionSyncStore}=await import('./v2-production-sync.js');
  const dbName='kd-production-sync-'+crypto.randomUUID();
  const open=()=>new Promise((resolve,reject)=>{const q=indexedDB.open(dbName,1);q.onupgradeneeded=()=>q.result.createObjectStore('meta',{keyPath:'key'});q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});
  const actor={id:'surveyor:71',role:'welder'},other={id:'surveyor:72',role:'welder'},owner={id:'admin:1',role:'owner'};
  let t=Date.parse('2026-12-05T05:30:00Z'),active=true,principal=actor,offline=false,lost=false,conflict=false,revoked=false,requests=[];
  const base={id:'task-1',orderId:'order-1',orderNumber:'SYN-001',configurationRevision:2,contractRevision:1,itemId:'item-1',operation:'fabrication',eligibleRole:'welder',title:'Synthetic frame',drawingRevision:'draw-1',revision:1,status:'assigned',active:true,dueDate:null,assigneeId:actor.id,lastReason:null,acceptedAt:null,accrual:null};
  let server=structuredClone(base),events=new Map(),posts=0;
  const fail=(status)=>{throw Object.assign(Error('Synthetic transport'),{status})};
  const request=async(path,options)=>{
   if(offline)throw Object.assign(Error('Offline'),{network:true});
   if(revoked)fail(401);
   if(path==='/me')return {user:principal};
   if(path==='/production-assignees-v2')return {assignees:[{id:actor.id,name:'Synthetic worker',role:'welder'}]};
   if(options.method==='GET')return {tasks:principal.role==='owner'||server.assigneeId===principal.id?[structuredClone(server)]:[],canReleaseProduction:false};
   const c=JSON.parse(options.body);requests.push(c.requestId);posts++;
   if(conflict)fail(409);
   if(events.has(c.requestId))return {task:structuredClone(server),appliedRevision:events.get(c.requestId),replayed:true};
   if(c.expectedRevision!==server.revision)fail(409);
   server={...server,revision:server.revision+1,status:{start:'working',complete:'completed',accept:'accepted'}[c.action]};
   if(c.action==='accept'){server.acceptedAt='2026-12-05 05:30:00.000000';server.accrual={costGroup:'wages',amountKop:null,tariffRevision:null,status:'awaitingRate'}}
   events.set(c.requestId,server.revision);
   if(lost){lost=false;throw Object.assign(Error('Response lost'),{network:true})}
   return {task:structuredClone(server),appliedRevision:server.revision,replayed:false};
  };
  let db=await open(),make=a=>createProductionSyncStore(db,a,{isActive:()=>active,request,clock:()=>t}),store=make(actor);
  const initial=await store.refresh();offline=true;
  const started=await store.enqueue('task-1','start'),completed=await store.enqueue('task-1','complete');
  let selfAccept=false;try{await store.enqueue('task-1','accept')}catch{selfAccept=true}
  db.close();db=await open();store=make(actor);
  t+=6*86400000;const reopened=await store.load();
  const isolated=await make(other).load();
  t+=2*86400000;const expired=await store.load();
  t-=3*86400000;
  db.close();db=await open();store=make(actor);
  const rolledBack=await store.load();
  let rollbackCommand=false;try{await store.enqueue('task-1','start')}catch(e){rollbackCommand=e.message==='Требуется подтверждение доступа онлайн'}
  t+=3*86400000;
  offline=false;lost=true;const partial=await store.flush();
  const final=await store.flush();const repeated=requests[0]===requests[1];
  principal=owner;const supervisor=make(owner);await supervisor.refresh();
  offline=true;const pendingAccept=await supervisor.enqueue('task-1','accept');
  db.close();db=await open();store=make(actor);const resumedSupervisor=make(owner);const ownerOffline=await resumedSupervisor.load();offline=false;
  conflict=true;const blocked=await resumedSupervisor.flush();
  const retained=await resumedSupervisor.load();
  conflict=false;await resumedSupervisor.refresh();
  await resumedSupervisor.discardConflict(blocked.conflict.requestId);
  await resumedSupervisor.enqueue('task-1','accept');
  const accepted=await resumedSupervisor.flush();
  principal=actor;const workerConfirmed=await store.refresh();revoked=true;
  let denied=false;try{await store.refresh()}catch{denied=true}
  const locked=await store.load();
  active=false;let logout=false;try{await store.load()}catch{logout=true}
  db.close();
  return {initial,started,completed,selfAccept,reopened,isolated,expired,rolledBack,rollbackCommand,partial,final,repeated,posts,eventCount:events.size,pendingAccept,ownerOffline,blocked,retained,accepted,workerConfirmed,denied,locked,logout};
 });
 expect(result.initial.tasks[0]).toMatchObject({status:'assigned',revision:1,pendingCount:0});
 expect(result.started.tasks[0]).toMatchObject({status:'assigned',localStatus:'working',revision:1,localRevision:2});
 expect(result.completed.tasks[0]).toMatchObject({status:'assigned',localStatus:'completed',accrual:null,pendingCount:2});
 expect(result.selfAccept).toBe(true);
 expect(result.reopened.pendingCount).toBe(2);expect(result.reopened.tasks[0].localStatus).toBe('completed');
 expect(result.isolated).toMatchObject({locked:true,tasks:[],pendingCount:0});
 expect(result.expired).toMatchObject({locked:true,tasks:[],pendingCount:2});
 expect(result.rolledBack).toMatchObject({locked:true,tasks:[],pendingCount:2});
 expect(result.rollbackCommand).toBe(true);
 expect(result.partial.pendingCount).toBe(2);
 expect(result.final).toMatchObject({pendingCount:0,tasks:[{status:'completed',revision:3,accrual:null}]});
 expect(result.repeated).toBe(true);
 expect(result.pendingAccept.tasks[0]).toMatchObject({status:'completed',localStatus:'accepted',accrual:null});
 expect(result.ownerOffline).toMatchObject({pendingCount:1,assignees:[{id:'surveyor:71',role:'welder'}],tasks:[{status:'completed',localStatus:'accepted',accrual:null}]});
 expect(result.final.assignees).toEqual([]);
 expect(result.blocked.conflict.status).toBe(409);expect(result.retained.pendingCount).toBe(1);
 expect(result.accepted.tasks[0]).toMatchObject({status:'accepted',revision:4,accrual:{amountKop:null,status:'awaitingRate'}});
 // The financial projections must use confirmed events, not optimistic local labels.
 for(const v of [result.pendingAccept,result.ownerOffline,result.blocked,result.retained]){
  expect(v.monthlyAccruals).toEqual([]);
  expect(v.orderAccruals).toMatchObject([{orderId:'order-1',configurationRevision:2,contractRevision:1,acceptedCount:0,unacceptedCount:1,acceptedAccruedKop:null,paidKop:null,actualCostKop:null,profitKop:null,canPostPayment:false}]);
 }
 expect(result.accepted.orderAccruals).toMatchObject([{orderId:'order-1',configurationRevision:2,contractRevision:1,acceptedCount:1,unacceptedCount:0,knownCount:0,unknownCount:1,acceptedAccruedKop:null,paidKop:null,actualCostKop:null,profitKop:null,canPostPayment:false}]);
 expect(result.accepted.monthlyAccruals).toMatchObject([{month:'2026-12',payees:[{payeeId:'surveyor:71',costGroup:'wages',acceptedCount:1,knownCount:0,unknownCount:1,totalAccruedKop:null,paidKop:null,remainingKop:null,advanceDate:'2026-12-25',finalDate:'2027-01-10',canPostPayment:false}]}]);
 expect(result.workerConfirmed.monthlyAccruals).toEqual(result.accepted.monthlyAccruals);
 expect(result.workerConfirmed).not.toHaveProperty('orderAccruals');
 expect(result.locked.monthlyAccruals).toEqual([]);
 expect(result.eventCount).toBe(3);expect(result.denied).toBe(true);expect(result.locked.tasks).toEqual([]);expect(result.logout).toBe(true);
});

test('encrypted production queue restores pending work without plaintext or silent overwrite',async({page})=>{
 await login(page,'admin');
 const result=await page.evaluate(async()=>{
  const {createProductionSyncStore,openProductionVault}=await import('./v2-production-sync.js');
  const dbName='kd-production-vault-'+crypto.randomUUID(),actor={id:'surveyor:71',role:'welder'},other={id:'surveyor:72',role:'welder'};
  const passphrase='synthetic only long passphrase',key='kd-v2-server-production:welder:surveyor:71';
  const open=()=>new Promise((resolve,reject)=>{const q=indexedDB.open(dbName,1);q.onupgradeneeded=()=>q.result.createObjectStore('meta',{keyPath:'key'});q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});
  let db=await open(),vault=await openProductionVault(db,actor,passphrase,{initialize:true});
  const read=(k=key)=>new Promise((resolve,reject)=>{const q=db.transaction('meta').objectStore('meta').get(k);q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});
  const put=record=>new Promise((resolve,reject)=>{const tx=db.transaction('meta','readwrite');tx.objectStore('meta').put(record);tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error)});
  let now=Date.parse('2026-12-05T05:30:00Z'),offline=false;
  const task={id:'task-vault',orderId:'order-1',orderNumber:'SYN-001',configurationRevision:2,contractRevision:1,itemId:'item-1',operation:'fabrication',eligibleRole:'welder',title:'Private synthetic frame',drawingRevision:'draw-1',revision:1,status:'assigned',active:true,dueDate:null,assigneeId:actor.id,lastReason:null,acceptedAt:null,accrual:null};
  const request=async path=>{
   if(offline)throw Object.assign(Error('Offline'),{network:true});
   return path==='/me'?{user:actor}:{tasks:[task],canReleaseProduction:false};
  };
  const make=(v,a=actor)=>createProductionSyncStore(db,a,{isActive:()=>true,request,clock:()=>now,vault:v});
  let store=make(vault);
  await store.refresh();offline=true;
  const started=await store.enqueue(task.id,'start');
  const first=(await read()).value;
  const plaintextAbsent=first.format===1&&!Object.hasOwn(first,'tasks')&&!Object.hasOwn(first,'pending')&&!Object.hasOwn(first,'passphrase')&&first.ciphertext instanceof Uint8Array;
  vault.close();let closed=false;try{await store.load()}catch{closed=true}
  db.close();db=await open();
  let wrong=false;try{await openProductionVault(db,actor,'wrong synthetic passphrase')}catch{wrong=true}
  let foreign=false;try{await openProductionVault(db,other,passphrase)}catch{foreign=true}
  vault=await openProductionVault(db,actor,passphrase);store=make(vault);
  let mismatch=false;try{make(vault,other)}catch{mismatch=true}
  now+=6*86400000;
  const reopened=await store.load(),beforeConcurrent=(await read()).value;
  const second=await openProductionVault(db,actor,passphrase);
  // Both writers operate against the same snapshot. Either one wins CAS,
  // or the other observes a new status and is denied. No duplicate command.
  const concurrent=await Promise.allSettled([store.enqueue(task.id,'complete'),make(second).enqueue(task.id,'complete')]);
  const afterConcurrent=await store.load();
  const stored=await read();
  const freshIv=stored.value.iv.some((b,i)=>b!==beforeConcurrent.iv[i]);
  now+=2*86400000;const expired=await store.load();
  const saved=await read(),damaged=structuredClone(saved);damaged.value.ciphertext[0]^=1;
  await put(damaged);vault.close();second.close();
  let tampered=false;try{await openProductionVault(db,actor,passphrase,{initialize:true})}catch{tampered=true}
  const notOverwritten=(await read()).value.ciphertext[0]===damaged.value.ciphertext[0];
  await put(saved);vault=await openProductionVault(db,actor,passphrase);const restored=await make(vault).load();vault.close();
  // A record copied to another employee's key must fail authenticated decryption.
  await put({...saved,key:'kd-v2-server-production:welder:surveyor:72'});
  let copied=false;try{await openProductionVault(db,other,passphrase)}catch{copied=true}
  db.close();
  return {started,plaintextAbsent,closed,wrong,foreign,mismatch,reopened,winners:concurrent.filter(x=>x.status==='fulfilled').length,afterConcurrent,freshIv,expired,tampered,notOverwritten,restored,copied};
 });
 expect(result.started.pendingCount).toBe(1);
 expect(result.plaintextAbsent&&result.closed&&result.wrong&&result.foreign&&result.mismatch).toBe(true);
 expect(result.reopened).toMatchObject({pendingCount:1,tasks:[{localStatus:'working',status:'assigned',accrual:null}]});
 expect(result.winners).toBe(1);
 expect(result.afterConcurrent).toMatchObject({pendingCount:2,tasks:[{localStatus:'completed',status:'assigned',accrual:null}]});
 expect(result.freshIv).toBe(true);
 expect(result.expired).toMatchObject({locked:true,tasks:[],pendingCount:2});
 expect(result.tampered&&result.notOverwritten&&result.copied).toBe(true);
 expect(result.restored).toMatchObject({locked:true,tasks:[],pendingCount:2});
});

test('legacy shell refuses production accounts on restore and local sign-in',async({page})=>{
 await login(page,'zamer','legacy');
 const dbName='kd-surveyor-stage1';
 await page.evaluate(async dbName=>{
  const db=await new Promise((resolve,reject)=>{const q=indexedDB.open(dbName);q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});
  await new Promise((resolve,reject)=>{
   const tx=db.transaction(['employees'],'readwrite'),store=tx.objectStore('employees'),q=store.get('emp_surveyor');
   q.onsuccess=()=>{
    const user=q.result;
    if(!user){tx.abort();return}
    store.put({...user,role:'welder'});
    for(const role of ['master','painter','sheather','contractor','unknown'])store.put({...user,id:'synthetic-'+role,login:'synthetic-'+role,role});
   };
   tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error||Error('Synthetic seed failed'));
  });
  db.close();
 },dbName);
 await page.reload();
 await expect(page.locator('#loginForm button[type="submit"]')).toBeEnabled({timeout:20000});
 await expect(page.locator('#loginView')).toBeVisible();
 await expect(page.locator('#mainView')).toBeHidden();
 for(const user of ['zamer','synthetic-master','synthetic-painter','synthetic-sheather','synthetic-contractor','synthetic-unknown']){
  await page.locator('#loginInput').fill(user);
  await page.locator('#passwordInput').fill('1234');
  await page.locator('#loginForm button[type="submit"]').click();
  await expect(page.locator('#loginError')).toHaveText('Для этой роли нужен отдельный рабочий кабинет');
  await expect(page.locator('#mainView')).toBeHidden();
 }
 await page.locator('#loginInput').fill('admin');
 await page.locator('#passwordInput').fill('1234');
 await page.locator('#loginForm button[type="submit"]').click();
 await expect(page.locator('#mainView')).toBeVisible({timeout:20000});
 await expect(page.locator('#ownerScreen')).toBeVisible();
});

test('personal production queue presents own tasks and only confirmed accruals',async({page})=>{
 await login(page,'admin');
 await page.evaluate(async()=>{
  const {mountPersonalProductionQueue}=await import('./v2-production-ui.js');
  const actor={id:'surveyor:71',role:'welder'};
  const root=document.createElement('div');root.id='personal-production-test';root.style.cssText='position:fixed;inset:0;background:white;z-index:99999;overflow:auto;color:black';document.body.append(root);
  const own={id:'task-own',assigneeId:actor.id,operation:'fabrication',eligibleRole:'welder',active:true,orderNumber:'SYN-001',title:'Свой каркас',status:'assigned',localStatus:'assigned',revision:1,localRevision:1,pendingCount:0,dueDate:null,lastReason:null,drawingRevision:'synthetic-1',accrual:null};
  const accepted={...own,id:'task-accepted',title:'Принятый каркас',status:'accepted',localStatus:'accepted',accrual:{amountKop:12300}};
  const unknown={...accepted,id:'task-unknown',title:'Без расценки',accrual:{amountKop:null}};
  let state={tasks:[own,accepted,unknown,{...own,id:'task-foreign',assigneeId:'surveyor:72',title:'ЧУЖОЕ ЗАДАНИЕ'}],pendingCount:0,locked:false,conflict:null};
  let active=true;
  const store={load:async()=>structuredClone(state),flush:async()=>structuredClone(state),enqueue:async(id,action)=>{
   if(id!==own.id||action!=='start')throw Error('Unexpected test command');
   state.tasks[0]={...own,localStatus:'working',localRevision:2,pendingCount:1};
   state.pendingCount=1;return structuredClone(state);
  }};
  const view=mountPersonalProductionQueue(root,{store,actor,isActive:()=>active,online:()=>false});
  window.__personalProductionTest={lock:()=>{state={tasks:[],locked:true,pendingCount:1,conflict:null}},logout:()=>{active=false;view.destroy()}};
 });
 const root=page.locator('#personal-production-test');
 await expect(root.getByRole('heading',{name:'Мои задания'})).toBeVisible();
 await expect(root.locator('[data-personal-task]')).toHaveCount(1);
 await expect(root).not.toContainText('ЧУЖОЕ ЗАДАНИЕ');
 await root.locator('summary').first().click();
 await expect(root.locator('[data-personal-confirmed-accrual="task-accepted"]')).toContainText('123');
 await expect(root.locator('[data-personal-confirmed-accrual="task-unknown"]')).toHaveText('Ожидает расценки');
 await root.locator('[data-personal-action="start"]').click();
 await expect(root.locator('[data-personal-task="task-own"]')).toContainText('На телефоне: В работе · не подтверждено');
 await expect(root.locator('[data-personal-confirmed-accrual]')).toHaveCount(2);
 await page.evaluate(()=>{window.__personalProductionTest.lock();window.dispatchEvent(new Event('pagehide'))});
 await expect(root.locator('[data-personal-task]')).toHaveCount(0);
 await expect(root.locator('[data-personal-confirmed-accrual]')).toHaveCount(0);
 await page.evaluate(()=>window.dispatchEvent(new Event('pageshow')));
 await expect(root).toContainText('Подтвердите личность онлайн');
 await expect(root.locator('[data-personal-task]')).toHaveCount(0);
 await expect(root.locator('[data-personal-confirmed-accrual]')).toHaveCount(0);
 await page.evaluate(()=>window.__personalProductionTest.logout());
 await expect(root.locator('[data-personal-production-queue]')).toHaveCount(0);
});

test('all personal production roles hide foreign monthly accruals and incompatible operations',async({page})=>{
 await login(page,'admin');
 const roles=[['welder','fabrication'],['master','fabrication'],['painter','painting'],['sheather','sheathing'],['contractor','installation']];
 for(const [role,operation] of roles){
  await page.evaluate(async({role,operation})=>{
   const {mountPersonalProductionQueue}=await import('./v2-production-ui.js');
   const actor={id:'surveyor:71',role},foreign='surveyor:72',costGroup=role==='contractor'?'installation':role==='sheather'?'processing':'wages';
   const root=document.createElement('main');root.id='scope-production-test';root.style.cssText='position:fixed;inset:0;background:white;z-index:99999;overflow:auto;color:black';document.body.append(root);
   const own={id:'task-own',assigneeId:actor.id,operation,eligibleRole:role,active:true,orderNumber:'SYN-002',title:'Своё задание',status:'assigned',localStatus:'assigned',revision:1,localRevision:1,pendingCount:0,dueDate:null,lastReason:null,drawingRevision:'synthetic-1',accrual:null};
   const accepted={...own,id:'task-accepted',status:'accepted',localStatus:'accepted',accrual:{amountKop:12300,costGroup}};
   const wrongOperation=operation==='painting'?'fabrication':'painting';
   const wrongRole=role==='welder'?'master':'welder';
   const group={payeeId:actor.id,costGroup,knownCount:1,knownAccruedKop:12300,unknownCount:0,advanceDate:costGroup==='wages'?'2026-12-25':null,finalDate:costGroup==='wages'?'2027-01-10':null};
   const other={...group,payeeId:foreign,knownAccruedKop:9876500},wrongCost={...group,costGroup:costGroup==='wages'?'installation':'wages',knownAccruedKop:8765400};
   const state={tasks:[own,accepted,{...own,id:'foreign-active',assigneeId:foreign,title:'ЧУЖАЯ РАБОТА'},{...accepted,id:'foreign-accepted',assigneeId:foreign,title:'ЧУЖОЕ НАЧИСЛЕНИЕ'},{...own,id:'wrong-operation',operation:wrongOperation,title:'НЕСОВМЕСТИМАЯ ОПЕРАЦИЯ'},{...own,id:'wrong-role',eligibleRole:wrongRole,title:'НЕСОВМЕСТИМАЯ РОЛЬ'}],monthlyAccruals:[{month:'2026-12',payees:[group,other,wrongCost]},{month:'2026-11',payees:[other]}],weeklyInstallationAccruals:[{weekStart:'2026-11-30',weekEnd:'2026-12-06',payees:[group,other,wrongCost]},{weekStart:'2026-11-23',weekEnd:'2026-11-29',payees:[other]}],pendingCount:0,locked:false,conflict:null};
   const store={load:async()=>structuredClone(state),flush:async()=>structuredClone(state)};
   const view=mountPersonalProductionQueue(root,{store,actor,isActive:()=>true,online:()=>false});
   window.__scopeProductionCleanup=()=>{view.destroy();root.remove()};
  },{role,operation});
  const root=page.locator('#scope-production-test');
  try{
   await expect(root.locator('[data-personal-task]'),role).toHaveCount(1);
   await expect(root.locator('[data-personal-task]')).toHaveAttribute('data-personal-task','task-own');
   await expect(root.locator('[data-personal-action="start"]')).toBeVisible();
   await root.locator('summary').first().click();
   await expect(root.locator('[data-personal-confirmed-accrual]')).toHaveCount(1);
   await expect(root.locator('[data-personal-confirmed-accrual="task-accepted"]')).toContainText('123');
   const weekly=role==='contractor';
   await expect(root.locator('[data-accrual-month]')).toHaveCount(weekly?0:1);
   await expect(root.locator('[data-accrual-week]')).toHaveCount(weekly?1:0);
   await root.locator(weekly?'[data-accrual-week="2026-11-30"]>summary':'[data-accrual-month="2026-12"]>summary').click();
   const payee=root.locator(weekly?'[data-weekly-payee]':'[data-monthly-payee]');
   await expect(payee).toHaveCount(1);
   await expect(payee).toHaveAttribute(weekly?'data-weekly-payee':'data-monthly-payee','surveyor:71');
   await expect(payee).toContainText(weekly?'Услуги монтажа:':role==='sheather'?'Подрядная зашивка:':'Зарплата:');
   if(['contractor','sheather'].includes(role)){await expect(payee).not.toContainText('Аванс:');await expect(payee).toContainText(weekly?'Расчёт раз в неделю':'Расчёт ежемесячно');}
   else await expect(payee).toContainText('Аванс: 2026-12-25');
   await expect(root).not.toContainText(/ЧУЖАЯ РАБОТА|ЧУЖОЕ НАЧИСЛЕНИЕ|НЕСОВМЕСТИМАЯ ОПЕРАЦИЯ|НЕСОВМЕСТИМАЯ РОЛЬ/);
  }finally{await page.evaluate(()=>window.__scopeProductionCleanup())}
 }
});

test('owner production queue uses exact staff qualification and confirms accrual only from server',async({page})=>{
 await login(page,'admin');
 await page.evaluate(async()=>{
  const {mountPersonalProductionQueue}=await import('./v2-production-ui.js');
  const actor={id:'admin:1',role:'owner'};
  const root=document.createElement('main');root.id='owner-production-test';root.style.cssText='position:fixed;inset:0;background:white;z-index:99999;overflow:auto;color:black';document.body.append(root);
  const base={id:'owner-wait',assigneeId:null,operation:'fabrication',eligibleRole:'master',active:true,orderNumber:'SYN-001',title:'Ферма',status:'waiting',localStatus:'waiting',revision:0,localRevision:0,pendingCount:0,dueDate:null,lastReason:null,drawingRevision:'synthetic-1',accrual:null};
  const done={...base,id:'owner-done',eligibleRole:'welder',assigneeId:'surveyor:71',title:'Каркас',status:'completed',localStatus:'completed',revision:3,localRevision:3};
  let state={tasks:[base,done],pendingCount:0,locked:false,conflict:null,assignees:[{id:'surveyor:71',name:'Сварщик учебный',role:'welder'},{id:'surveyor:72',name:'Мастер учебный',role:'master'}]},net=true,cmd=null,hold=false;
  const store={load:async()=>structuredClone(state),flush:async()=>{
   if(cmd&&!hold){const row=state.tasks.find(t=>t.id===cmd.id);row.status=row.localStatus;row.revision=row.localRevision;row.pendingCount=0;if(cmd.action==='assign'){row.assigneeId=cmd.extra.assigneeId;row.dueDate=cmd.extra.dueDate}if(cmd.action==='accept')row.accrual={amountKop:50000,costGroup:'wages'};cmd=null;state.pendingCount=0}
   return structuredClone(state);
  },enqueue:async(id,action,extra)=>{
   cmd={id,action,extra};const row=state.tasks.find(t=>t.id===id);row.localStatus=action==='assign'?'assigned':'accepted';row.localRevision++;row.pendingCount=1;state.pendingCount=1;return structuredClone(state)
  }};
  const view=mountPersonalProductionQueue(root,{store,actor,isActive:()=>true,online:()=>net});
  window.__ownerProductionTest={hold:()=>{hold=true},release:()=>{hold=false},offline:()=>{net=false;window.dispatchEvent(new Event('offline'))},online:()=>{net=true;window.dispatchEvent(new Event('online'))},destroy:()=>view.destroy()};
 });
 const root=page.locator('#owner-production-test');
 const wait=root.locator('[data-personal-task="owner-wait"]'),done=root.locator('[data-personal-task="owner-done"]');
 await expect(wait.locator('select option')).toHaveText(['Выберите сотрудника','Мастер учебный']);
 await expect(wait.locator('[data-owner-action="assign"]')).toBeDisabled();
 await wait.locator('select').selectOption('surveyor:72');
 await wait.locator('[data-owner-due]').fill('2026-12-10');
 await wait.locator('[data-owner-action="assign"]').click();
 await expect(wait).toContainText('Срок: 2026-12-10');
 await expect(wait).toContainText('Исполнитель: Мастер учебный');
 await page.evaluate(()=>window.__ownerProductionTest.offline());
 await expect(root).toContainText('Без интернета: действия сохраняются на телефоне');
 await done.locator('[data-owner-action="accept"]').click();
 await expect(done).toContainText('На телефоне: Принято · не подтверждено');
 await expect(root.locator('[data-personal-confirmed-accrual]')).toHaveCount(0);
 await page.evaluate(()=>window.__ownerProductionTest.online());
 await expect(done).toHaveCount(0);
 await expect(root.locator('[data-personal-confirmed-accrual="owner-done"]')).toContainText('500');
 await page.evaluate(()=>window.__ownerProductionTest.offline());
 await expect(root).toContainText('Без интернета: действия сохраняются на телефоне');
 await expect(wait.locator('[data-owner-action="assign"]')).toBeVisible();
 await page.evaluate(()=>window.__ownerProductionTest.destroy());
 await expect(root.locator('[data-personal-production-queue]')).toHaveCount(0);
});

test('encrypted local backup restores only to a pristine database and excludes session secrets',async({page})=>{
 await page.goto('/surveyor-app/index.html?ui=legacy');
 const result=await page.evaluate(async()=>{
  const {createLocalBackup,restoreLocalBackup}=await import('./v2-local-backup.js');
  const names=['employees','clients','surveys','meta'],dbName='kd-backup-shared-'+crypto.randomUUID();
  const open=(name,version=1)=>new Promise((resolve,reject)=>{
   const q=indexedDB.open(name,version);
   q.onupgradeneeded=()=>{for(const store of names)if(!q.result.objectStoreNames.contains(store))q.result.createObjectStore(store,{keyPath:store==='meta'?'key':'id'})};
   q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error);
  });
  const remove=name=>new Promise((resolve,reject)=>{
   const q=indexedDB.deleteDatabase(name);q.onsuccess=resolve;q.onerror=()=>reject(q.error);q.onblocked=()=>reject(Error('IndexedDB cleanup blocked'));
  });
  const put=(db,records)=>new Promise((resolve,reject)=>{
   const tx=db.transaction(names,'readwrite');
   for(const [store,rows] of Object.entries(records))for(const row of rows)tx.objectStore(store).put(row);
   tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);
  });
  const get=(db,store)=>new Promise((resolve,reject)=>{
   const q=db.transaction(store).objectStore(store).getAll();q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error);
  });
  let db=await open(dbName);
  await put(db,{
   employees:[{id:'owner-1',name:'Synthetic owner',login:'owner',role:'owner',active:true,passwordSalt:'salt-secret',passwordHash:'hash-secret'},{id:'surveyor-1',name:'Synthetic surveyor',login:'surveyor',role:'surveyor',active:true,passwordSalt:'salt-2',passwordHash:'hash-2'}],
   clients:[{id:'client-1',name:'SYNTHETIC_CLIENT_NAME',phone:'+79000000001',address:'Synthetic address'}],
   surveys:[{id:'survey-1',createdBy:'owner-1',clientId:'client-1',configuration:{ownerCosts:{private:'SYNTHETIC_PRIVATE_COST'}},optionalUndefined:undefined,syncState:'pending'}],
   meta:[{key:'serverToken',value:'SYNTHETIC_SERVER_TOKEN'},{key:'serverUser',value:{id:'owner-1',name:'Synthetic owner'}},{key:'persistentSession',value:{id:'owner-1',signedInAt:1}},{key:'serverLastSync',value:'2026-12-06 00:00:00'},{key:'nextSurveyNumber',value:42},{key:'kd-v2-order-draft:order-1',value:{id:'order-1',status:'draft',optionalUndefined:undefined,items:[{id:'item-1',widthMm:3400}]}}]
  });
  const passphrase='Synthetic backup passphrase 2026';
  const backup=await createLocalBackup(db,{id:'owner-1',role:'owner'},passphrase);
  const encrypted=!backup.includes('SYNTHETIC_CLIENT_NAME')&&!backup.includes('SYNTHETIC_SERVER_TOKEN')&&!backup.includes('SYNTHETIC_PRIVATE_COST')&&!backup.includes('hash-secret');
  db.close();await remove(dbName);
  db=await open(dbName);
  await put(db,{employees:[{id:'emp_owner',name:'Demo owner',login:'admin',role:'owner',active:true,previewOnly:true},{id:'emp_surveyor',name:'Demo surveyor',login:'zamer',role:'surveyor',active:true,previewOnly:true}],meta:[{key:'nextSurveyNumber',value:1}]});
  const counts=await restoreLocalBackup(db,backup,passphrase);
  const restored={employees:await get(db,'employees'),clients:await get(db,'clients'),surveys:await get(db,'surveys'),meta:await get(db,'meta')};
  const metaKeys=restored.meta.map(x=>x.key).sort(),restoredOwnerRequired=restored.meta.find(x=>x.key==='restoreOwnerRequired')?.value;
  const restoredOrderDraft=restored.meta.find(x=>x.key==='kd-v2-order-draft:order-1')?.value;
  db.close();await remove(dbName);
  db=await open(dbName);
  let wrong=false;try{await restoreLocalBackup(db,backup,'Wrong passphrase 2026')}catch{wrong=true}
  const wrongUnchanged=(await get(db,'clients')).length===0;db.close();await remove(dbName);
  db=await open(dbName);
  const damaged=JSON.parse(backup),raw=atob(damaged.ciphertext),bytes=Uint8Array.from(raw,x=>x.charCodeAt(0));bytes[0]^=1;damaged.ciphertext=btoa(String.fromCharCode(...bytes));
  let damagedDenied=false;try{await restoreLocalBackup(db,JSON.stringify(damaged),passphrase)}catch{damagedDenied=true}
  const damagedUnchanged=(await get(db,'clients')).length===0;db.close();await remove(dbName);
  db=await open(dbName);
  await put(db,{employees:[{id:'owner-existing',role:'owner',active:true,login:'existing'}],clients:[{id:'keep-client',name:'KEEP'}],meta:[{key:'nextSurveyNumber',value:2}]});
  let overwriteDenied=false;try{await restoreLocalBackup(db,backup,passphrase)}catch{overwriteDenied=true}
  const kept=(await get(db,'clients')).map(x=>x.id);db.close();await remove(dbName);
  const versionDb=await open(dbName,2);
  let versionDenied=false;try{await restoreLocalBackup(versionDb,backup,passphrase)}catch{versionDenied=true}
  const versionUnchanged=(await get(versionDb,'clients')).length===0;versionDb.close();await remove(dbName);
  const otherName=dbName+'-other',otherDb=await open(otherName);
  let otherDatabaseDenied=false;try{await restoreLocalBackup(otherDb,backup,passphrase)}catch{otherDatabaseDenied=true}
  const otherDatabaseUnchanged=(await get(otherDb,'clients')).length===0;otherDb.close();await remove(otherName);
  return {encrypted,counts,employees:restored.employees.map(x=>x.id).sort(),clientName:restored.clients[0]?.name,survey:restored.surveys[0],metaKeys,restoredOwnerRequired,restoredOrderDraft,serverLastSync:restored.meta.find(x=>x.key==='serverLastSync')?.value,wrong,wrongUnchanged,damagedDenied,damagedUnchanged,overwriteDenied,kept,versionDenied,versionUnchanged,otherDatabaseDenied,otherDatabaseUnchanged};
 });
 expect(result.encrypted).toBe(true);
 expect(result.counts).toEqual({employees:2,clients:1,surveys:1,meta:4});
 expect(result.employees).toEqual(['owner-1','surveyor-1']);
 expect(result.clientName).toBe('SYNTHETIC_CLIENT_NAME');
 expect(result.survey.configuration.ownerCosts.private).toBe('SYNTHETIC_PRIVATE_COST');
 expect(result.metaKeys).toEqual(['kd-v2-order-draft:order-1','nextSurveyNumber','restoreOwnerRequired','serverLastSync']);
 expect(result.restoredOwnerRequired).toBe(true);
 expect(result.restoredOrderDraft.id).toBe('order-1');
 expect(result.restoredOrderDraft.items[0].widthMm).toBe(3400);
 expect(result.restoredOrderDraft.optionalUndefined).toBeUndefined();
 expect(result.serverLastSync).toBe('2026-12-06 00:00:00');
 expect(result.wrong&&result.wrongUnchanged&&result.damagedDenied&&result.damagedUnchanged).toBe(true);
 expect(result.overwriteDenied).toBe(true);
 expect(result.kept).toEqual(['keep-client']);
 expect(result.versionDenied&&result.versionUnchanged&&result.otherDatabaseDenied&&result.otherDatabaseUnchanged).toBe(true);
});

test('owner can download encrypted backup while surveyor cannot access full export',async({page})=>{
 await login(page,'admin');
 await page.locator('#profileBtn').click();
 await expect(page.locator('#backupExportPanel')).toBeVisible();
 await expect(page.locator('#storageStatusDetail')).not.toHaveText('Проверяем состояние…');
 await page.locator('#backupExportPassphrase').fill('Long synthetic backup passphrase');
 await page.locator('#backupExportPassphraseConfirm').fill('Long synthetic backup passphrase');
 const downloadPromise=page.waitForEvent('download');
 await page.locator('#backupExportBtn').click();
 const download=await downloadPromise;
 expect(download.suggestedFilename()).toMatch(/^kd-surveyor-backup-\d{4}-\d{2}-\d{2}\.json$/);
 await page.locator('#logoutBtn').click();
 await expect(page.locator('#loginView')).toBeVisible();
 await expect(page.locator('#backupRestorePanel')).toBeVisible();
 await page.evaluate(async()=>{
  const db=await new Promise((resolve,reject)=>{const q=indexedDB.open('kd-surveyor-stage1');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});
  await new Promise((resolve,reject)=>{const tx=db.transaction('meta','readwrite');tx.objectStore('meta').put({key:'restoreOwnerRequired',value:true});tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error)});
  db.close();
 });
 await page.locator('#loginInput').fill('zamer');await page.locator('#passwordInput').fill('1234');await page.locator('#loginForm button[type="submit"]').click();
 await expect(page.locator('#loginError')).toContainText('собственника');
 await expect(page.locator('#mainView')).toBeHidden();
 await page.locator('#loginInput').fill('admin');await page.locator('#passwordInput').fill('1234');await page.locator('#loginForm button[type="submit"]').click();
 await expect(page.locator('#mainView')).toBeVisible();
 await page.locator('#profileBtn').click();
 await expect(page.locator('#backupExportPanel')).toBeVisible();
 await page.locator('#logoutBtn').click();
 await expect(page.locator('#loginView')).toBeVisible();
 // Do not reload through the helper: the shell intentionally restores a valid
 // same-tab session on navigation. Exercise a fresh login in this session.
 await page.locator('#loginInput').fill('zamer');
 await page.locator('#passwordInput').fill('1234');
 await expect(page.locator('#loginForm button[type="submit"]')).toBeEnabled();
 await page.locator('#loginForm button[type="submit"]').click();
 await expect(page.locator('#mainView')).toBeVisible();
 await page.locator('#profileBtn').click();
 await expect(page.locator('#backupExportPanel')).toBeHidden();
});


test('finished article gate coating survives draft recovery and reaches blocked work scope',async({page})=>{
 await login(page,'admin');
 const result=await page.evaluate(async()=>{
  const {mountArtGateCatalog,normalizeArtGatePaint}=await import('./v2-art-gates.js');
  const {normalizeBasketDraft,recoveryDraft}=await import('./v2-basket-input.js');
  const {readBasket,basketLine}=await import('./v2-basket.js');
  const {orderDrawingRequirements}=await import('./v2-order-draft.js');
  const root=document.createElement('div');document.body.append(root);
  let input;
  const legacy={article:'Арт.6',options:{installation:true,posts:false},fill:'sheet',sheetSpec:{material:'profileSheet',color:'шоколад'}};
  mountArtGateCatalog(root,{draft:legacy,onDraft:v=>{input=v}});
  const hardware=root.querySelector('[data-art-hardware-spec]');hardware.value='standard';hardware.dispatchEvent(new Event('change'));
  const mode=root.querySelector('[data-art-paint-mode]'),color=root.querySelector('[data-art-paint-color]');
  mode.value='lacquer';mode.dispatchEvent(new Event('change'));
  color.value='чёрный';color.dispatchEvent(new Event('input'));
  for(const [key,value] of [['profile','С10'],['thicknessMm','0,5']]){
   const field=root.querySelector('[data-sheet-spec-field="'+key+'"]');field.value=value;field.dispatchEvent(new Event('input'));
  }
  const restored=recoveryDraft('artGates',input),items=readBasket([{id:'art-pilot',kind:'artGates',draft:restored}]);
  const {preliminarySheetProcurement,finishedGateSheetCounts}=await import('./v2-material-quantities.js');
  const counts=[[1665,1665,940],[1695,1695,940],[1695,1696,940],[1190,1190,1190],[1191,1191,1191],[595,595,940],[596,595,940],[2290,2290,2290]].map(x=>finishedGateSheetCounts(...x));
  const getSheets=patch=>preliminarySheetProcurement([{id:'art-pilot',kind:'artGates',draft:{...restored,...patch}}]).rows;
  const actor={id:'a',role:'owner'},order={id:'art-pilot-order',version:1,configurationRevision:1,contractStatus:'draft',productionStatus:'blocked',canIssueContract:false,canReleaseProduction:false,source:{items}};
  const row=orderDrawingRequirements(order,actor).rows[0];
  const noPaint=normalizeBasketDraft('artGates',{...legacy,paintSpec:{mode:'none'}});
  const old=normalizeBasketDraft('artGates',legacy);
  let rejected=false;try{normalizeArtGatePaint({mode:'lacquer',color:'black',price:1})}catch{rejected=true}
  root.remove();
  return {draft:items[0].draft,row,other:getSheets({article:'Арт.18'}),custom:getSheets({dimensions:{...restored.dimensions,gateWidthMm:3500}}),customHeight:getSheets({dimensions:{...restored.dimensions,gateHeightMm:2000}}),otherHeight:getSheets({article:'Арт.18',dimensions:{...restored.dimensions,gateHeightMm:2000,wicketHeightMm:1900}}),unknownHardware:getSheets({hardwareSpec:undefined,dimensions:{...restored.dimensions,gateWidthMm:3500}}),counts,noSheet:getSheets({fill:'open'}),legacySheets:getSheets({sheetSpec:legacy.sheetSpec}),summary:basketLine('artGates',restored).summary,oldPreserved:!Object.hasOwn(old,'paintSpec')&&!Object.hasOwn(old,'hardwareSpec'),noPaint,rejected};
 });
 expect(result.draft).toMatchObject({article:'Арт.6',dimensions:{gateWidthMm:3400,gateHeightMm:1800,wicketWidthMm:1000,wicketHeightMm:1800},options:{installation:true,posts:false},hardwareSpec:'standard',paintSpec:{mode:'lacquer',color:'чёрный'},fill:'sheet',sheetSpec:{material:'profileSheet',color:'шоколад',profile:'С10',thicknessMm:0.5}});
 expect(result.row.materials.sheets).toHaveLength(1);
 expect(result.row.materials.sheets[0]).toMatchObject({lengthMm:1800,quantity:4,widthMm:1190,workingWidthMm:1100,cutLengthMm:null,profile:'С10',thicknessMm:0.5,color:'шоколад',canPurchase:false});
 expect(result.other[0]).toMatchObject({lengthMm:2100,quantity:4,cutLengthMm:null,canPurchase:false});
 expect(result.custom[0]).toMatchObject({lengthMm:1800,quantity:5,canPurchase:false});
 expect(result.customHeight.map(r=>[r.lengthMm,r.quantity])).toEqual([[2000,3],[1800,1]]);
 expect(result.otherHeight.map(r=>[r.lengthMm,r.quantity])).toEqual([[2300,3],[2200,1]]);
 expect(result.unknownHardware[0]).toMatchObject({lengthMm:null,quantity:null,canPurchase:false});
 expect(result.counts).toEqual([[3,1],[3,1],[4,1],[2,1],[3,2],[1,1],[2,1],[4,2]].map(([gate,wicket])=>({gate,wicket})));
 expect(result.legacySheets[0]).toMatchObject({lengthMm:null,quantity:null});
 expect(result.noSheet).toEqual([]);
 expect(result.row.work.operations.map(x=>x.operation)).toEqual(['fabrication','painting','sheathing','installation']);
 expect(result.row.work.operations.find(x=>x.operation==='painting')).toMatchObject({paintSpec:{mode:'lacquer',color:'чёрный'},amountKop:null,tariffRevision:null});
 expect(result.row).toMatchObject({status:'drawingMissing',drawingId:null,canReleaseProduction:false,work:{canAssign:false,canAccrue:false}});
 expect(result.row.work.operations.find(x=>x.operation==='fabrication')).toMatchObject({hardwareSpec:'standard',amountKop:null,tariffRevision:null});
 expect(result.summary).toContain('стандартная фурнитура');
 expect(result.summary).toContain('чёрный · с лаком');
 expect(result.oldPreserved&&result.rejected).toBe(true);
 expect(result.noPaint.paintSpec).toEqual({mode:'none'});
});


test('subcontracted sheathing accrues as processing once, keeps historical wage snapshots and pays only accepted service',async({page})=>{
 await login(page,'admin');
 const result=await page.evaluate(async()=>{
  const {TRAINING_ACTORS:a,newTrainingRoute,transitionTrainingRoute,trainingWageSummary,trainingRouteAccrualSnapshots,restoreTrainingRoute,trainingOperationTitle}=await import('./v2-production-training.js');
  const {newTrainingSettlement,mergeTrainingAccruals,trainingAccrualSettlement,trainingPersonalSettlement,trainingPayrollMonth,newTrainingPayrollAccount,changeTrainingPayrollAccount,trainingPersonalAccountSettlement,trainingFinancePeriodSources}=await import('./v2-finance-training.js');
  const now='2026-12-07T10:00:00.000Z',owner={id:'owner-demo',role:'owner'};
  const accept=(scenario,instanceId)=>{
   let s={...newTrainingRoute(scenario,a.owner,now),instanceId};
   const step=(t,actor,action,extra={})=>{s={...transitionTrainingRoute(s,{actor,taskId:t.id,action,expectedRevision:s.revision,now,...extra}),instanceId}};
   let before=null;
   for(const [t,who] of s.tasks.map((t,i)=>[t,[a.master,a.painter,a.sheather,a.contractor][i]])){
    step(t,a.owner,'assign',{assignee:who.id,dueDate:null});step(t,who,'start');step(t,who,'complete');
    if(t.role==='sheather')before=trainingWageSummary(s,a.sheather);
    step(t,a.owner,'accept');
   }
   return {s,before,snapshots:trainingRouteAccrualSnapshots(s)};
  };
  const old=accept('filledContractor','legacy'),fresh=accept('filledSheathingService','service');
  let ledger=mergeTrainingAccruals(newTrainingSettlement(),old.snapshots,owner);
  ledger=mergeTrainingAccruals(ledger,fresh.snapshots,owner);
  const mergedAgain=mergeTrainingAccruals(ledger,fresh.snapshots,owner);
  let account=newTrainingPayrollAccount();const apply=(action,event)=>{account=changeTrainingPayrollAccount(account,{expectedRevision:account.revision,action,event},owner)};
  apply('accrue',ledger.accruals);
  const row=fresh.snapshots.find(r=>r.costGroup==='processing');
  apply('operationPayment',{trainingOnly:true,id:'service-payment',instanceId:row.instanceId,operationId:row.operationId,payeeId:row.payeeId,paidAt:now,amountKop:20000});
  let rejected=false;try{apply('operationPayment',{trainingOnly:true,id:'overpay',instanceId:row.instanceId,operationId:row.operationId,payeeId:row.payeeId,paidAt:now,amountKop:34301})}catch{rejected=true}
  let serviceOnly=newTrainingPayrollAccount();serviceOnly=changeTrainingPayrollAccount(serviceOnly,{expectedRevision:0,action:'accrue',event:fresh.snapshots},owner);
  let advanceRejected=false;try{changeTrainingPayrollAccount(serviceOnly,{expectedRevision:serviceOnly.revision,action:'advanceCredit',event:{id:'wrong-credit',month:'2026-12',payeeId:a.sheather.id,paidAt:now,amountKop:10000}},owner)}catch{advanceRejected=true}
  const onlyPayroll=trainingPayrollMonth(serviceOnly.settlement,owner,'2026-12','2026-12-07');
  return {advanceRejected,onlyPayroll,old:old.snapshots.find(x=>x.payeeId===a.sheather.id),new:row,before:fresh.before,summary:trainingWageSummary(fresh.s,a.owner),restored:trainingWageSummary(restoreTrainingRoute(fresh.s),a.owner),idempotent:ledger.revision===mergedAgain.revision,own:trainingPersonalAccountSettlement(account,owner,a.sheather),painter:trainingPersonalSettlement(account.settlement,owner,a.painter),payroll:trainingPayrollMonth(account.settlement,owner,'2026-12','2026-12-07'),report:trainingFinancePeriodSources({journal:null,account},owner,{from:'2026-12-01',to:'2026-12-31'},'2026-12-07'),totals:trainingAccrualSettlement(account.settlement,owner),title:trainingOperationTitle(row.operationId),rejected};
 });
 expect(result.old).toMatchObject({costGroup:'wages',amountKop:77700,tariffRevision:'training-pay-v2'});
 expect(result.new).toMatchObject({costGroup:'processing',amountKop:54300,tariffRevision:'training-pay-v4'});
 expect(result.before.entries).toEqual([]);expect(result.summary).toMatchObject({wagesKop:88800,processingKop:54300,installationKop:88800,canAffectRealPayroll:false});expect(result.summary).toEqual(result.restored);
 expect(result.idempotent).toBe(true);expect(result.own).toMatchObject({totalAccruedKop:132000,paidKop:20000,totalRemainingKop:112000});
 expect(result.own.rows).toHaveLength(2);expect(result.painter.rows.every(x=>!x.operationId.includes('sheather'))).toBe(true);
 expect(result.payroll.payees.find(x=>x.payeeId==='training-sheather').knownAccruedKop).toBe(77700);
 expect(result.report.payroll).toMatchObject({knownProcessingAccruedKop:54300,processingAccruedKop:54300,processingPaidKop:20000,installationAccruedKop:177600});
 expect(result.totals).toMatchObject({knownProcessingKop:54300,knownProductWagesKop:255300,knownInstallationKop:177600,canAffectRealFinance:false});
 expect(result.title).toBe('Зашивка');expect(result.rejected).toBe(true);expect(result.advanceRejected).toBe(true);expect(result.onlyPayroll.payees.some(x=>x.payeeId==='training-sheather')).toBe(false);
});
