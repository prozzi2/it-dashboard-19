import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'

import { matchesReadiness, toUiTicket } from '../src/data.js'

function checkReadiness(report, expected) {
  const tickets = report.tickets.map(toUiTicket)
  for (const [mode, count] of Object.entries(expected)) {
    assert.equal(tickets.filter(t => matchesReadiness(t, mode)).length, count, mode)
  }
}

const directory = await mkdtemp(join(tmpdir(), 'dashboard-start-'))
process.env.DATA_DIR = directory
process.env.SEED_SAMPLE = 'true'
let server
try {
  const { app } = await import('../backend/src/app.js')
  const { initialize } = await import('../backend/src/service.js')
  await initialize()
  server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const base = 'http://127.0.0.1:' + server.address().port
  const get = async path => {
    const response = await fetch(base + path)
    assert.equal(response.status, 200, path)
    return response
  }
  const html = await (await get('/')).text()
  assert.match(html, /ИТ-Дашборд/)
  const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)]
  assert(assets.length >= 2)
  for (const [, path] of assets) await get(path)
  const status = await (await get('/api/status')).json()
  const report = await (await get('/api/report')).json()
  assert.equal(report.dataset_id, status.dataset_id)
  assert.deepEqual(status.counts, { tickets: 4, events: 11, sla_targets: 3 })
  assert.equal(report.summary.breached_tickets, 2)
  checkReadiness(report, { all: 4, open: 1, response: 1, resolution: 2, both: 1, onTime: 1, breached: 2 })
  assert.deepEqual(report.tickets.map(t => toUiTicket(t).tone), ['ok', 'double', 'late', 'open'])
  const body = new FormData()
  for (const name of ['T1', 'T2', 'T04-a']) {
    for (const file of ['tickets', 'events', 'sla_targets']) {
      const response = await get('/api/samples/' + name + '/' + file + '.csv')
      if (name === 'T2') body.append('files', await response.blob(), file + '.csv')
    }
  }
  assert.equal((await fetch(base + '/api/import', { method: 'POST', body })).status, 201)
  checkReadiness(await (await get('/api/report')).json(), {
    all: 300, open: 0, onTime: 141, response: 93, resolution: 105, both: 39, breached: 159,
  })
  const day = await (await get('/api/report?from=2026-10-03&to=2026-10-03')).json()
  checkReadiness(day, { all: 10, onTime: 7, response: 3, resolution: 0 })
  console.log('PASS · сайт, CSV, готовность и цвета заявок T1 и T2, срез 03.10.2026')
} finally {
  server?.close()
  await rm(directory, { recursive: true, force: true })
}
