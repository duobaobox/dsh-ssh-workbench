import test from 'node:test'
import assert from 'node:assert/strict'
import { Readable } from 'node:stream'
import { createRoutes, FETCH_ROUTES, connectionRoute } from '../lib/routes.js'
import { SshError } from '../lib/core/errors.js'

const prefix = '/dsh-ssh-workbench'

async function web(handler, method, path, body) {
  const req = Readable.from(body ? [Buffer.from(JSON.stringify(body))] : [])
  req.method = method
  req.url = prefix + path
  const res = { end(text) { this.json = JSON.parse(text) } }
  await handler(req, res)
  return { status: res.statusCode, json: res.json }
}

async function desktop(handler, method, path, body) {
  const descriptor = FETCH_ROUTES.find(entry => entry.path === prefix + path)
  const route = connectionRoute(descriptor, handler)
  const response = await route.fetch(new Request(`http://localhost${route.path}`, { method, body: JSON.stringify(body) }))
  return { status: response.status, json: await response.json() }
}

test('resource edits invalidate shared Web/Desktop directories and publish to the same activity log', async t => {
  let servers = [{ id: 's', name: 'web', host: 'before' }]
  const entries = []
  const closed = []
  const handler = createRoutes({
    loadServers: () => servers,
    saveServers: next => (servers = next),
    runtime: {
      sftpList: server => [server.host],
      closeTransferSessionsForServer: id => closed.push(id),
    },
    activity: { append: entry => entries.push(entry), list: () => entries },
  })
  t.after(handler.dispose)
  const list = { ref: 's', path: '/' }
  assert.deepEqual((await web(handler, 'POST', '/sftp/list', list)).json.result, ['before'])
  assert.equal((await desktop(handler, 'POST', '/sftp/list', list)).json.cached, true)
  const update = await desktop(handler, 'POST', '/server/update', { ref: 'web', patch: { host: 'after' } })
  assert.equal(update.status, 200)
  assert.deepEqual(closed, ['s'])
  assert.deepEqual((await web(handler, 'POST', '/sftp/list', list)).json.result, ['after'])
  assert.equal((await web(handler, 'GET', '/activity')).json.entries[0].kind, 'server-update')
})

test('file errors retain structured SSH evidence across both carriers', async t => {
  const handler = createRoutes({
    loadServers: () => [{ id: 's' }],
    runtime: { sftpRead() { throw new SshError('HOST_KEY_UNKNOWN', 'untrusted', { fingerprint: 'example' }) } },
  })
  t.after(handler.dispose)
  for (const call of [web, desktop]) {
    const { status, json } = await call(handler, 'POST', '/sftp/read', { ref: 's', path: '/log' })
    assert.equal(status, 400)
    assert.equal(json.code, 'HOST_KEY_UNKNOWN')
    assert.equal(json.fingerprint, 'example')
    assert.equal(json.error, 'read "/log" failed: untrusted')
  }
})

test('both carriers reject undeclared methods before invoking resource or activity handlers', async t => {
  let calls = 0
  const handler = createRoutes({ loadServers: () => { calls++; return [] }, activity: { clear: () => calls++ } })
  t.after(handler.dispose)
  for (const call of [web, desktop]) {
    assert.equal((await call(handler, 'GET', '/activity/clear')).status, 404)
    assert.equal((await call(handler, 'POST', '/servers', {})).status, 404)
  }
  assert.equal(calls, 0)
})
