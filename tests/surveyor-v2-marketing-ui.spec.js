import {test,expect} from '@playwright/test';
test.use({viewport:{width:390,height:844}});
async function login(page,user){
 await page.goto('/surveyor-app/index.html?ui=v2');
 await expect(page.locator('#loginForm button[type="submit"]')).toBeEnabled({timeout:20000});
 await page.locator('#loginInput').fill(user);await page.locator('#passwordInput').fill('1234');await page.locator('#loginForm button[type="submit"]').click();
 await expect(page.locator('#v2HomeScreen')).toBeVisible({timeout:20000});
}
test('marketing reads CRM and quality journal persists offline without sending reviews',async({page,context})=>{
 await login(page,'admin');const home=page.locator('#v2HomeScreen');
 await home.locator('[data-v2-action="ruler"]').click();await home.locator('[data-v2-action="sales"]').click();
 const sales=page.locator('[data-sales-board]');await sales.locator('[data-sales-new]').click();
 await sales.locator('[data-sales-field="description"]').fill('Учебное обращение');await sales.locator('[data-sales-field="source"]').fill('Авито');await sales.locator('[data-sales-save]').click();
 await expect(sales.locator('[data-sales-edit]')).toHaveCount(1);await sales.locator('[data-sales-close]').click();
 await home.locator('[data-v2-action="workspace"]').click();
 const open=()=>home.locator('.kd-v2-tile[data-v2-action="ads"]').click();await open();
 const board=page.locator('[data-marketing-board]');
 await expect(board.locator('[data-marketing-totals]')).toHaveText('Обращения: 1 · Черновики заказов: 0');
 await expect(board.locator('[data-marketing-source]')).toContainText('Авито');
 await expect(board.locator('[data-marketing-unknown]')).toContainText('нет данных');
 await board.locator('[data-marketing-tab="quality"]').click();await board.locator('[data-marketing-create]').click();
 await expect(board.locator('[data-quality-counts]')).toContainText('Открытые: 0');
 await context.setOffline(true);
 try{
  await board.locator('[data-quality-new]').click();await board.locator('[data-quality-category]').selectOption('coating');await board.locator('[data-quality-description]').fill('Учебная царапина');await board.locator('[data-quality-save]').click();
  const ticket=board.locator('[data-quality-ticket]');await expect(ticket).toHaveCount(1);await ticket.locator('[data-quality-edit]').click();await ticket.locator('[data-quality-responsible]').fill('Учебный маляр');await ticket.locator('[data-quality-assign]').click();
  await expect(ticket).toContainText('В работе');await ticket.locator('[data-quality-edit]').click();await ticket.locator('[data-quality-resolution]').fill('Учебное устранение');await ticket.locator('[data-quality-resolve]').click();await expect(ticket).toContainText('Устранена');
  await board.locator('[data-marketing-tab="reviews"]').click();const review=board.locator('[data-review-case="training-gate-1"]');await review.locator('[data-review-action]').click();await expect(review).toContainText('Черновик подготовлен');await expect(review).toContainText('Отправка отключена');
  await board.locator('[data-marketing-close]').click();await open();await board.locator('[data-marketing-tab="quality"]').click();await expect(ticket).toContainText('Устранена');await expect(board.locator('[data-quality-history] summary')).toHaveText('История · 4');
  await board.locator('[data-marketing-tab="reviews"]').click();await expect(review).toContainText('Черновик подготовлен');await board.locator('[data-marketing-close]').click();
  await home.locator('[data-v2-action="ruler"]').click();await expect(home.locator('.kd-v2-tile[data-v2-action="ads"]')).toHaveCount(0);
 }finally{await context.setOffline(false)}
});
test('surveyor cannot access marketing and reviews tiles',async({page})=>{
 await login(page,'zamer');const home=page.locator('#v2HomeScreen');
 await expect(home.locator('[data-v2-action="ads"],[data-v2-action="star"]')).toHaveCount(0);
 await expect(page.locator('[data-marketing-board]')).toHaveCount(0);
});
