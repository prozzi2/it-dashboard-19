import { useEffect, useRef, useState } from 'react'
import { sampleFiles, recentImports } from './data.js'

const fileTypes = ['tickets', 'events', 'sla_targets']

export default function Upload({ busy, onImport, onOverview }) {
  const [result, setResult] = useState(null)

  const [history, setHistory] = useState([])
  const [preparing, setPreparing] = useState(false)
  const formRef = useRef(null)
  useEffect(() => {
    let active = true
    recentImports().then(items => { if (active) setHistory(items) }).catch(() => setHistory([]))
    return () => { active = false }
  }, [result])

  async function selectSample(name) {
    setPreparing(true)
    setResult(null)
    try {
      const files = await sampleFiles(name)
      for (const type of fileTypes) {
        const list = new DataTransfer()
        list.items.add(files[type])
        formRef.current.elements[type].files = list.files
      }
      setResult({selected:name})
    } catch {
      setResult({error:{file:'Набор ' + name,line:null,reason:'Выберите файлы вручную из папки data.'}})
    } finally { setPreparing(false) }
  }

  async function submit(event) {
    event.preventDefault()
    const form = event.currentTarget
    const files = {}
    for (const type of fileTypes) files[type] = form.elements[type].files[0]
    setResult(null)
    setResult(await onImport(files))
  }

  return (
    <div className="upload">
      <form ref={formRef} onChange={() => setResult(null)} className="panel panel_padded" onSubmit={submit} onReset={() => setResult(null)}>
        <h2>Импорт CSV</h2>
        <p className="upload__description">Выберите три CSV в кодировке UTF-8. После проверки комплект заменит текущий набор.</p>
        <fieldset className="upload__fields" disabled={busy || preparing}>
          <div className="sample-actions">
            <button type="button" className="button" onClick={() => selectSample('T1')}>Выбрать T1 · 4 заявки</button>
            <button type="button" className="button" onClick={() => selectSample('T2')}>Выбрать T2 · 300 заявок</button>
            <button type="button" className="button" onClick={() => selectSample('T04-a')}>Пример ошибки</button>
          </div>
          {result?.selected && <p className="upload__feedback" role="status">Выбран {result.selected}. Нажмите «Загрузить комплект».</p>}
          <div className="upload__files">
            {fileTypes.map((type) => (
              <label className="field" key={type}>
                <span>{type}.csv</span>
                <input type="file" name={type} accept=".csv,text/csv" />
              </label>
            ))}
          </div>
          <div className="filters__buttons">
            <button className="button button_primary" type="submit">{busy ? 'Проверяем файлы…' : 'Загрузить комплект'}</button>
            <button className="button" type="reset">Очистить выбор</button>
          </div>
        </fieldset>
        {result?.ok && (
          <p className="upload__feedback" role="status">
            {result.duplicate ? 'Этот комплект уже активен. Дубликатов нет.' : 'Комплект загружен. Отчёт обновлён.'}
            <button type="button" className="ticket-link" onClick={onOverview}>Открыть обзор →</button>
          </p>
        )}
        {result?.error && (
          <div className="upload__feedback message message_type_error" role="alert">
            <p><strong>{result.error.file}</strong>{result.error.line !== null && ' · строка ' + result.error.line}</p>
            <p>{result.error.reason.replace(/[.]$/, '')}. Данные не изменены.</p>
          </div>
        )}
      </form>
      {history.length > 0 && <section className="panel panel_padded">
        <h2>Последние загрузки</h2>
        <div className="table-scroll"><table className="report-table">
          <thead><tr><th>Дата и время</th><th>Источник</th><th>Итог</th><th>Заявки или ошибка</th></tr></thead>
          <tbody>{history.map(row => <tr key={row.import_id}>
            <td>{new Date(row.attempted_at).toLocaleString('ru-RU')}</td><td>{row.source}</td>
            <td>{{accepted:'Принят',duplicate:'Повтор',rejected:'Отклонён'}[row.status]}</td>
            <td>{row.counts?.tickets ?? row.errors[0]?.reason}</td>
          </tr>)}</tbody>
        </table></div>
      </section>}
    </div>
  )
}
