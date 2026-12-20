const { after, before, test } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { join } = require('node:path');
const { chromium } = require('playwright-core');

// Browser writes are only allowed against this fresh Compose project.
const project = `expim-ui-${randomUUID().slice(0, 12)}`;
let browser;
let base;
let composeAttempted = false;

function compose(args, stdout = 'inherit') {
  return execFileSync('docker', ['compose', '-f', 'compose.yaml', '-p', project, ...args], {
    cwd: join(__dirname, '..'), env: { ...process.env, EXPIM_PORT: '0' },
    stdio: ['ignore', stdout, 'inherit'], encoding: 'utf8', timeout: 240_000,
  });
}

before(async () => {
  const channel = process.env.EXPIM_BROWSER_CHANNEL;
  browser = await chromium.launch(channel ? { channel } : {});
  composeAttempted = true;
  compose(['up', '--build', '-d', '--wait']);
  const address = compose(['port', 'app', '3000'], 'pipe').trim();
  assert.match(address, /^127\.0\.0\.1:[1-9]\d*$/);
  base = `http://${address}`;
});

after(async () => {
  try { await browser?.close(); }
  finally { if (composeAttempted) compose(['down', '--volumes', '--rmi', 'local']); }
});

const compact = (value) => value.replace(/\s+/gu, ' ').trim();
const sales = (page) => page.getByRole('region', { name: 'Продажи за период' });
const detailButtons = (page) => sales(page).getByRole('button', { name: /Расчёт продажи №/ });

async function check(run, width = 1440) {
  const page = await browser.newPage({ viewport: { width, height: 900 } });
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  page.setDefaultTimeout(5000);
  try {
    await page.goto(base);
    await page.getByRole('heading', { name: 'Финансовый обзор' }).waitFor();
    await run(page);
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
}

async function applyDay(page, date) {
  await page.getByLabel('С даты', { exact: true }).fill(date);
  await page.getByLabel('По дату', { exact: true }).fill(date);
  const changed = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return url.pathname === '/api/report' && url.searchParams.get('from') === date && url.searchParams.get('to') === date;
  });
  await page.getByRole('button', { name: 'Применить', exact: true }).click();
  assert.equal((await changed).ok(), true);
  if (new URL(page.url()).pathname === '/') await page.locator('.dashboard[aria-busy="false"]').waitFor();
}

test('range cannot end before its start; FIFO detail works by keyboard on mobile', () => check(async (page) => {
  const start = page.getByLabel('С даты', { exact: true });
  const end = page.getByLabel('По дату', { exact: true });
  await end.fill('2025-12-05');
  await start.fill('2025-12-06');
  assert.equal(await end.getAttribute('min'), '2025-12-06');
  assert.equal(await end.inputValue(), '');
  await end.fill('2025-12-05');
  assert.equal(await end.evaluate((input) => input.validity.rangeUnderflow), true);
  await page.getByRole('button', { name: 'Применить', exact: true }).click();
  assert.equal(await page.locator('.dashboard-label span').textContent(), 'Весь период');
  await applyDay(page, '2025-12-06');
  await page.getByRole('button', { name: 'Открыть меню', exact: true }).click();
  await page.getByRole('link', { name: 'Операции', exact: true }).click();
  await sales(page).waitFor();
  assert.equal(await detailButtons(page).count(), 1);
  const detail = sales(page).getByRole('button', { name: 'Расчёт продажи №2' });
  await detail.focus();
  await page.keyboard.press('Enter');
  await sales(page).getByText('Партии FIFO', { exact: true }).waitFor();
  assert.match(compact(await sales(page).innerText()), /03\.12\.2025 1 × 1 000 ₽ = 1 000 ₽/);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
}, 390));

test('mobile navigation and forms fit a 320 px viewport', () => check(async (page) => {
  const menu = page.getByRole('button', { name: 'Открыть меню', exact: true });
  const nav = page.getByRole('navigation', { name: 'Разделы' });
  assert.equal(await menu.getAttribute('aria-expanded'), 'false');
  assert.equal(await nav.isVisible(), false);
  await menu.click();
  await nav.getByRole('link', { name: 'Товары', exact: true }).focus();
  await page.keyboard.press('Escape');
  assert.equal(await nav.isVisible(), false);
  assert.equal(await menu.evaluate((el) => el === document.activeElement), true);

  const start = () => page.getByLabel('С даты', { exact: true }).boundingBox();
  const end = () => page.getByLabel('По дату', { exact: true }).boundingBox();
  const narrowStart = await start();
  assert(narrowStart.y + narrowStart.height < (await end()).y);
  await page.getByRole('button', { name: 'Добавить операцию', exact: true }).click();
  const dialog = page.getByRole('dialog');
  const date = await dialog.getByLabel('Дата', { exact: true }).boundingBox();
  const product = await dialog.getByRole('combobox', { name: 'Товар', exact: true }).boundingBox();
  assert(date.y + date.height < product.y);
  assert(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth));
  await dialog.getByRole('button', { name: 'Отмена', exact: true }).click();
  await page.setViewportSize({ width: 390, height: 900 });
  const widerStart = await start();
  const widerEnd = await end();
  assert(Math.abs(widerStart.y - widerEnd.y) < 1 && widerStart.x + widerStart.width < widerEnd.x);
  await menu.click();
  await nav.getByRole('link', { name: 'Товары', exact: true }).click();
  await page.waitForURL('**/products');
  assert.equal(await nav.isVisible(), false);
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
}, 320));

test('routes render independent pages and survive Back and direct reload', () => check(async (page) => {
  const nav = page.getByRole('navigation', { name: 'Разделы' });
  const link = (name) => nav.getByRole('link', { name, exact: true });
  const active = (path) => nav.locator(`[href="${path}"][aria-current="page"]`);
  await page.getByRole('img', { name: 'Выручка и прибыль' }).waitFor();
  assert.equal(await page.getByRole('heading', { name: 'Журнал операций' }).count(), 0);
  await link('Операции').click();
  await active('/operations').waitFor();
  await page.mouse.move(350, 10);
  const background = (element) => element.evaluate((node) => getComputedStyle(node).backgroundColor);
  assert.notEqual(await background(link('Операции')), await background(link('Обзор')));
  await link('Остатки').click();
  await active('/stock').waitFor();
  assert.equal(await nav.locator('[aria-current]').count(), 1);
  await page.goBack();
  await active('/operations').waitFor();
  await page.reload();
  await active('/operations').waitFor();
  const response = await page.goto(`${base}/products`);
  assert.equal(response.status(), 200);
  await active('/products').waitFor();
  await page.getByRole('heading', { name: 'Справочник товаров' }).waitFor();
  assert.equal(new URL(page.url()).hash, '');
  assert.equal((await page.request.get(`${base}/api/unknown`)).status(), 404);
}));

test('a dashboard row opens the matching sales and can be cleared without changing stock', () => check(async (page) => {
  const pnl = page.getByRole('region', { name: 'Показатели прибыли' });
  await pnl.getByRole('link', { name: 'Продажи: Товар А' }).press('Enter');
  await page.waitForURL('**/operations?product=1');
  await sales(page).waitFor();
  assert.equal(await detailButtons(page).count(), 2);
  assert.equal(await sales(page).getByRole('rowheader', { name: 'Товар Б' }).count(), 0);
  await page.goBack();
  await page.getByRole('button', { name: 'По площадкам', exact: true }).click();
  await pnl.getByRole('link', { name: 'Продажи: Ozon' }).click();
  await page.waitForURL('**/operations?market=1');
  await sales(page).waitFor();
  assert.equal(await detailButtons(page).count(), 2);
  assert.equal(await sales(page).getByText('Wildberries', { exact: true }).count(), 0);
  await page.getByRole('link', { name: 'Остатки', exact: true }).click();
  assert.match(compact(await page.getByRole('region', { name: 'Остатки по товарам' }).innerText()), /Товар А .*Товар Б/);
  await page.goBack();
  await applyDay(page, '2025-12-06');
  await page.getByText('Нет продаж по этому фильтру за выбранный период.', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Сбросить фильтр продаж' }).click();
  assert.equal(await detailButtons(page).count(), 1);
  await sales(page).getByText('Wildberries', { exact: true }).waitFor();
}));

test('expense share is relative to each marketplace revenue and absent without revenue', () => check(async (page) => {
  const comparison = page.getByRole('region', { name: 'Расходы к выручке по площадкам' });
  const row = (name) => comparison.getByRole('row').filter({ has: page.getByRole('rowheader', { name, exact: true }) });
  assert.match(compact(await row('Ozon').innerText()), /Ozon 990 ₽ 18,3%/);
  assert.match(compact(await row('Wildberries').innerText()), /Wildberries 300 ₽ 20,0%/);
  await applyDay(page, '2025-12-06');
  assert.match(compact(await row('Ozon').innerText()), /Ozon 0 ₽ —/);
}));

test('a valid receipt and sale update the report; a sale with no stock stays in the form', () => check(async (page) => {
  const add = page.getByRole('button', { name: 'Добавить операцию', exact: true });
  const dialog = page.getByRole('dialog');
  await add.click();
  await dialog.getByLabel('Дата', { exact: true }).fill('2025-12-08');
  await dialog.getByRole('combobox', { name: 'Товар', exact: true }).selectOption('1');
  await dialog.getByLabel('Количество', { exact: true }).fill('1');
  await dialog.getByLabel('Цена закупки за шт., ₽', { exact: true }).fill('500.50');
  await dialog.getByRole('button', { name: 'Сохранить', exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });
  await page.getByText(/^3\s300,50\s₽$/).first().waitFor();
  await add.click();
  await dialog.getByRole('button', { name: 'Продажа', exact: true }).click();
  await dialog.getByLabel('Дата', { exact: true }).fill('2025-11-29');
  await dialog.getByRole('combobox', { name: 'Товар', exact: true }).selectOption('1');
  await dialog.getByRole('combobox', { name: 'Площадка', exact: true }).selectOption('1');
  await dialog.getByLabel('Количество', { exact: true }).fill('1');
  await dialog.getByLabel('Цена продажи за шт., ₽', { exact: true }).fill('1300');
  await dialog.getByRole('button', { name: 'Сохранить', exact: true }).click();
  await dialog.getByRole('alert').getByText(/Недостаточно/).waitFor();
  await dialog.getByLabel('Дата', { exact: true }).fill('2025-12-08');
  await dialog.getByLabel('Комиссия, ₽', { exact: true }).fill('50');
  await dialog.getByRole('button', { name: 'Сохранить', exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });
  await page.getByText(/^1\s860\s₽$/).first().waitFor();
}));

test('catalog adds, changes and deletes cards; used cards can be archived and restored', () => check(async (page) => {
  await page.getByRole('link', { name: 'Товары', exact: true }).click();
  const dialog = page.getByRole('dialog');
  const table = page.getByRole('region', { name: 'Каталог товаров' });
  await page.getByRole('button', { name: 'Добавить товар' }).click();
  await dialog.getByLabel('Название').fill('Новый товар');
  await dialog.getByLabel('Внутренний SKU').fill('BROWSER-NEW');
  await dialog.getByLabel('Артикул Ozon').fill('BROWSER-OZ');
  await dialog.getByRole('button', { name: 'Сохранить', exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });
  await table.getByRole('button', { name: 'Изменить: Новый товар' }).click();
  await dialog.getByLabel('Название').fill('Изменённый товар');
  await dialog.getByRole('button', { name: 'Сохранить', exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });
  await table.getByRole('button', { name: 'Удалить: Изменённый товар' }).click();
  await dialog.getByRole('button', { name: 'Удалить товар', exact: true }).click();
  await table.getByText('Изменённый товар', { exact: true }).waitFor({ state: 'hidden' });
  await table.getByRole('button', { name: 'В архив: Товар Б' }).click();
  await dialog.getByRole('button', { name: 'Архивировать', exact: true }).click();
  await table.getByText('Товар Б', { exact: true }).waitFor({ state: 'hidden' });
  await page.getByRole('button', { name: /^Архив/ }).click();
  await table.getByRole('button', { name: 'Восстановить', exact: true }).click();
  await page.getByText('Товар восстановлен.').waitFor();
  await page.getByRole('button', { name: /^Активные/ }).click();
  await table.getByText('Товар Б', { exact: true }).waitFor();
}));

test('delete confirms an operation, refuses a stock gap and removes a sold row', () => check(async (page) => {
  await page.getByRole('link', { name: 'Операции', exact: true }).click();
  await page.getByRole('button', { name: /^Поступления/ }).click();
  const dialog = page.getByRole('dialog');
  await page.getByRole('button', { name: 'Удалить поступление №3', exact: true }).click();
  await dialog.getByRole('button', { name: 'Удалить операцию', exact: true }).click();
  await dialog.getByRole('alert').getByText(/Недостаточно/).waitFor();
  await dialog.getByRole('button', { name: 'Отмена', exact: true }).click();
  await page.getByRole('button', { name: 'Удалить поступление №3', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Удалить поступление №4', exact: true }).click();
  await dialog.getByRole('button', { name: 'Удалить операцию', exact: true }).click();
  await page.getByRole('button', { name: 'Удалить поступление №4', exact: true }).waitFor({ state: 'hidden' });
  await page.getByRole('button', { name: /^Продажи/ }).click();
  await page.getByRole('button', { name: 'Удалить продажу №1', exact: true }).click();
  await dialog.getByRole('button', { name: 'Удалить операцию', exact: true }).click();
  await page.getByRole('button', { name: 'Удалить продажу №1', exact: true }).waitFor({ state: 'hidden' });
  const data = await (await page.request.get(`${base}/api/report`)).json();
  assert.equal(data.totals.expenses, 79000);
}));
