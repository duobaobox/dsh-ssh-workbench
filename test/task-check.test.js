import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { Readable } from 'node:stream'
import { createRoutes } from '../lib/routes.js'
import { createActivityStore } from '../lib/core/activity.js'
import { createTaskHistory } from '../lib/core/task-history.js'

async function setup(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'task-check-'))
  const store = createActivityStore({ file: path.join(dir, 'activity.json') })
  const history = createTaskHistory(store)
  const server = { id: 's1', name: 'web', host: 'host', port: 22, username: 'ops', enabled: true }
  const state = { content: 'exit 0\n', fail: false, calls: 0 }
  const runtime = { async sftpRead(target, statusPath, options) {
    state.calls += 1
    assert.equal(target.id, 's1')
    assert.equal(statusPath, '/tmp/task.status')
    assert.equal(options.maxBytes, 512)
    if (state.fail) throw new Error('disconnected')
    return { path: statusPath, content: state.content, truncated: false }
  } }
  const handler = createRoutes({ loadServers: () => [server], saveServers: () => [], runtime, taskHistory: history, activity: store,
    prefs: { load: () => ({ sidebar: true }), save: p => p }, publicConfig: () => ({ hostKeyMode: 'strict' }), categories: { load: () => ({ categories: [], tabs: [] }), save: x => x },
    targets: { get: () => ({}) }, knownHosts: {}, terminals: {}, secrets: {} })
  t.after(() => fs.rm(dir, { recursive: true, force: true }))
  const task = history.begin({ server, background: true })
  history.finish({ ...task, status: 'started', pid: 99, statusPath: '/tmp/task.status' })
  return { store, history, server, runtime, state, handler, task }
}
async function check(handler) {
  const r = Readable.from([Buffer.from('{}')]); r.method = 'POST'; r.url = '/dsh-ssh-workbench/tasks/check'; r.headers = {}
  const res = { statusCode: 0, headers: {}, body: '', setHeader(k, v) { this.headers[k] = v }, end(v) { this.body = v ?? '' } }
  await handler(r, res)
  return { status: res.statusCode, json: JSON.parse(res.body) }
}

test('manual background check only trusts an explicit exit marker', async t => {
  const started = await setup(t)
  started.state.content = 'started /tmp/out.log\n'
  const startedOnly = (await check(started.handler)).json.entries[0]
  assert.equal(startedOnly.status, 'unknown')
  assert.equal(typeof startedOnly.verifiedAt, 'string')

  const success = await setup(t)
  const ok = (await check(success.handler)).json.entries[0]
  assert.equal(ok.status, 'success')
  assert.equal(ok.exitCode, 0)

  const failure = await setup(t)
  failure.state.content = 'exit 7\n'
  const failed = (await check(failure.handler)).json.entries[0]
  assert.equal(failed.status, 'failed')
  assert.equal(failed.exitCode, 7)

  const offline = await setup(t)
  offline.state.fail = true
  assert.equal((await check(offline.handler)).json.entries[0].status, 'unknown')
})

test('a background row without status evidence stays unknown after checking', async t => {
  const h = await setup(t)
  h.store.clear()
  const task = h.history.begin({ server: h.server, background: true })
  h.history.finish({ ...task, status: 'started', pid: 12 })
  const result = await check(h.handler)
  assert.equal(result.status, 200)
  assert.equal(result.json.entries[0].status, 'unknown')
  assert.equal(result.json.checked, 1)
})

test('a renamed or removed resource is not silently verified', async t => {
  const h = await setup(t)
  const replacement = { ...h.server, host: 'other-host' }
  // The handler's inventory is a closure; mutate the same server record instead.
  h.server.host = replacement.host
  const before = h.state.calls
  const result = await check(h.handler)
  assert.equal(result.status, 200)
  assert.equal(result.json.checked, 0)
  assert.equal(h.state.calls, before)
})
