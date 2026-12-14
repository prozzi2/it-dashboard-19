import { readFileSync } from 'node:fs';
import { timestamp } from './kpi.mjs';

const dict = JSON.parse(readFileSync(new URL('../../data/dictionaries.json',import.meta.url)));
const priorities = ['P1','P2','P3'];
const eventsOrder = ['assigned','first_response','resolved'];
const iso = value => Number.isFinite(timestamp(value));
const numeric = value => /^\d+(?:\.\d+)?$/.test(value) && Number.isFinite(Number(value));

// KPI работает с календарными отметками без зоны. Явное смещение приводим к МСК.
export function localTime(value) {
  if (!value || !iso(value) || !/(Z|[+-]\d\d:\d\d)$/.test(value)) return value;
  return new Date(timestamp(value) + 3*3600000).toISOString().replace(/(\.000)?Z$/, '');
}
export function normalize(tickets,events) {
  for (const t of tickets) {
    if (Object.hasOwn(dict.queueAliases,t.queue)) t.queue = dict.queueAliases[t.queue];
    if (Object.hasOwn(dict.assigneeAliases,t.assignee)) t.assignee = dict.assigneeAliases[t.assignee];
    t.created_at = localTime(t.created_at);
    t.closed_at = localTime(t.closed_at);
  }
  for (const e of events) e.ts = localTime(e.ts);
}

export function validateDataset(tickets,events,targets) {
  const errors = [];
  const add = (file,line,reason) => errors.push({file,line,reason});
  const norms = new Set();
  for (const t of targets) {
    const error = reason => add('sla_targets.csv',t.__line,reason);
    if (!priorities.includes(t.priority)) error('Неизвестный приоритет');
    if (norms.has(t.priority)) error('Повтор норматива ' + t.priority);
    if (![t.resp_minutes_target,t.resolve_minutes_target].every(numeric)) error('Укажите оба норматива числами не меньше нуля');
    norms.add(t.priority);
  }
  const ids = new Map();
  for (const t of tickets) {
    const error = reason => add('tickets.csv',t.__line,reason);
    if (!t.ticket_id) error('ticket_id обязателен');
    if (ids.has(t.ticket_id)) error('Дублируется ticket_id ' + t.ticket_id);
    ids.set(t.ticket_id,t);
    if (!iso(t.created_at)) error('Некорректное время created_at');
    if (t.closed_at && !iso(t.closed_at)) error('Некорректное время closed_at');
    if (timestamp(t.closed_at) < timestamp(t.created_at)) error('closed_at раньше created_at');
    if (!priorities.includes(t.priority)) error('Приоритет должен быть P1, P2 или P3');
    else if (!norms.has(t.priority)) error('Отсутствует норматив для ' + t.priority);
    if (!dict.queues.includes(t.queue)) error(t.queue ? 'Неизвестная очередь ' + t.queue : 'Не заполнено поле queue');
    if (!dict.assignees.includes(t.assignee)) error(t.assignee ? 'Неизвестный исполнитель ' + t.assignee : 'Не заполнено поле assignee');
  }
  for (const p of priorities) if (!norms.has(p)) add('sla_targets.csv',null,'Отсутствует норматив для ' + p);
  const byId = new Map();
  for (const e of events) {
    const error = reason => add('events.csv',e.__line,reason);
    const t = ids.get(e.ticket_id);
    if (!t) error('Не найдена заявка ' + e.ticket_id);
    if (!iso(e.ts)) error('Некорректное время события ts');
    else if (t && timestamp(e.ts) < timestamp(t.created_at)) error('Событие ' + e.event + ' раньше создания ' + e.ticket_id);
    if (!eventsOrder.includes(e.event)) { error('Неизвестное событие ' + e.event); continue; }
    if (!byId.has(e.ticket_id)) byId.set(e.ticket_id,{});
    const group = byId.get(e.ticket_id);
    if (group[e.event]) error('Повтор ' + e.event + ' для ' + e.ticket_id);
    else group[e.event] = e;
  }
  for (const [id,t] of ids) {
    const group = byId.get(id) || {};
    let prev = -Infinity;
    for (const key of eventsOrder) {
      const row = group[key];
      if (!row) {
        if (key !== 'resolved' || t.closed_at) add('tickets.csv',t.__line,'Для ' + id + ' отсутствует ' + key);
        continue;
      }
      const time = timestamp(row.ts);
      if (time < prev) add('events.csv',row.__line,'Нарушена хронология событий для ' + id);
      if (key === 'resolved' && time !== timestamp(t.closed_at)) add('events.csv',row.__line,'resolved не совпадает с closed_at у ' + id);
      prev = time;
    }
  }
  return errors;
}
