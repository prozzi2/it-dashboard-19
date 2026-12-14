import { useState } from 'react'
import { getReportCsv, priorities, readinessOptions, round } from './data.js'
import DateField from './DateField.jsx'

const priorityLabel = { P1: 'Высокий', P2: 'Средний', P3: 'Низкий' }

export function number(value, suffix = '') {
  return value === null ? '—' : round(value).toLocaleString('ru-RU') + suffix
}

export const minutes = (value) => number(value, ' мин')
const percent = (value) => number(value, ' %')
const dateLabel = (date) => date.split('-').reverse().join('.')

export function Filters({ draft, setDraft, report, busy, onApply, onReset, ticketFilters }) {
  function update(event) {
    setDraft({ ...draft, [event.target.name]: event.target.value })
  }

  const selects = [
    ['queue', 'Очередь', 'Все очереди', report.options.queues],
    ['assignee', 'Исполнитель', 'Все исполнители', report.options.assignees],
    ['priority', 'Приоритет', 'Все приоритеты', priorities],
  ]

  return (
    <form className="panel filters" onSubmit={onApply}>
      <div className={'filters__fields' + (ticketFilters ? ' filters__fields_tickets' : '')}>
        <DateField name="from" label="Создана с" value={draft.from} defaultDate={report.period.from}
          onChange={(from) => setDraft({ ...draft, from })} />
        <DateField name="to" label="Создана по" value={draft.to} defaultDate={report.period.to}
          onChange={(to) => setDraft({ ...draft, to })} />
        {selects.map(([name, label, all, options]) => (
          <div className="field" key={name}>
            <label htmlFor={'filter-' + name}>{label}</label>
            <div className="field__select">
              <select id={'filter-' + name} name={name} value={draft[name]} onChange={update}>
                <option value="">{all}</option>
                {options.map((value) => <option key={value}>{value}</option>)}
              </select>
            </div>
          </div>
        ))}
        {ticketFilters && <>
          <div className="field readiness">
            <label htmlFor="filter-readiness">Готовность</label>
            <div className="field__select">
              <select id="filter-readiness" value={ticketFilters.readiness}
                onChange={event => ticketFilters.setReadiness(event.target.value)}>
                {Object.entries(readinessOptions).map(([key, label]) =>
                  <option key={key} value={key}>{label}</option>)}
              </select>
            </div>
          </div>
          <div className="field ticket-search">
            <label htmlFor="ticket-search">Поиск по номеру</label>
            <input id="ticket-search" type="search" autoComplete="off" placeholder="Например, 021 или TCK-T2-021"
              value={ticketFilters.search} onChange={event => ticketFilters.setSearch(event.target.value)} />
          </div>
        </>}
        <div className="filters__buttons">
          <button className="button button_primary" disabled={busy}>Применить</button>
          <button className="button" type="button" onClick={onReset} disabled={busy}>Сбросить</button>
        </div>
      </div>
      <p className="filters__period">
        Период отчёта: {dateLabel(report.period.from)}–{dateLabel(report.period.to)}
        {selects.map(([name, label]) => report.appliedFilters[name]
          ? <span key={name}> · {label}: {report.appliedFilters[name]}</span>
          : null)}
      </p>
    </form>
  )
}

function KpiCard({ title, value, caption, warning, action }) {
  const className = 'panel kpi-card' + (warning ? ' kpi-card_status_warning' : '')
  const content = <>
    <span className="kpi-card__title">{title}</span>
    <strong className="kpi-card__value">{value}</strong>
    <span className="kpi-card__caption">{caption}</span>
  </>
  if (action) return <button className={className + ' kpi-card_clickable'} onClick={action}>{content}</button>
  return <div className={className}>{content}</div>
}

function Charts({ report }) {
  const maxBreach = Math.max(0, ...report.byQueue.map((row) => row.breachRate ?? 0))
  const maxLoad = Math.max(0, ...report.byAssignee.map((row) => row.loadAvg ?? 0))
  return (
    <div className="overview__charts">
      <section className="panel chart">
        <h2>Нарушения SLA по очередям</h2>
        <p>Доля нарушений и средняя дневная загрузка</p>
        {report.byQueue.map((row) => (
          <div className="chart__row" key={row.name}>
            <span>{row.name}<small className="queue-load">{number(row.loadAvg)} в день</small></span>
            <div className="chart__track" aria-hidden="true">
              <div className={'chart__fill' + (row.breachRate > 0 && row.breachRate === maxBreach ? ' chart__fill_max' : '')}
                style={{ transform: 'scaleX(' + (row.breachRate ?? 0) / 100 + ')' }} />
            </div>
            <strong>{percent(row.breachRate)}</strong>
            <small>{row.breaches} из {row.resolved}</small>
          </div>
        ))}
      </section>
      <section className="panel chart">
        <h2>Загрузка исполнителей</h2>
        <p>Среднее число активных обращений в день</p>
        <div className="chart__columns">
          {report.byAssignee.map((row) => (
            <div className="chart__column" key={row.name}>
              <div className="chart__plot">
                <div className="chart__measure" style={{ '--load': maxLoad ? row.loadAvg / maxLoad : 0 }}>
                  <strong>{number(row.loadAvg)}</strong>
                  <div className="chart__bar" aria-hidden="true" />
                </div>
              </div>
              <span>{row.name}</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}

function PriorityTable({ rows }) {
  return (
    <section className="panel panel_padded">
      <h2>Показатели по приоритетам</h2>
      <div className="table-scroll">
        <table className="report-table">
          <thead>
            <tr>
              <th>Приоритет</th><th>Всего / решены</th><th>Ответ, среднее / медиана</th>
              <th>Решение, среднее / медиана</th><th>Нарушения</th><th>Доля нарушений</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => <tr key={row.name}>
              <th scope="row">{row.name} {priorityLabel[row.name]}</th>
              <td>{row.count} / {row.resolved}</td>
              <td>{minutes(row.responseAvg)} / {minutes(row.responseMedian)}</td>
              <td>{minutes(row.resolveAvg)} / {minutes(row.resolveMedian)}</td>
              <td>{row.breaches}</td><td>{percent(row.breachRate)}</td>
            </tr>)}
          </tbody>
        </table>
      </div>
    </section>
  )
}

export function ExportButton({ report }) {
  const [exportError, setExportError] = useState('')

  async function download() {
    try {
      const blob = await getReportCsv(report)
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = 'sla-report.csv'
      document.body.append(link)
      link.click()
      link.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      setExportError('')
    } catch {
      setExportError('Не удалось подготовить CSV. Попробуйте скачать отчёт ещё раз.')
    }
  }

  const empty = !report.summary.count
  return (
    <div>
      <button className="button button_primary" onClick={download} disabled={empty}
        aria-describedby={empty ? 'export-empty' : undefined}>Экспорт отчёта</button>
      {exportError && <p className="message message_type_error" role="alert">{exportError}</p>}
    </div>
  )
}

export default function Overview({ report, onViolations }) {
  const stats = report.summary
  return (
    <div className="overview">
      <div className="overview__kpis">
        <KpiCard title="Всего обращений" value={stats.count} caption={'Решено ' + stats.resolved + ' · В работе ' + stats.active} />
        <KpiCard title="Среднее время ответа" value={minutes(stats.responseAvg)} caption={'Медиана: ' + minutes(stats.responseMedian)} />
        <KpiCard title="Среднее время решения" value={minutes(stats.resolveAvg)} caption={'Медиана: ' + minutes(stats.resolveMedian)} />
        <KpiCard title="Нарушения сроков SLA" value={percent(stats.breachRate)}
          caption={stats.resolved ? stats.breaches + ' из ' + stats.resolved + ' решённых · Подробнее' : 'Нет решённых заявок'}
          warning={stats.breaches > 0} action={onViolations} />
      </div>
      {stats.count > 0 ? (
        <><Charts report={report} /><PriorityTable rows={report.byPriority} /></>
      ) : <p className="panel message" role="status">{report.id ? 'Нет данных по применённым фильтрам.' : 'Загрузите три CSV или выберите учебный набор в разделе «Загрузка данных».'}</p>}
      <p className="overview__footer" id={!stats.count ? 'export-empty' : undefined}>
        {stats.count ? 'SLA — норматив срока ответа и решения. Доля рассчитана по решённым заявкам.' : 'Экспорт недоступен: выборка пуста.'}
      </p>
    </div>
  )
}
