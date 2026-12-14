import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'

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
  for (const name of ['T1', 'T2', 'T04-a']) {
    for (const file of ['tickets', 'events', 'sla_targets']) {
      await get('/api/samples/' + name + '/' + file + '.csv')
    }
  }
  console.log('PASS · главная страница, ресурсы, контрольные CSV и отчёт T1')
} finally {
  server?.close()
  await rm(directory, { recursive: true, force: true })
}
