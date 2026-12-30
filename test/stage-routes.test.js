import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { Readable } from 'node:stream'
import { createRoutes } from '../lib/routes.js'
import { createLocalFs } from '../lib/core/localfs.js'

function req(method, body) {
  const r = Readable.from([Buffer.from(JSON.stringify(body))])
  r.method = method; r.url = '/dsh-ssh-workbench/sftp/stage'; r.headers = {}
  return r
}
async function post(handler, route, body) {
  const res = { statusCode: 0, headers: {}, body: '', setHeader(k, v) { this.headers[k] = v }, end(v) { this.body = v ?? '' } }
  const r = Readable.from([Buffer.from(JSON.stringify(body))])
  r.method = 'POST'; r.url = '/dsh-ssh-workbench' + route; r.headers = {}
  await handler(r, res)
  return { status: res.statusCode, json: JSON.parse(res.body) }
}
async function fixture(t) {
  const events = []
  const a = await fs.mkdtemp(path.join(os.tmpdir(), 'stage-route-a-'))
  const b = await fs.mkdtemp(path.join(os.tmpdir(), 'stage-route-b-'))
  const prefs = { sidebar: true, remoteFileWrite: false, logMetadataOnly: false }
  const handler = createRoutes({
    loadServers: () => [], saveServers: () => [], runtime: {},
    localfs: createLocalFs({ getRoot: () => a }),
    getSessionCwd: id => id === 'alice' ? a : b,
    prefs: { load: () => prefs, save: patch => Object.assign(prefs, patch) },
    publicConfig: () => ({ hostKeyMode: 'strict' }),
    targets: { get: () => ({}) },
    knownHosts: { save: () => {}, trust: () => {} },
    activity: { append: entry => events.push(entry), list: () => [], clear: () => true },
    categories: { load: () => ({ categories: [], tabs: [] }), save: x => x },
    terminals: {}, secrets: {}
  })
  t.after(async () => { await handler.dispose?.(); await fs.rm(a, { recursive: true, force: true }); await fs.rm(b, { recursive: true, force: true }) })
  return { a, b, events, post: (route, body) => post(handler, route, body) }
}

test('stage routes upload, checkpoint, commit and verify with quota-free local files', async t => {
  const h = await fixture(t)
  const targetPath = path.join(h.a, 'route.txt')
  const created = await h.post('/sftp/stage', { ref: '__local__', session: 'alice', action: 'create', targetPath, size: 5 })
  assert.equal(created.status, 200)
  const { session, stage } = created.json.result
  const chunk = await h.post('/sftp/write-chunk', { session, offset: 0, contentBase64: Buffer.from('hello').toString('base64') })
  assert.equal(chunk.status, 200)
  assert.equal(chunk.json.result.bytes, 5)
  assert.equal((await h.post('/sftp/close-write', { session })).status, 200)
  assert.equal(h.events.filter(e => e.kind === 'file-write').length, 0)
  const checkpoint = await h.post('/sftp/stage', { ref: '__local__', session: 'alice', action: 'checkpoint', stage })
  assert.equal(checkpoint.json.result.part.size, 5)
  const committed = await h.post('/sftp/stage', { ref: '__local__', session: 'alice', action: 'commit', stage: checkpoint.json.result })
  assert.equal(committed.status, 200)
  assert.equal(committed.json.result.committed, true)
  assert.deepEqual(h.events.filter(e => e.kind === 'file-write').map(e => e.summary), [targetPath])
  assert.equal(await fs.readFile(targetPath, 'utf8'), 'hello')
})

test('closing and discarding a resumed part never logs a completed write', async t => {
  const h = await fixture(t)
  const targetPath = path.join(h.a, 'resume.txt')
  const stage = async body => (await h.post('/sftp/stage', { ref: '__local__', session: 'alice', ...body })).json.result
  const created = await stage({ action: 'create', targetPath, size: 2 })
  await h.post('/sftp/write-chunk', { session: created.session, offset: 0, contentBase64: 'YQ==' })
  assert.equal((await h.post('/sftp/close-write', { session: created.session })).status, 200)
  const checkpoint = await stage({ action: 'checkpoint', stage: created.stage })
  const resumed = await stage({ action: 'resume', stage: checkpoint, offset: 1 })
  assert.equal((await h.post('/sftp/close-write', { session: resumed.session })).status, 200)
  assert.equal((await stage({ action: 'discard', stage: resumed.stage })).removed, true)
  assert.equal(h.events.some(e => e.kind === 'file-write'), false)
})

test('workspace B cannot resume or commit workspace A stage', async t => {
  const h = await fixture(t)
  const targetPath = path.join(h.a, 'private.txt')
  const created = await h.post('/sftp/stage', { ref: '__local__', session: 'alice', action: 'create', targetPath, size: 3 })
  const { session, stage } = created.json.result
  await h.post('/sftp/write-chunk', { session, offset: 0, contentBase64: Buffer.from('abc').toString('base64') })
  await h.post('/sftp/close-write', { session })
  const crossed = await h.post('/sftp/stage', { ref: '__local__', session: 'bob', action: 'commit', stage })
  assert.notEqual(crossed.status, 200)
  assert.equal(crossed.json.ok, false)
  await assert.rejects(fs.stat(targetPath), /ENOENT/)
})

test('local session and transfer handle stay distinct in chunk requests', async t => {
  const h = await fixture(t)
  const targetPath = path.join(h.a, 'overlap.txt')
  // Route behavior used by the client wrapper: transfer requests carry the
  // transfer handle as session and must not be rewritten to alice/bob.
  assert.equal(targetPath.startsWith(h.a), true)
  const created = await h.post('/sftp/stage', { ref: '__local__', session: 'alice', action: 'create', targetPath, size: 2 })
  const { session, stage } = created.json.result
  assert.notEqual(session, 'alice')
  assert.equal((await h.post('/sftp/write-chunk', { session, offset: 0, contentBase64: Buffer.from('ok').toString('base64') })).status, 200)
  assert.equal((await h.post('/sftp/close-write', { session })).status, 200)
  const cp = await h.post('/sftp/stage', { ref: '__local__', session: 'alice', action: 'checkpoint', stage })
  const done = await h.post('/sftp/stage', { ref: '__local__', session: 'alice', action: 'commit', stage: cp.json.result })
  assert.equal(done.status, 200)
  assert.equal(await fs.readFile(targetPath, 'utf8'), 'ok')
})
