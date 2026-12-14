import { useState } from 'react'
import { timeMs } from './data.js'
import { minutes } from './Overview.jsx'

const eventLabels = {
  created: 'Создана',
  assigned: 'Назначена исполнителю',
  first_response: 'Первый ответ',
  resolved: 'Проблема решена',
}
const timeFormat = new Intl.DateTimeFormat('ru-RU', {
  dateStyle: 'short', timeStyle: 'short', timeZone: 'UTC',
})

function TicketCard({ ticket }) {
  const history = [{ event: 'created', ts: ticket.created_at }, ...ticket.history]
  return (
    <article className="panel panel_padded ticket-card" aria-label="Карточка заявки">
      <div className="ticket-card__heading">
        <h2>{ticket.ticket_id}</h2><span className="badge">{ticket.priority}</span>
      </div>
      <dl className="ticket-card__details">
        <div><dt>Очередь</dt><dd>{ticket.queue}</dd></div>
        <div><dt>Исполнитель</dt><dd>{ticket.assignee}</dd></div>
      </dl>
      <h3>История обращения</h3>
      <ol className="timeline">
        {history.map((item) => (
          <li className="timeline__event" key={item.event + item.ts}>
            <time dateTime={item.ts}>{timeFormat.format(timeMs(item.ts))}</time>
            <span>{eventLabels[item.event]}</span>
          </li>
        ))}
      </ol>
      <div className="ticket-card__sla">
        <h3>Проверка SLA</h3>
        <p>Первый ответ</p>
        <strong className={ticket.responseBreach ? 'ticket-card__overdue' : undefined}>
          {minutes(ticket.responseMinutes)} / норма {minutes(ticket.target.resp_minutes_target)}
        </strong>
        <p>Решение</p>
        <strong className={ticket.resolveBreach ? 'ticket-card__overdue' : undefined}>
          {minutes(ticket.resolveMinutes)} / норма {minutes(ticket.target.resolve_minutes_target)}
        </strong>
        <p><span className="badge badge_warning">{ticket.breach}</span></p>
      </div>
    </article>
  )
}

export default function Tickets({ tickets }) {
  const [selectedId, setSelectedId] = useState('')
  const [pageIndex, setPage] = useState(0)
  const pageSize = 8
  const lastPage = Math.max(0, Math.ceil(tickets.length / pageSize) - 1)
  const page = Math.min(pageIndex, lastPage)
  const visible = tickets.slice(page * pageSize, (page + 1) * pageSize)
  const selected = visible.find((ticket) => ticket.ticket_id === selectedId) || visible[0]

  if (!tickets.length) return <p className="panel message" role="status">Нарушений SLA нет</p>

  return (
    <div className="violations">
      <section className="panel panel_padded">
        <div className="violations__heading">
          <h2>Обращения</h2><span>Найдено: {tickets.length}</span>
        </div>
        <div className="table-scroll">
          <table className="report-table">
            <thead>
              <tr><th>Номер</th><th>Приоритет</th><th>Исполнитель</th><th>Ответ</th><th>Решение</th><th>Нарушение</th></tr>
            </thead>
            <tbody>
              {visible.map((ticket) => (
                <tr key={ticket.ticket_id} className={selected === ticket ? 'report-table__row_selected' : ''}>
                  <th scope="row">
                    <button className="ticket-link" onClick={() => setSelectedId(ticket.ticket_id)}
                      aria-pressed={selected === ticket}>{ticket.ticket_id}</button>
                  </th>
                  <td>{ticket.priority}</td><td>{ticket.assignee}</td>
                  <td>{minutes(ticket.responseMinutes)}</td><td>{minutes(ticket.resolveMinutes)}</td>
                  <td><span className="badge badge_warning">{ticket.breach}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {lastPage > 0 && (
          <div className="violations__pages">
            <button className="button" disabled={page === 0} onClick={() => setPage(page - 1)}>Предыдущая</button>
            <span>{page + 1} / {lastPage + 1}</span>
            <button className="button" disabled={page === lastPage} onClick={() => setPage(page + 1)}>Следующая</button>
          </div>
        )}
      </section>
      <TicketCard ticket={selected} />
    </div>
  )
}
