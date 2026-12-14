export const priorities = ['P1', 'P2', 'P3']
export const emptyFilters = { from: '', to: '', queue: '', assignee: '', priority: '' }

const fileTypes = ['tickets', 'events', 'sla_targets']
export function timeMs(value) {
  return Date.parse(/(?:Z|[+-]\d{2}:?\d{2})$/.test(value) ? value : value + 'Z')
}

function reportQuery(filters) {
  const query = new URLSearchParams()
  if (filters.from) query.set('from', filters.from)
  if (filters.to) query.set('to', filters.to)
  for (const key of ['queue', 'assignee', 'priority']) {
    if (filters[key]) query.set(key, filters[key])
  }
  return query.size ? '?' + query.toString() : ''
}

async function getJson(url) {
  const response = await fetch(url)
  if (!response.ok) throw new Error('API вернул HTTP ' + response.status)
  return response.json()
}

function toUiSummary(row) {
  return {
    count: row.tickets,
    resolved: row.tickets - row.open_tickets,
    active: row.open_tickets,
    responseAvg: row.response_avg,
    responseMedian: row.response_median ?? null,
    resolveAvg: row.resolution_avg,
    resolveMedian: row.resolution_median ?? null,
    breaches: row.breached_tickets ?? 0,
    breachRate: row.breach_rate,
  }
}

function toUiGroups(rows) {
  return rows.map(row => ({
    name: row.name, count: row.count, resolved: row.resolved,
    responseAvg: row.resp_avg, responseMedian: row.resp_median,
    resolveAvg: row.resolve_avg, resolveMedian: row.resolve_median,
    breaches: row.breaches, breachRate: row.breach_rate, loadAvg: row.load_avg,
  })).sort((a,b) => a.name.localeCompare(b.name, 'ru'))
}

export const readinessOptions = {
  all: 'Все заявки',
  open: 'Не решены',
  response: 'Задержка ответа',
  resolution: 'Задержка решения',
  onTime: 'Без задержек',
  both: 'Обе задержки',
  breached: 'Нарушения SLA',
}

export function matchesReadiness(ticket, value) {
  switch (value) {
    case 'open': return ticket.open
    case 'response': return ticket.responseBreach
    case 'resolution': return ticket.resolveBreach
    case 'onTime': return ticket.onTime
    case 'both': return ticket.responseBreach && ticket.resolveBreach
    case 'breached': return ticket.breached
    default: return true
  }
}

export function toUiTicket(ticket) {
  const delays = Number(ticket.response_breach) + Number(ticket.resolution_breach)
  const open = !ticket.closed_at
  const reason = delays === 2 ? 'Оба срока' : ticket.response_breach ? 'Ответ' : 'Решение'
  return {
    ticket_id: ticket.ticket_id,
    created_at: ticket.created_at,
    priority: ticket.priority,
    queue: ticket.queue_id,
    assignee: ticket.assignee_id,
    open,
    onTime: !open && delays === 0,
    breached: ticket.breach === true,
    tone: delays === 2 ? 'double' : delays === 1 ? 'late' : open ? 'open' : 'ok',
    statusLabel: open ? (delays ? 'Не решена · ответ' : 'Не решена') : delays ? reason : 'В срок',
    history: ticket.events.map((event) => ({ event: event.event_type, ts: event.event_at }))
      .sort((a, b) => timeMs(a.ts) - timeMs(b.ts)),
    responseMinutes: ticket.response_min,
    resolveMinutes: ticket.resolution_min,
    target: {
      resp_minutes_target: ticket.response_target_min,
      resolve_minutes_target: ticket.resolution_target_min,
    },
    responseBreach: ticket.response_breach,
    resolveBreach: ticket.resolution_breach,
  }
}

export async function getReport(filters = emptyFilters) {
  const query = reportQuery(filters)
  const report = await getJson('/api/report' + query)
  return {
    id: report.dataset_id,
    period: report.period,
    appliedFilters: { ...filters },
    summary: toUiSummary(report.summary),
    byPriority: toUiGroups(report.charts.by_priority),
    byQueue: toUiGroups(report.charts.by_queue).sort((a,b) => (b.breachRate ?? -1) - (a.breachRate ?? -1)),
    byAssignee: toUiGroups(report.charts.by_assignee),
    tickets: report.tickets.map(toUiTicket),
    options: report.options,
  }
}

export async function sampleFiles(name) {
  const entries = await Promise.all(fileTypes.map(async type => {
    const file = type + '.csv'
    const response = await fetch('/api/samples/' + name + '/' + file)
    if (!response.ok) throw new Error('Нет файла ' + file)
    return [type, new File([await response.blob()], file, { type: 'text/csv' })]
  }))
  return Object.fromEntries(entries)
}

export async function recentImports() {
  const result = await getJson('/api/import-log')
  return result.attempts.slice(-5).reverse()
}

export async function getStatus() {
  const status = await getJson('/api/status')
  return {
    hasData: status.has_data,
    tickets: status.counts?.tickets ?? 0,
    events: status.counts?.events ?? 0,
    targets: status.counts?.sla_targets ?? 0,
    source: status.source || (status.has_data ? 'Данные сервера' : 'Нет загруженных данных'),
    importedAt: status.imported_at,
  }
}

export async function importFiles(files) {
  const data = new FormData()
  const filenames = new Map()
  for (const type of fileTypes) {
    const file = files[type]
    if (!file) continue
    // Сервер определяет назначение CSV по имени в multipart.
    const name = type + '.csv'
    data.append('files', file, name)
    filenames.set(name, file.name)
  }
  try {
    const response = await fetch('/api/import', { method: 'POST', body: data })
    const result = await response.json()
    if (response.ok) return { ok: true, duplicate: result.duplicate === true }
    const issue = result.errors?.[0]
    return { ok: false, error: {
      file: filenames.get(issue?.file) || issue?.file || 'Комплект CSV',
      line: issue?.line ?? null,
      reason: issue?.reason || result.error?.message || 'Сервер отклонил загрузку.',
    } }
  } catch {
    return { ok: false, error: {
      file: 'Комплект CSV',
      line: null,
      reason: 'Не удалось получить ответ от сервера. Проверьте подключение и повторите загрузку.',
    } }
  }
}

export const round = (value) => Math.round(value * 10) / 10

export async function getReportCsv(report) {
  const query = new URLSearchParams(reportQuery(report.appliedFilters))
  query.set('dataset_id', report.id)
  const response = await fetch('/api/report.csv?' + query)
  if (!response.ok || response.status === 204) throw new Error('Сервер не вернул CSV.')
  return response.blob()
}
