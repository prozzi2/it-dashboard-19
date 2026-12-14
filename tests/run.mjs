import assert from 'node:assert/strict';import fs from 'node:fs';import {performance} from 'node:perf_hooks';import {parseCSV} from './csv.mjs';import {calculateReport,validateChronology} from '../backend/src/kpi.mjs';
const load=(name)=>Object.fromEntries(['tickets','events','sla_targets'].map(k=>[k,parseCSV(fs.readFileSync(new URL(`../data/${name}/${k}.csv`,import.meta.url),'utf8'))]));
const t1=load('T1'),t2=load('T2'),f={from:'2026-10-01',to:'2026-10-02'},r=calculateReport(t1,f);let count=0;
function test(name,fn){fn();count++;console.log('PASS '+name);}
test('T1 counts and chronology',()=>{assert.deepEqual([t1.tickets.length,t1.events.length,t1.sla_targets.length],[4,11,3]);assert.deepEqual(validateChronology(t1),[]);});
test('T-05 earlier resolution',()=>{const d=structuredClone(t1);d.events.find(e=>e.event==='resolved').ts='2026-10-01T08:00:00';assert(validateChronology(d).some(e=>e.reason.includes('раньше создания')));});
test('T-05 duplicate response',()=>{const d=structuredClone(t1);d.events.push({...d.events.find(e=>e.event==='first_response'),ts:'2026-10-01T10:16:00'});assert(validateChronology(d).some(e=>e.reason.includes('Повтор')));});
test('T-07 durations',()=>{const d=r.details.find(t=>t.ticket_id==='TCK-T2');assert.deepEqual([d.response_minutes,d.resolve_minutes,r.summary.resp_avg,r.summary.resp_median,r.summary.resolve_avg.toFixed(1),r.summary.resolve_median],[45,310,42.5,32.5,'293.3',310]);});
test('T-08 SLA boundary and unique count',()=>{assert.equal(r.details[0].breach,false);assert.equal(r.details[3].breach,null);assert.equal(r.summary.breaches,2);assert.equal(r.summary.sla_eligible,3);assert.equal(r.summary.breach_rate.toFixed(1),'66.7');});
test('T-09 daily load',()=>{assert.deepEqual(r.by_assignee.map(x=>[x.assignee,x.load_avg]),[['С. Волков',1.5],['Д. Соколов',1]]);assert.deepEqual(r.by_queue.map(x=>[x.queue,x.load_avg]),[['Первая линия',1.5],['Сети',1]]);});
test('T-11 filter and empty',()=>{assert.deepEqual(calculateReport(t1,{...f,priority:'P2',queue:'Сети'}).details.map(t=>t.ticket_id),['TCK-T2']);assert.equal(calculateReport(t1,{...f,queue:'missing'}).summary.breach_rate,null);assert.throws(()=>calculateReport(t1,{from:'2026-10-02',to:'2026-10-01'}));});
test('T-13 details',()=>assert.deepEqual(r.violations.map(t=>[t.ticket_id,t.breach_type]),[['TCK-T2','Оба срока'],['TCK-T3','Решение']]));
test('T2 counts, unique keys, references, chronology',()=>{assert.deepEqual([t2.tickets.length,t2.events.length,t2.sla_targets.length],[300,900,3]);const ids=new Set(t2.tickets.map(t=>t.ticket_id));assert.equal(ids.size,300);assert.equal(new Set(t2.events.map(e=>JSON.stringify([e.ticket_id,e.event,e.ts]))).size,900);assert(t2.events.every(e=>ids.has(e.ticket_id)));assert(t2.tickets.every(t=>t2.sla_targets.some(x=>x.priority===t.priority)));assert.deepEqual(validateChronology(t2),[]);});
const start=performance.now(),rr=calculateReport(t2,{from:'2026-10-01',to:'2026-10-31'}),ms=performance.now()-start;
const original=parseCSV(fs.readFileSync(new URL('../docs/1C/sla_report.csv',import.meta.url),'utf8'));console.log('T2 comparison (calculation minus uploaded report):');for(const row of rr.table){const o=original.find(x=>x.queue===row.queue&&x.priority===row.priority);console.log(row.queue,row.priority,...['resp_avg','resolve_avg','breach_rate','load_avg'].map(k=>`${k}=${o?(row[k]-Number(o[k])).toFixed(6):'missing'}`));}
console.log('T2 module only, ms:',ms.toFixed(2));console.log('T2 summary:',JSON.stringify(rr.summary));console.log('PASS checks:',count);
for (const [name, result] of [['T1',r],['T2',rr]]) {
  const expected = JSON.parse(fs.readFileSync(new URL('../docs/team/'+name+'-result.json',import.meta.url),'utf8'));
  assert.deepEqual(result, expected);
  console.log('PASS '+name+' full reference');
}
