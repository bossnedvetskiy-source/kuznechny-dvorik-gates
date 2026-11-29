import {test,expect} from '@playwright/test';
test.use({viewport:{width:390,height:844}});
async function login(page,user){
 await page.goto('/surveyor-app/index.html?ui=v2');await expect(page.locator('#loginForm button[type=submit]')).toBeEnabled({timeout:20000});
 await page.locator('#loginInput').fill(user);await page.locator('#passwordInput').fill('1234');await page.locator('#loginForm button[type=submit]').click();await expect(page.locator('#v2HomeScreen')).toBeVisible({timeout:20000});
}
test('owner agenda reads CRM and updates from source; personal tasks remain separate offline',async({page,context})=>{
 test.setTimeout(90000);
 await login(page,'admin');const home=page.locator('#v2HomeScreen');
 await home.locator('[data-v2-action="ruler"]').click();await home.locator('[data-v2-action="sales"]').click();
 const sales=page.locator('[data-sales-board]');await sales.locator('[data-sales-new]').click();
 await sales.locator('[data-sales-field="description"]').fill('Учебный звонок');await sales.locator('[data-sales-field="nextContactDate"]').fill('2020-01-01');await sales.locator('[data-sales-field="nextAction"]').fill('Уточнить размеры');
 await sales.locator('[data-sales-save]').click();await expect(sales.locator('[data-sales-edit]')).toHaveCount(1);await sales.locator('[data-sales-close]').click();await home.locator('[data-v2-action="workspace"]').click();
 const open=()=>home.locator('.kd-v2-tile[data-v2-action="tasks"]').click();await open();
 const board=page.locator('[data-assistant-board]');const task=board.locator('[data-assistant-task]');
 await expect(task).toHaveCount(1);await expect(task).toContainText('Уточнить размеры');await board.locator('[data-assistant-close]').click();
 await home.locator('[data-v2-action="assistantOrders"]').click();await expect(board.locator('[data-assistant-filter]')).toHaveValue('orders');await expect(board.locator('[data-assistant-count]')).toHaveText('Подсказок: 0');await board.locator('[data-assistant-close]').click();
 await home.locator('[data-v2-action="assistantDebt"]').click();await expect(board.locator('[data-assistant-filter]')).toHaveValue('finance');await expect(board).toContainText('Подтверждённая задолженность: нет данных');await expect(board.locator('[data-assistant-count]')).toHaveText('Подсказок: 0');await board.locator('[data-assistant-close]').click();await open();await task.locator('[data-assistant-open-source]').click();
 await expect(sales.locator('[data-sales-field="description"]')).toHaveValue('Учебный звонок');
 await sales.locator('[data-sales-field="nextContactDate"]').fill('2099-12-31');await sales.locator('[data-sales-save]').click();await expect(sales.locator('[data-sales-edit]')).toHaveCount(1);await sales.locator('[data-sales-close]').click();
 await expect(board.locator('[data-assistant-filter]')).toHaveValue('all');
 await expect(board.locator('[data-assistant-count]')).toHaveText('Подсказок: 0');await board.locator('[data-assistant-tab="personal"]').click();
 await context.setOffline(true);
 try{
  await board.locator('[data-manual-new]').click();await board.locator('[data-manual-title]').fill('Учебная личная задача');await board.locator('[data-manual-due]').fill('2020-01-01');await board.locator('[data-manual-save]').click();
  const personal=board.locator('[data-manual-task]');await expect(personal).toHaveCount(1);await expect(personal).toContainText('Просрочена');await personal.locator('[data-manual-toggle]').click();await expect(personal).toContainText('Завершена');
  await board.locator('[data-assistant-close]').click();await open();await board.locator('[data-assistant-tab="personal"]').click();await expect(personal).toContainText('Учебная личная задача');await expect(personal).toContainText('Завершена');
  await personal.locator('[data-manual-toggle]').click();await expect(personal).toContainText('Просрочена');
  await board.locator('[data-assistant-tab="analytics"]').click();await expect(board).toContainText('Фактическая выручка');await expect(board).toContainText('Нет данных');
  await board.locator('[data-assistant-tab="integrations"]').click();await expect(board).toContainText('Google Calendar');await expect(board).toContainText('Не подключено');
 }finally{await context.setOffline(false)}
});
test('surveyor has no assistant or analytics tile',async({page})=>{
 await login(page,'zamer');const home=page.locator('#v2HomeScreen');await expect(home.locator('[data-v2-action="tasks"],[data-v2-action="chart"]')).toHaveCount(0);await expect(page.locator('[data-assistant-board]')).toHaveCount(0);
});
