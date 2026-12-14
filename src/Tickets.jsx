import { useState } from 'react'
import { matchesReadiness, timeMs } from './data.js'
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

function Status({ ticket }) {
  return <span className={'badge ticket-status tone-' + ticket.tone}>{ticket.statusLabel}</span>
}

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
        <strong className={ticket.responseBreach ? 'ticket-card__overdue' : 'ticket-card__ok'}>
          {minutes(ticket.responseMinutes)} / норма {minutes(ticket.target.resp_minutes_target)}
        </strong>
        <p>Решение</p>
        {ticket.open
          ? <strong>В работе / норма {minutes(ticket.target.resolve_minutes_target)}</strong>
          : <strong className={ticket.resolveBreach ? 'ticket-card__overdue' : 'ticket-card__ok'}>
              {minutes(ticket.resolveMinutes)} / норма {minutes(ticket.target.resolve_minutes_target)}
            </strong>}
        <p><Status ticket={ticket} /></p>
      </div>
    </article>
  )
}

export default function Tickets({ tickets, readiness, search }) {
  const [selectedId, setSelectedId] = useState('')
  const query = search.trim().toLowerCase()
  const rows = tickets.filter(ticket => matchesReadiness(ticket, readiness)
    && ticket.ticket_id.toLowerCase().includes(query))
  const selected = rows.find(ticket => ticket.ticket_id === selectedId) ?? rows[0]

  return (
    <div className="tickets">
      <section className="panel ticket-list" aria-label="Список заявок">
        <div className="ticket-list__heading">
          <h2>Обращения</h2>
          <span role="status">Найдено: {rows.length} из {tickets.length}</span>
        </div>
        {!rows.length ? (
          <p className="message">{tickets.length
            ? 'Нет совпадений. Измените готовность или номер заявки.'
            : 'Нет заявок по выбранным фильтрам.'}</p>
        ) : (
          <div className="ticket-list__scroll" tabIndex={0} role="region" aria-label="Таблица заявок">
            <table className="report-table">
              <thead>
                <tr><th>Номер</th><th>Приоритет</th><th>Исполнитель</th><th>Ответ</th><th>Решение</th><th>Статус SLA</th></tr>
              </thead>
              <tbody>
                {rows.map(ticket => (
                  <tr key={ticket.ticket_id} className={'tone-' + ticket.tone}
                    aria-selected={selected === ticket} onClick={() => setSelectedId(ticket.ticket_id)}>
                    <th scope="row">
                      <button className="ticket-link" aria-pressed={selected === ticket}>{ticket.ticket_id}</button>
                    </th>
                    <td>{ticket.priority}</td><td>{ticket.assignee}</td>
                    <td className={ticket.responseBreach ? 'ticket-card__overdue' : 'ticket-card__ok'}>
                      {minutes(ticket.responseMinutes)}
                    </td>
                    <td className={ticket.open ? '' : ticket.resolveBreach ? 'ticket-card__overdue' : 'ticket-card__ok'}>
                      {minutes(ticket.resolveMinutes)}
                    </td>
                    <td><Status ticket={ticket} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {selected && <TicketCard ticket={selected} />}
    </div>
  )
}
