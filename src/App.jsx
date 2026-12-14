import { lazy, Suspense, useEffect, useState } from 'react'
import { emptyFilters, getReport, getStatus, importFiles } from './data.js'
import Overview, { ExportButton, Filters } from './Overview.jsx'

const Tickets = lazy(() => import('./Tickets.jsx'))
const Upload = lazy(() => import('./Upload.jsx'))

const pages = { overview: 'Обзор', tickets: 'Заявки', upload: 'Загрузка данных' }

export default function App() {
  const [page, setPage] = useState('overview')
  const [readiness, setReadiness] = useState('all')
  const [search, setSearch] = useState('')
  const [draft, setDraft] = useState(emptyFilters)
  const [report, setReport] = useState(null)
  const [status, setStatus] = useState(null)
  const [busy, setBusy] = useState(true)
  const [importing, setImporting] = useState(false)
  const [error, setError] = useState('')

  async function loadReport(filters) {
    setBusy(true)
    setError('')
    try {
      const [nextReport, nextStatus] = await Promise.all([getReport(filters), getStatus()])
      setReport(nextReport)
      setStatus(nextStatus)
    } catch {
      setError('Не удалось получить отчёт. Повторите попытку.')
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    loadReport(emptyFilters)
  }, [])

  function applyFilters(event) {
    event.preventDefault()
    if (draft.from && draft.to && draft.from > draft.to) {
      setError('Дата начала периода должна быть раньше даты окончания или совпадать с ней.')
      return
    }
    loadReport(draft)
  }

  function showTickets(mode) {
    setReadiness(mode)
    setSearch('')
    setPage('tickets')
  }

  function resetFilters() {
    setReadiness('all')
    setSearch('')
    setDraft(emptyFilters)
    return loadReport(emptyFilters)
  }

  async function upload(files) {
    setImporting(true)
    try {
      const result = await importFiles(files)
      if (result.ok) await resetFilters()
      return result
    } finally {
      setImporting(false)
    }
  }

  const title = {
    overview: 'Работа ИТ-поддержки',
    tickets: 'Заявки',
    upload: 'Загрузка данных',
  }[page]

  return (
    <div className="dashboard">
      <header className="topbar">
        <button className="brand" onClick={() => setPage('overview')} disabled={importing}>
          <span className="brand__mark" aria-hidden="true">IT</span>
          ИТ-Дашборд
        </button>
        <span className="topbar__source">{status?.hasData ? status.source : 'ИТ-поддержка'}</span>
      </header>

      <aside className="sidebar">
        <nav className="sidebar__nav" aria-label="Разделы">
          {Object.entries(pages).map(([id, label]) => (
            <button key={id} className={'sidebar__link' + (page === id ? ' sidebar__link_active' : '')}
              onClick={() => id === 'tickets' ? showTickets('all') : setPage(id)} disabled={importing} aria-current={page === id ? 'page' : undefined}>
              {label}
            </button>
          ))}
        </nav>
        {status && <Source status={status} />}
      </aside>

      <main className="dashboard__main">
        <div className="page-heading">
          <div>
            <h1>{title}</h1>
            {page === 'overview' && <p>Скорость обработки обращений и распределение нагрузки</p>}
            {page === 'tickets' && <p>Сроки ответа и решения по каждому обращению</p>}
          </div>
          {page === 'overview' && (
            <div className="page-heading__actions">
              <button className="button" onClick={() => setPage('upload')}>Загрузить CSV</button>
              {report && <ExportButton report={report} />}
            </div>
          )}
          {page === 'tickets' && (
            <button className="button" onClick={() => setPage('overview')}>Назад в обзор</button>
          )}
        </div>

        {page !== 'upload' && report && (
          <Filters draft={draft} setDraft={setDraft} report={report} busy={busy}
            ticketFilters={page === 'tickets' ? { readiness, setReadiness, search, setSearch } : null}
            onApply={applyFilters} onReset={resetFilters} />
        )}
        {error && page !== 'upload' && <p className="message message_type_error" role="alert">{error}</p>}
        {!report && busy && <p role="status">Загружаем отчёт…</p>}
        {!report && error && <button className="button" onClick={resetFilters}>Повторить</button>}
        {page === 'overview' && report && <Overview report={report} onViolations={() => showTickets('breached')} />}
        <Suspense fallback={<p role="status">Открываем раздел…</p>}>
          {page === 'tickets' && report && <Tickets tickets={report.tickets} readiness={readiness} search={search}
            key={JSON.stringify([report.id, report.appliedFilters, readiness, search])} />}
          {page === 'upload' && <Upload busy={busy || importing} onImport={upload}
            onOverview={() => setPage('overview')} />}
        </Suspense>
      </main>
    </div>
  )
}

function Source({ status }) {
  return (
    <div className="source">
      <p className="source__label">Источник данных</p>
      <strong>{status.source}</strong>
      <p>{status.importedAt
        ? 'Загружено ' + new Date(status.importedAt).toLocaleString('ru-RU')
        : status.hasData ? 'Дата загрузки неизвестна' : 'Импорт ещё не выполнен'}</p>
      <p className="counts"><span>Заявки — {status.tickets}</span><span>События — {status.events}</span><span>Нормативы — {status.targets}</span></p>
    </div>
  )
}
