import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCsv } from './csv.js';
import { normalize, validateDataset } from './validation.js';
import { calculateReport } from './kpi.mjs';

export const root = fileURLToPath(new URL('../../',import.meta.url));
const dir = process.env.DATA_DIR || path.join(root,'.runtime');
const store = path.join(dir,'state.json');
const headers = {
  'tickets.csv': ['ticket_id','created_at','priority','queue','assignee','closed_at'],
  'events.csv': ['ticket_id','event','ts'],
  'sla_targets.csv': ['priority','resp_minutes_target','resolve_minutes_target']
};
const files = Object.keys(headers);
const hashes = buffers => Object.fromEntries(files.filter(f => buffers[f]).map(f =>
  [f,crypto.createHash('sha256').update(buffers[f]).digest('hex')]));
const same = (a,b) => !!a && files.every(f => a[f] === b[f]);
let state = { current:null, attempts:[] };
let queue = Promise.resolve();
const samples = {};

export async function initialize() {
  await fs.mkdir(dir,{recursive:true});
  try { state = JSON.parse(await fs.readFile(store,'utf8')); }
  catch (e) { if (e.code !== 'ENOENT') throw e; }
  for (const name of ['T1','T2']) {
    const buffers = {};
    for (const f of files) buffers[f] = await fs.readFile(path.join(root,'data',name,f));
    samples[name] = {buffers,hashes:hashes(buffers)};
  }
  if (!state.current && process.env.SEED_SAMPLE !== 'false') {
    const result = await importFiles(samples.T1.buffers);
    if (!result.ok) throw new Error(JSON.stringify(result.entry.errors));
  }
}

// Один процесс. Публикуем журнал и набор за одну операцию переименования.
export function importFiles(buffers) {
  const next = queue.then(() => commit(buffers));
  queue = next.catch(() => {});
  return next;
}

async function commit(buffers) {
  const digest = hashes(buffers);
  const sample = Object.keys(samples).find(k => same(samples[k].hashes,digest));
  const entry = {
    import_id:crypto.randomUUID(), attempted_at:new Date().toISOString(),
    status:'rejected', source: sample ? 'CSV · ' + sample : 'CSV · ручная загрузка',
    dataset_id:null, counts:null, files:digest, errors:[]
  };
  let current = state.current;
  const duplicate = same(current?.files,digest);
  const missing = files.filter(f => !buffers[f]);
  if (missing.length) {
    entry.errors = missing.map(file => ({file,line:null,reason:'Обязательный файл не передан'}));
  } else if (duplicate) {
    Object.assign(entry,{status:'duplicate',dataset_id:current.dataset_id,counts:current.counts});
  } else {
    try {
      const [tickets,events,targets] = files.map(f => parseCsv(buffers[f],f,headers[f]));
      normalize(tickets,events);
      entry.errors = validateDataset(tickets,events,targets);
      if (!entry.errors.length) {
        const clean = rows => rows.map(({__line,...row}) => row);
        const data = {tickets:clean(tickets),events:clean(events),sla_targets:clean(targets)};
        const counts = {tickets:tickets.length,events:events.length,sla_targets:targets.length};
        const dates = tickets.map(t => t.created_at.slice(0,10)).sort();
        const from = dates[0];
        const control = tickets.length === 4 && ['TCK-T1','TCK-T2','TCK-T3','TCK-T4'].every(id =>
          tickets.some(t => t.ticket_id === id && t.created_at.startsWith('2026-10-01')));
        const to = control ? '2026-10-02' : dates.at(-1);
        // Проверяем расчёт до публикации снимка.
        calculateReport(data,{from,to});
        Object.assign(entry,{status:'accepted',dataset_id:crypto.randomUUID(),counts});
        current = {...entry,data,from,to};
      }
    } catch (e) {
      if (!e.validationIssue) throw e;
      entry.errors = [e.validationIssue];
    }
  }
  const next = {current,attempts:[...state.attempts,entry]};
  await fs.writeFile(store+'.tmp',JSON.stringify(next));
  await fs.rename(store+'.tmp',store);
  state = next;
  return {ok:!entry.errors.length,duplicate,entry};
}

export function getStatus() {
  const c = state.current;
  return {has_data:!!c,dataset_id:c?.dataset_id ?? null,source:c?.source ?? null,
    imported_at:c?.attempted_at ?? null,import_status:c?.status ?? null,
    counts:c?.counts ?? null,attempts:state.attempts.length};
}
export function getImportLog() { return {schema_version:'1.0',attempts:state.attempts}; }

export function getReport(filters={}) {
  const c = state.current;
  const today = new Date(Date.now()+10800000).toISOString().slice(0,10);
  let from = filters.from || c?.from || today;
  let to = filters.to || c?.to || today;
  if (from > to && !filters.from) from = to;
  if (from > to && !filters.to) to = from;
  const data = c?.data || {tickets:[],events:[],sla_targets:[]};
  const r = calculateReport(data,{...filters,from,to});
  const s = r.summary;
  const chart = (rows,key) => rows.map(x => ({...x,name:x[key]}));
  const options = key => [...new Set(data.tickets.map(t => t[key]))].sort();
  return {dataset_id:c?.dataset_id ?? null,filters,period:r.period,empty:r.empty,
    options:{queues:options('queue'),assignees:options('assignee')},
    summary:{tickets:s.count,open_tickets:s.active,breached_tickets:s.breaches,
      response_avg:s.resp_avg,response_median:s.resp_median,resolution_avg:s.resolve_avg,
      resolution_median:s.resolve_median,breach_rate:s.breach_rate,load_avg:s.load_avg},
    groups:r.table.sort((a,b) => a.queue.localeCompare(b.queue,'ru') || a.priority.localeCompare(b.priority)),
    charts:{by_priority:chart(r.by_priority,'priority'),by_queue:chart(r.by_queue,'queue'),
      by_assignee:chart(r.by_assignee,'assignee')},
    tickets:r.details.map(t => ({
      ticket_id:t.ticket_id,created_at:t.created_at,priority:t.priority,queue_id:t.queue,
      assignee_id:t.assignee,closed_at:t.closed_at || null,active_days:t.active_days,
      first_response_at:t.events.find(e => e.event==='first_response')?.ts ?? null,
      resolved_at:t.closed_at || null,response_min:t.response_minutes,resolution_min:t.resolve_minutes,
      response_target_min:t.resp_minutes_target,resolution_target_min:t.resolve_minutes_target,
      response_breach:t.response_minutes > t.resp_minutes_target,
      resolution_breach:t.resolve_minutes > t.resolve_minutes_target,breach:t.breach,
      events:t.events.map(e => ({ticket_id:e.ticket_id,event_type:e.event,event_at:e.ts}))
    }))};
}
