import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createActivityStore } from '../lib/core/activity.js'
import { createTaskHistory } from '../lib/core/task-history.js'
import { createRemoteShellTool } from '../lib/core/remote-shell-tool.js'
import { createRemoteExecTool } from '../lib/core/remote-exec-tool.js'

function setup(t, includeDetails) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'workbench-tasks-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const file = path.join(dir, 'history.json')
  const activity = createActivityStore({ file, includeDetails })
  const taskHistory = createTaskHistory(activity)
  const servers = Array.from({ length: 8 }, (_, i) => ({ id: 'id-' + i, name: 'web-' + i, host: 'host-' + i, username: 'ops', port: 22, facts: { dialect: 'posix' } }))
  const calls = []
  const runtime = { async exec(server, command) {
    calls.push(server.id)
    if (command.includes('detached')) return { stdout: '__SDH_BG_PID__1234', stderr: '', outcome: 'success', exitCode: 0 }
    if (server.id === 'id-7') throw new Error('lost transport')
    const failed = server.id === 'id-6' && !command.includes('fixed')
    return { stdout: '', stderr: '', outcome: failed ? 'failed' : 'success', exitCode: failed ? 42 : 0 }
  } }
  const deps = { runtime, config: {}, loadInventory: () => servers, taskHistory, recordActivity: taskHistory.finish }
  return { runtime, activity, taskHistory, servers, calls, batch: createRemoteExecTool(deps), shell: createRemoteShellTool(deps), file }
}
const context = { agent: { session: { id: 'session-1' } } }

test('eight targets: one failure, one lost channel, one explicitly linked retry, no duplicated success', async t => {
  const h = setup(t)
  await h.batch.execute({ probe: false, tasks: h.servers.map(server => ({ server: server.id, command: 'echo SECRET_MARK' })) }, context)
  const rows = h.taskHistory.snapshot(h.servers)
  assert.equal(rows.length, 8)
  assert.equal(new Set(rows.map(x => x.taskId)).size, 8)
  assert.equal(new Set(rows.map(x => x.batchId)).size, 1)
  assert.equal(rows.filter(x => x.status === 'success').length, 6)
  const failure = rows.find(x => x.status === 'failed')
  const unknown = rows.find(x => x.status === 'unknown')
  assert.equal(failure.sessionId, 'session-1')
  assert.equal(failure.exitCode, 42)
  assert.match(fs.readFileSync(h.file, 'utf8'), /SECRET_MARK/) // default recording keeps the command
  assert.equal(failure.command, 'echo SECRET_MARK')
  const retry = (row, server = row.serverId) => h.shell.execute({ server, command: 'echo fixed', retryOf: row.taskId }, context)
  await assert.rejects(retry(unknown), /Cannot retry/)
  await assert.rejects(retry(failure, 'id-0'), /Cannot retry/)
  h.servers[6].name = 'renamed'
  await retry(failure)
  const [next] = h.taskHistory.snapshot(h.servers)
  assert.equal(next.retryOf, failure.taskId)
  assert.equal(next.status, 'success')
  assert.equal(h.calls.length, 9)
  h.servers[6].host = 'changed'
  await assert.rejects(retry(failure), /Cannot retry/)
  h.servers[6] = { ...h.servers[6], id: 'replacement', name: 'web-6' }
  assert.equal(h.taskHistory.snapshot(h.servers)[0].available, false)
  assert.equal(h.calls.length, 9)
})

test('restart cannot turn an in-flight call or a detached launch into success', async t => {
  const h = setup(t)
  h.taskHistory.begin({ server: h.servers[0] })
  assert.equal(h.taskHistory.snapshot(h.servers)[0].status, 'running')
  await h.shell.execute({ server: 'id-1', command: 'echo detached', run_in_background: true }, context)
  const [launch, interrupted] = createTaskHistory(h.activity).snapshot(h.servers)
  assert.equal(interrupted.status, 'unknown')
  assert.equal(launch.status, 'started')
  assert.equal(launch.pid, 1234)
  assert.equal(h.activity.clear(), true)
  assert.deepEqual(h.taskHistory.snapshot(h.servers), [])
})
test('the pool starts only dispatched tasks and cancels queued work without SSH', async t => {
  const h = setup(t)
  const controller = new AbortController()
  const events = []
  h.runtime.exec = async server => {
    events.push(server.id)
    const rows = h.taskHistory.snapshot(h.servers).sort((a, b) => a.taskIndex - b.taskIndex)
    const index = events.length - 1
    assert.equal(rows[index].status, 'running')
    assert.ok(rows[index].startedAt >= rows[index].queuedAt)
    assert.equal(rows[index + 1].status, 'queued')
    assert.equal(rows[index + 1].startedAt, undefined)
    assert.equal(rows[index + 1].cwd, '~/repo')
    if (index === 1) controller.abort()
    return { outcome: 'success', exitCode: 0 }
  }
  const tasks = h.servers.slice(0, 3).map(({ id }) => ({
    server: id, command: 'echo test', workdir: 'repo', timeoutMs: 5000,
  }))
  const { text } = await h.batch.execute({ probe: false, concurrency: 1, tasks }, { signal: controller.signal })
  assert.deepEqual(events, ['id-0', 'id-1'])
  assert.match(text, /web-2 cancelled/)
  const rows = h.taskHistory.snapshot(h.servers).sort((a, b) => a.taskIndex - b.taskIndex)
  assert.deepEqual(rows.map(row => row.status), ['success', 'success', 'cancelled'])
  assert.equal(rows[2].startedAt, undefined)
  assert.ok(rows.every(row => row.timeoutMs === 5000 && row.dialect === 'posix' && !row.background))
})

test('a lost channel with a partial PID is unknown for both launch paths', async t => {
  const h = setup(t)
  h.runtime.exec = async () => ({ outcome: 'failed', exitCode: null, stdout: '__SDH_BG_PID__123', stderr: 'lost' })
  const args = { server: 'id-0', command: 'job', workdir: '/srv', run_in_background: true, timeoutMs: 90000 }
  const { text } = await h.batch.execute({ tasks: [args] }, context)
  assert.match(text, /web-0 unknown/)
  await assert.rejects(h.shell.execute(args, context), /lost/)
  const rows = h.taskHistory.snapshot(h.servers)
  assert.deepEqual(rows.map(r => r.timeoutMs), [30000, 90000])
  assert.ok(rows.every(r => r.background && r.cwd === '/srv' && r.status === 'unknown' && r.pid === undefined))
})

test('metadata-only history never stores retry command, cwd or launcher paths', async t => {
  const h = setup(t, () => false)
  h.runtime.exec = async () => ({ outcome: 'success', exitCode: 0, stdout: '__SDH_BG_PID__123\n__SDH_BG_STATUS__/SECRET/status' })
  const args = { server: 'id-0', command: 'echo SECRET', workdir: '/SECRET', run_in_background: true }
  await h.batch.execute({ tasks: [args] }, context)
  await h.shell.execute(args, context)
  const rows = h.taskHistory.snapshot(h.servers)
  assert.equal(rows.length, 2)
  h.taskHistory.updateStatus(rows[0].taskId, { cwd: '/SECRET', command: 'SECRET' })
  assert.doesNotMatch(fs.readFileSync(h.file, 'utf8'), /SECRET/)
  assert.doesNotMatch(JSON.stringify(rows), /SECRET/)
})

test('Windows failure retains its effective retry context', async t => {
  const h = setup(t)
  h.servers[6].facts.dialect = 'windows'
  await h.batch.execute({ tasks: [{ server: 'id-6', command: 'exit 42', workdir: 'C:\\ops', timeoutMs: 7000 }] }, context)
  const [row] = h.taskHistory.snapshot(h.servers)
  assert.equal(row.status, 'failed')
  assert.equal(row.dialect, 'windows')
  assert.equal(row.cwd, 'C:\\ops')
  assert.equal(row.timeoutMs, 7000)
  assert.equal(row.background, false)
})
