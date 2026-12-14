import { parse } from 'csv-parse/sync';

const aliases = {
  'tickets.csv': { queue_id:'queue', assignee_id:'assignee' },
  'events.csv': { event_type:'event', event_at:'ts' },
  'sla_targets.csv': { response_min:'resp_minutes_target', resolution_min:'resolve_minutes_target' }
};

export function parseCsv(buffer, file, expected) {
  let text;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(buffer); }
  catch { throw issue(file, null, 'Файл должен быть в кодировке UTF-8'); }
  let rows;
  try {
    rows = parse(text, { trim:true, skip_empty_lines:true, bom:true, info:true });
  } catch (e) {
    throw issue(file, e.lines || null, 'Некорректная строка CSV. Проверьте разделители и кавычки.');
  }
  if (!rows.length) throw issue(file, 1, 'Файл пуст');
  const headers = rows.shift().record.map(k => Object.hasOwn(aliases[file], k) ? aliases[file][k] : k);
  const missing = expected.filter(k => !headers.includes(k));
  const extra = headers.filter(k => !expected.includes(k));
  if (new Set(headers).size !== headers.length) throw issue(file, 1, 'Повтор столбца');
  if (missing.length || extra.length) throw issue(file, 1, [
    missing.length && 'Нет столбцов ' + missing.join(', '),
    extra.length && 'Лишние столбцы ' + extra.join(', ')
  ].filter(Boolean).join('. '));
  if (!rows.length) throw issue(file, 1, 'Файл не содержит строк данных');
  return rows.map(({record,info}) => ({
    ...Object.fromEntries(headers.map((h,i) => [h,record[i]])), __line:info.lines
  }));
}

function issue(file, line, reason) {
  const error = new Error(reason);
  error.validationIssue = { file, line, reason };
  return error;
}
