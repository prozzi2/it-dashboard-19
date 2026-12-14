import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,readdir,rm} from 'node:fs/promises';
import {once} from 'node:events';
import {tmpdir} from 'node:os';
import path from 'node:path';

test('Сквозная проверка API, контрольных наборов и хранилища',async t => {
  const temp = await mkdtemp(path.join(tmpdir(),'dashboard-test-'));
  process.env.DATA_DIR = temp;
  process.env.SEED_SAMPLE = 'false';
  const {app} = await import('../src/app.js');
  const {initialize,root} = await import('../src/service.js');
  await initialize();
  const server = app.listen(0,'127.0.0.1');
  t.after(async () => { server.close(); await rm(temp,{recursive:true,force:true}); });
  await once(server,'listening');
  const base = 'http://127.0.0.1:'+server.address().port+'/api/';
  const get = async url => (await fetch(base+url)).json();
  const send = async (dir,code,change = x => x) => {
    const body = new FormData();
    for (const name of (await readdir(dir)).filter(n => n.endsWith('.csv'))) {
      const buf = await readFile(path.join(dir,name));
      body.append('files',new Blob([change(buf,name)]),name);
    }
    const response = await fetch(base+'import',{method:'POST',body});
    const result = await response.json();
    assert.equal(response.status,code,JSON.stringify(result).slice(0,600));
    return result;
  };
  const t1 = path.join(root,'data/T1'), t2 = path.join(root,'data/T2');
  const controls = path.join(root,'docs/R1/data/sample');
  assert.equal((await get('status')).has_data,false);
  assert.equal((await get('report')).empty,true);
  const initial = await send(t1,201);
  const first = await get('report');
  await t.test('T-01 · первый импорт и журнал',async () => {
    assert.deepEqual(initial.counts,{tickets:4,events:11,sla_targets:3});
    assert.equal((await get('import-log')).attempts[0].status,'accepted');
    assert.equal(first.tickets[1].queue_id,'Сети');
  });
  const errors = {
    'T02-a':['events.csv',null,/не передан/],
    'T02-b':['tickets.csv',1,/closed_at/],
    'T03-a':['tickets.csv',2,/assignee/],
    'T03-b':['tickets.csv',2,/created_at/],
    'T03-c':['tickets.csv',2,/P1/],
    'T04-a':['events.csv',2,/заявка/],
    'T04-b':['tickets.csv',2,/исполнитель/],
    'T04-c':['tickets.csv',4,/P3/],
    'T05-a':['events.csv',4,/раньше создания/],
    'T05-b':['events.csv',13,/Повтор first_response/],
    'T05-c':['tickets.csv',6,/Дублируется/]
  };
  const dirs = await readdir(path.join(controls,'negative'));
  for (const [prefix,[file,line,reason]] of Object.entries(errors)) {
    const name = dirs.find(d => d.startsWith(prefix));
    await t.test(name,async () => {
      const result = await send(path.join(controls,'negative',name),422);
      const error = result.errors[0];
      assert.deepEqual([error.file,error.line],[file,line]);
      assert.match(error.reason,reason);
      assert.equal(result.previous_dataset_preserved,true);
      assert.deepEqual(await get('report'),first);
    });
  }
  await t.test('T-06 · повтор без замены',async () => {
    const copy = await send(t1,200);
    assert.equal(copy.dataset_id,initial.dataset_id);
    assert.equal(copy.duplicate,true);
    assert.equal((await get('import-log')).attempts.at(-1).status,'duplicate');
  });
  async function check(name) {
    const r = await get('report');
    const expected = JSON.parse(await readFile(path.join(root,'docs/team/'+name+'-result.json'),'utf8'));
    assert.deepEqual(r.period,expected.period);
    const s = r.summary, e = expected.summary;
    assert.deepEqual([s.tickets,s.open_tickets,s.breached_tickets,s.response_avg,s.response_median,s.resolution_avg,s.resolution_median,s.breach_rate,s.load_avg],
      [e.count,e.active,e.breaches,e.resp_avg,e.resp_median,e.resolve_avg,e.resolve_median,e.breach_rate,e.load_avg]);
    for (const [field,key] of [['by_priority','priority'],['by_queue','queue'],['by_assignee','assignee']])
      assert.deepEqual(r.charts[field],expected[field].map(x => ({...x,name:x[key]})));
    for (const g of r.groups) assert.deepEqual(g,expected.table.find(e => e.queue===g.queue && e.priority===g.priority));
    assert.equal(r.groups.length,expected.table.length);
    assert.deepEqual(r.tickets.filter(t => t.breach).map(t => t.ticket_id),expected.violations.map(t => t.ticket_id));
  }
  await t.test('T-07…10, T-13 · сводка, все группы и нарушения T1',()=>check('T1'));
  await t.test('T-11 · фильтры, границы и пустой отчёт',async () => {
    const q = 'from=2026-10-01&to=2026-10-02&queue=Сети&priority=P2&assignee=Д. Соколов';
    const filtered = await get('report?'+q);
    assert.deepEqual(filtered.tickets.map(t => t.ticket_id),['TCK-T2']);
    assert.equal(filtered.groups[0].load_avg,0.5);
    assert.equal((await get('report?to=2026-10-01')).summary.tickets,4);
    assert.equal((await get('report?from=2026-10-02')).summary.tickets,0);
    assert.equal((await get('report?queue=Сети&priority=P1')).summary.breach_rate,null);
    assert.equal((await fetch(base+'report.csv?queue=Сети&priority=P1')).status,204);
    for (const url of ['report','report.csv']) for (const q of ['from=2026-02-30','from=2026-10-02&to=2026-10-01'])
      assert.equal((await fetch(base+url+'?'+q)).status,400);
  });
  await t.test('T-12 · CSV по фильтру P1',async () => {
    const text = await (await fetch(base+'report.csv?priority=P1')).text();
    assert.equal(text,'queue,priority,resp_avg,resolve_avg,breach_rate,load_avg\r\nПервая линия,P1,15,60,0,0.5');
  });
  await t.test('T2 · 300 заявок и все группы',async () => {
    assert.deepEqual((await send(t2,201)).counts,{tickets:300,events:900,sla_targets:3});
    await check('T2');
    assert.equal((await fetch(base+'report.csv?dataset_id='+initial.dataset_id)).status,409);
  });
  await t.test('T1 → T2 → T1 и повторное чтение с диска',async () => {
    const restored = await send(t1,201);
    await initialize();
    assert.equal((await get('status')).dataset_id,restored.dataset_id);
    assert.equal((await get('status')).counts.tickets,4);
    await check('T1');
  });
  await t.test('Формат R1 с часовым поясом и кодами',async () => {
    await send(path.join(controls,'T1'),201);
    await check('T1');
  });
  await t.test('Нет норматива, невозможная дата, назначение до создания',async () => {
    for (const [before,after] of [['P1,15,60','P1,,60'],['2026-10-01','2026-02-30'],['T10:02:00','T09:59:00']])
      await send(t1,422,buf => buf.toString().replace(before,after));
    await check('T1');
  });
  await t.test('Параллельные загрузки не разрывают снимок и журнал',async () => {
    await Promise.all([send(t2,201),send(t1,201)]);
    await initialize();
    const status = await get('status');
    const report = await get('report');
    assert.equal(report.dataset_id,status.dataset_id);
    assert.equal(report.summary.tickets,status.counts.tickets);
    assert.equal((await get('import-log')).attempts.at(-1).dataset_id,status.dataset_id);
  });
});
