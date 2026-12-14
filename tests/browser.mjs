import {createRequire} from 'node:module';
import {mkdtemp,readFile,writeFile,mkdir,rm} from 'node:fs/promises';
import {once} from 'node:events';
import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
const {chromium} = createRequire(import.meta.url)('playwright');
const temp = await mkdtemp(path.join(os.tmpdir(),'dashboard-chrome-'));
process.env.DATA_DIR = temp;
process.env.SEED_SAMPLE = 'false';
const {app} = await import('../backend/src/app.js');
const {initialize,root} = await import('../backend/src/service.js');
await initialize();
const server = app.listen(0,'127.0.0.1');
await once(server,'listening');
const base = 'http://127.0.0.1:'+server.address().port;
const output = path.join(root,'results');
await mkdir(output,{recursive:true});
let browser;
try {
  browser = await chromium.launch({channel:'chrome',headless:true});
  const page = await browser.newPage({viewport:{width:1440,height:960},locale:'ru-RU',timezoneId:'Europe/Moscow'});
  page.setDefaultTimeout(4500);
  const errors = [];
  page.on('pageerror',err => errors.push(err.message));
  const btn = name => page.getByRole('button',{name,exact:true});
  const click = name => btn(name).click();
  const shown = text => page.getByText(text,{exact:true}).first().waitFor();
  const shot = async name => {
    await page.evaluate(() => Promise.all(document.getAnimations().map(anim => anim.finished)));
    await page.screenshot({path:path.join(output,name+'.png'),fullPage:true});
  };
  const upload = async dir => {
    for (const type of ['tickets','events','sla_targets'])
      await page.locator('input[name="'+type+'"]').setInputFiles(path.join(root,dir,type+'.csv'));
    await click('Загрузить комплект');
  };
  const sample = async (name,count) => {
    await click('Загрузка данных');
    await click('Выбрать '+name+' · '+count);
    await shown('Выбран '+name+'. Нажмите «Загрузить комплект».');
    await click('Загрузить комплект');
    await click('Открыть обзор →');
  };
  const filter = async (queue,priority) => {
    await page.selectOption('#filter-queue',queue);
    await page.selectOption('#filter-priority',priority);
    await click('Применить');
    await page.waitForFunction(() => !document.querySelector('.filters button.button_primary').disabled);
  };
  const download = async name => {
    const pending = page.waitForEvent('download');
    await click('Экспорт отчёта');
    const file = path.join(output,name+'.csv');
    await (await pending).saveAs(file);
    return readFile(file,'utf8');
  };
  await page.goto(base);
  await click('Загрузка данных');
  await upload('data/T1');
  await click('Открыть обзор →');
  await shown('66,7 %');
  await shown('42,5 мин');
  await shown('293,3 мин');
  await shown('1,5');
  await shot('01-T1');
  await download('T1');
  console.log('PASS T-01 / T-07…10');
  await click('Заявки');
  await shown('Найдено: 2');
  await click('TCK-T3');
  await shown('510 мин / норма 480 мин');
  await click('Назад в обзор');
  await filter('Сети','P2');
  await page.locator('.kpi-card_clickable').click();
  await shown('Найдено: 1');
  await shown('45 мин / норма 30 мин');
  await shown('310 мин / норма 240 мин');
  assert.equal(await page.locator('.timeline li').count(),4);
  await shot('02-TCK-T2');
  await click('Назад в обзор');
  assert.equal(await page.inputValue('#filter-queue'),'Сети');
  assert.match(await download('T1-P2'),/Сети,P2,45,310,100,0.5$/);
  await filter('Сети','P1');
  await shown('Нет данных по применённым фильтрам.');
  assert(await btn('Экспорт отчёта').isDisabled());
  await click('Сбросить');
  await shown('66,7 %');
  await page.fill('#date-from','2026-10-02');
  await page.fill('#date-to','2026-10-01');
  await click('Применить');
  await page.locator('[role=alert]').waitFor();
  await click('Сбросить');
  await filter('','P1');
  assert.match(await download('T1-P1'),/Первая линия,P1,15,60,0,0.5$/);
  console.log('PASS T-11…13');
  await click('Загрузка данных');
  await click('Пример ошибки');
  await shown('Выбран T04-a. Нажмите «Загрузить комплект».');
  await click('Загрузить комплект');
  await shown('events.csv · строка 2');
  await shown('Отклонён');
  await shot('03-error');
  await click('Обзор');
  await click('Сбросить');
  await shown('66,7 %');
  await sample('T1','4 заявки');
  await shown('66,7 %');
  await sample('T2','300 заявок');
  await shown('53 %');
  await shown('300');
  await shot('04-T2');
  assert.equal((await download('T2')).trim().split('\n').length,7);
  console.log('PASS T-04, T-06, T2');
  const times = [];
  for (let i=0;i<3;i++) {
    await page.reload({waitUntil:'commit'});
    await shown('300');
    await shown('53 %');
    await page.locator('.report-table tbody tr').nth(2).waitFor();
    assert.equal(await page.locator('.chart__bar').count(),6);
    times.push(await page.evaluate(async () => {
      await document.fonts.ready;
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      await Promise.all(document.getAnimations().map(anim => anim.finished));
      return Math.ceil(performance.now());
    }));
  }
  const metrics = {date:new Date().toISOString(),os:os.type()+' '+os.release(),cpu:os.cpus()[0].model,
    browser:'Chrome '+browser.version()+' headless',node:process.version,viewport:'1440x960',
    test:'T-14 local / T2 / 300 / reload to rendered dashboard / warm cache / ms',times};
  console.log(metrics);
  await writeFile(path.join(output,'timing.json'),JSON.stringify(metrics,null,2));
  await sample('T1','4 заявки');
  await shown('66,7 %');
  await page.setViewportSize({width:390,height:844});
  await shot('05-mobile');
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.deepEqual(errors,[]);
  console.log('PASS T1 → T2 → T1, 390px, no JS errors');
  assert(times.every(n => n<=2000));
} finally {
  await browser?.close();
  server.close();
  await rm(temp,{recursive:true,force:true});
}
