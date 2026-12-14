# Backend — кейс 19 «Дашборд производительности ИТ-подразделения»

Стартовый backend для роли R4 (API и интеграции). Реализованы `POST /api/import`, `GET /api/report`, `GET /api/status`, а также CSV-экспорт и журнал импортов.

## Требования
- Node.js 20+
- npm

## Запуск локально
```bash
npm install
npm start
```
Сервер: `http://localhost:3000`.

Чтобы при первом запуске загрузить приложенный T2-набор:
```bash
SEED_SAMPLE=true npm start
```
В PowerShell:
```powershell
$env:SEED_SAMPLE="true"; npm start
```

## Импорт трёх CSV
Отправьте `multipart/form-data` с тремя полями-файлами (все поля называются `files`): `tickets.csv`, `events.csv`, `sla_targets.csv`.
```bash
curl -X POST http://localhost:3000/api/import \
  -F "files=@data/sample/tickets.csv" \
  -F "files=@data/sample/events.csv" \
  -F "files=@data/sample/sla_targets.csv"
```

## API
- `POST /api/import` — загрузка трёх CSV; при ошибке HTTP 422 и массив `{file,line,reason}`. Прежний набор сохраняется.
- `GET /api/report` — JSON-отчёт. Фильтры: `from`, `to`, `queue`, `assignee`, `priority`.
- `GET /api/report.csv` — CSV с полями `queue,priority,resp_avg,resolve_avg,breach_rate,load_avg`.
- `GET /api/status` — метаданные последней успешной загрузки и наличие данных.
- `GET /api/import-log` — журнал попыток.

Пример: `GET /api/report?priority=P2&queue=Q02`.

## Проверки
```bash
npm test
npm run check
```

## Преобразование полей CSV → JSON
| CSV | JSON API | Примечание |
|---|---|---|
| `queue` | `queue_id` | переименование при импорте |
| `assignee` | `assignee_id` | переименование при импорте |
| `event` | `event_type` | переименование при импорте |
| `ts` | `event_at` | переименование при импорте |
| `resp_minutes_target` | `response_min` | строка CSV преобразуется в число |
| `resolve_minutes_target` | `resolution_min` | строка CSV преобразуется в число |

## Важные допущения для согласования
1. `breach_rate` в группировке считается как процент закрытых тикетов с хотя бы одним нарушением; два нарушения одного тикета считаются одним.
2. Открытые тикеты входят в среднее время реакции, но не входят в долю SLA.
3. `load_avg` сейчас рассчитывается как число созданных тикетов на активный день выборки в группе. Это временная реализация до точного согласования формулы дневной загрузки с R5/куратором.
4. Очереди и исполнители отображаются по ID, пока не получен фактический словарь.
5. Валидация требует `assigned` и `first_response` для каждой заявки, `resolved` — для закрытой. Если в окончательном T1 есть исключения, правила нужно скорректировать по словарю и таблице тестов.

## Файлы проекта
- `src/` — API, импорт, валидация, расчёт отчёта.
- `tests/` — базовые автоматические тесты.
- `data/sample/` — исходные три CSV из предоставленного набора.
- `docs/ADR-001-tech-stack.md` — черновик ADR для согласования.
