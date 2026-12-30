import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { createActivityStore, describeResultOutcome, MAX_ACTIVITY_ENTRIES } from '../lib/core/activity.js'

function tempFile() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-ssh-workbench-activity-'))
  return path.join(dir, 'activity.json')
}

test('activity store appends newest-first and lists a bounded page', () => {
  const file = tempFile()
  const store = createActivityStore({ file, includeDetails: () => false })
  store.append({ kind: 'exec', server: 'web-1', summary: 'uptime', outcome: 'success' })
  store.append({ kind: 'exec', servers: ['web-1', 'web-2'], summary: 'df -h', outcome: '2/2 ok' })

  const rows = store.list()
  assert.equal(rows.length, 2)
  assert.equal(rows[0].kind, 'exec')
  assert.deepEqual(rows[0].servers, ['web-1', 'web-2'])
  assert.equal(rows[1].kind, 'exec')
  assert.equal(rows[1].server, 'web-1')
  assert.match(rows[1].at, /^\d{4}-\d{2}-\d{2}T/)

  const page = store.list(1)
  assert.equal(page.length, 1)
  assert.equal(page[0].kind, 'exec')

  // Entries are persisted in the private JSON file.
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'))
  assert.equal(raw.length, 2)
})

test('activity store persists session and duration used by the target dock', () => {
  const file = tempFile()
  const store = createActivityStore({ file, includeDetails: () => true })
  const first = store.append({ kind: 'exec', server: 'web-1', outcome: 'success', sessionId: 's1', durationMs: 12.6 })
  assert.equal(first.sessionId, 's1')
  assert.equal(first.durationMs, 13)
  const longCommand = 'echo ' + 'x'.repeat(400)
  const withCommand = store.append({ kind: 'exec', server: 'web-1', outcome: 'success', command: longCommand, summary: longCommand.slice(0, 200) })
  assert.equal(withCommand.command, longCommand)
  assert.equal(store.list(1)[0].command, longCommand)

  // Missing/empty/invalid values are omitted rather than written as junk.
  const second = store.append({ kind: 'exec', server: 'web-1', outcome: 'success', sessionId: '', durationMs: -1 })
  assert.equal('sessionId' in second, false)
  assert.equal('durationMs' in second, false)

  const persisted = JSON.parse(fs.readFileSync(file, 'utf8'))
  assert.equal(persisted[1].command, longCommand)
  assert.equal(persisted[2].sessionId, 's1')
  assert.equal(persisted[2].durationMs, 13)
  assert.equal('sessionId' in persisted[0], false)
})

test('minimal log omits sensitive fields at rest and filters old rows without destroying them', () => {
  const file = tempFile()
  const sample = { kind: 'exec', server: 'db', command: 'echo SECRET_MARK', summary: 'SECRET_MARK', outcome: 'failed (SECRET_MARK)' }
  const store = createActivityStore({ file, includeDetails: () => false })
  assert.equal(store.append(sample).outcome, 'failed')
  assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /SECRET_MARK/)
  const full = createActivityStore({ file, includeDetails: () => true })
  full.append(sample)
  assert.doesNotMatch(JSON.stringify(store.list()), /SECRET_MARK/)
  assert.equal(full.list()[0].command, sample.command)
  assert.equal(store.clear(), true)
  assert.deepEqual(full.list(), [])
})

test('activity store caps entries and tolerates a corrupt file', () => {
  const file = tempFile()
  const store = createActivityStore({ file, maxEntries: 3 })
  for (let index = 0; index < 6; index += 1) {
    store.append({ kind: 'exec', server: `web-${index}`, outcome: 'success' })
  }
  const rows = store.list(10)
  assert.equal(rows.length, 3)
  assert.equal(rows[0].server, 'web-5')
  assert.equal(rows[2].server, 'web-3')

  fs.writeFileSync(file, '{ not json')
  assert.deepEqual(store.list(), [])
  store.append({ kind: 'test', server: 'web-1', outcome: 'ok' })
  assert.equal(store.list().length, 1)
  assert.equal(MAX_ACTIVITY_ENTRIES, 200)
  assert.equal(store.clear(), true)
  assert.deepEqual(store.list(), [])
})

test('details are recorded by default; metadata-only is an explicit opt-out on new and existing rows', () => {
  const file = tempFile()
  const prefs = { logMetadataOnly: false }
  const store = createActivityStore({ file, includeDetails: () => !prefs.logMetadataOnly })
  const taskId = 'task-1'
  store.append({ kind: 'exec', server: 'web-1', taskId, batchId: 'b1', serverId: 's1', status: 'failed', outcome: 'exit 9', command: 'echo SECRET', summary: 'SECRET', cwd: '/srv', error: 'SECRET' })
  let row = store.list(1)[0]
  assert.equal(row.taskId, taskId)
  assert.equal(row.status, 'failed')
  assert.equal(row.outcome, 'exit 9')
  assert.equal(row.command, 'echo SECRET')
  assert.equal(row.cwd, '/srv')
  assert.equal('error' in row, false)
  prefs.logMetadataOnly = true
  store.append({ kind: 'exec', server: 'web-1', command: 'echo OPT_OUT', summary: 'OPT_OUT', cwd: '/private', outcome: 'success' })
  const hidden = store.list(2)
  assert.equal(hidden.some(item => item.command || item.error || item.summary || item.cwd), false)
  assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /OPT_OUT/)
  assert.match(fs.readFileSync(file, 'utf8'), /SECRET/) // older detail is hidden, not deleted
  prefs.logMetadataOnly = false
  assert.equal(store.list(2).some(item => item.command), true)
})

test('activity outcome distinguishes command exit codes from transport failures', () => {
  assert.equal(describeResultOutcome({ outcome: 'success', exitCode: 0 }), 'success')
  assert.equal(describeResultOutcome({ outcome: 'failed', exitCode: 1, errorCode: 'EXEC_FAILED' }), 'exit 1')
  assert.equal(describeResultOutcome({ outcome: 'failed', exitCode: 127, errorCode: 'COMMAND_NOT_FOUND' }), 'exit 127 (COMMAND_NOT_FOUND)')
  assert.equal(describeResultOutcome({ outcome: 'failed', exitCode: null, errorCode: 'CONNECT_TIMEOUT' }), 'failed (CONNECT_TIMEOUT)')
  assert.equal(describeResultOutcome({ outcome: 'timeout', exitCode: null, errorCode: 'TIMEOUT' }), 'timeout (TIMEOUT)')
  assert.equal(describeResultOutcome({ outcome: 'cancelled', exitCode: null, errorCode: 'CANCELLED' }), 'cancelled (CANCELLED)')
  assert.equal(describeResultOutcome({ outcome: 'failed' }), 'failed')
  assert.equal(describeResultOutcome(undefined), 'unknown')
})
