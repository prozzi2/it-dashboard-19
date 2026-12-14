import { useEffect, useRef, useState } from 'react'

const weekdays = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']
const monthFormat = new Intl.DateTimeFormat('ru-RU', {
  month: 'long', year: 'numeric', timeZone: 'UTC',
})
const dayFormat = new Intl.DateTimeFormat('ru-RU', {
  dateStyle: 'long', timeZone: 'UTC',
})

function Calendar({ id, label, initialDate, value, onSelect }) {
  const [month, setMonth] = useState(() => new Date(initialDate.slice(0, 7) + '-01T00:00:00Z'))
  const grid = useRef(null)
  const monthIndex = month.getUTCMonth()
  const offset = (month.getUTCDay() + 6) % 7
  const end = new Date(month)
  end.setUTCMonth(monthIndex + 1, 0)
  const lastDay = end.getUTCDate()
  const monthKey = month.toISOString().slice(0, 7)

  useEffect(() => {
    const active = grid.current.querySelector('[aria-pressed="true"], [data-initial="true"]')
    active?.focus()
  }, [])

  function moveMonth(step) {
    const next = new Date(month)
    next.setUTCMonth(monthIndex + step, 1)
    setMonth(next)
  }

  function moveFocus(event) {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key]
    if (!step || !event.target.matches('button')) return
    event.preventDefault()
    const day = Number(event.target.textContent) + step
    grid.current.querySelector(`[data-day="${day}"]`)?.focus()
  }

  return (
    <div className="calendar" id={id} role="dialog" aria-label={label}>
      <div className="calendar__header">
        <button type="button" className="calendar__step" aria-label="Предыдущий месяц" onClick={() => moveMonth(-1)}>‹</button>
        <span className="calendar__month" aria-live="polite">{monthFormat.format(month)}</span>
        <button type="button" className="calendar__step" aria-label="Следующий месяц" onClick={() => moveMonth(1)}>›</button>
      </div>
      <div className="calendar__grid" ref={grid} onKeyDown={moveFocus}>
        {weekdays.map((day) => <span className="calendar__weekday" key={day} aria-hidden="true">{day}</span>)}
        {Array.from({ length: lastDay }, (_, index) => {
          const day = index + 1
          const date = monthKey + '-' + String(day).padStart(2, '0')
          return (
            <button type="button" key={date} className="calendar__day"
              style={day === 1 ? { gridColumnStart: offset + 1 } : undefined}
              aria-label={dayFormat.format(new Date(date))}
              aria-pressed={date === value} data-day={day} data-initial={date === initialDate}
              onClick={() => onSelect(date)}>{day}</button>
          )
        })}
      </div>
      <button type="button" className="calendar__clear" disabled={!value} onClick={() => onSelect('')}>Очистить дату</button>
    </div>
  )
}

export default function DateField({ name, label, value, defaultDate, onChange }) {
  const [open, setOpen] = useState(false)
  const field = useRef(null)
  const trigger = useRef(null)
  const id = 'date-' + name

  useEffect(() => {
    if (!open) return
    function dismiss(event) {
      if (!field.current.contains(event.target)) setOpen(false)
    }
    document.addEventListener('pointerdown', dismiss)
    return () => document.removeEventListener('pointerdown', dismiss)
  }, [open])

  function close() {
    trigger.current.focus()
    setOpen(false)
  }

  function onKeyDown(event) {
    if (open && event.key === 'Escape') {
      event.preventDefault()
      close()
    }
  }

  function onBlur(event) {
    if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false)
  }

  return (
    <div className="field date-field" ref={field} onKeyDown={onKeyDown} onBlur={onBlur}>
      <label htmlFor={id}>{label}</label>
      <div className="date-field__control">
        <input className="date-field__input" id={id} type="date" name={name} value={value}
          onChange={(event) => onChange(event.target.value)} />
        <button type="button" className="date-field__toggle" ref={trigger}
          aria-label={'Календарь · ' + label} aria-haspopup="dialog"
          aria-expanded={open} aria-controls={open ? id + '-calendar' : undefined}
          onClick={() => setOpen(!open)}>
          <span className="date-field__icon" aria-hidden="true" />
        </button>
      </div>
      {open && <Calendar id={id + '-calendar'} label={'Календарь · ' + label}
        initialDate={value || defaultDate} value={value}
        onSelect={(date) => { onChange(date); close() }} />}
    </div>
  )
}
