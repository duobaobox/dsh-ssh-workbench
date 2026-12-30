import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'

const source = fs.readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8')
const helpers = source.slice(source.indexOf('function createTransferStore('), source.indexOf('function filesNewTransferRecord('))
const { createTransferStore, takeUploadSelection } = vm.runInNewContext(helpers + '\n;({ createTransferStore, takeUploadSelection })', { window: {}, FILES_TRANSFER_STORAGE_KEY: 'test', FILES_TRANSFER_LIMIT: 100 })

test('upload picker intents are per panel, single-use and bound to the initial destination', () => {
  const target = { server: 'alpha', resourceId: 'a', dir: '/srv', session: 's' }
  const other = { current: { ...target, server: 'beta' } }
  for (const key of Object.keys(target)) {
    const intent = { current: { ...target } }
    assert.equal(takeUploadSelection(intent, { ...target, [key]: 'changed' }), null)
    assert.equal(takeUploadSelection(intent, target), null)
  }
  const resume = { id: 'paused' }
  const intent = { current: { ...target, resume } }
  assert.equal(takeUploadSelection(intent, target).resume, resume)
  assert.equal(other.current.server, 'beta')
  assert.ok(!source.includes("document.getElementById('dsh-ssh-workbench-files-upload')"))
})

test('multiple panels share patches, preserve checkpoints, clear only completed and unsubscribe', async () => {
  const disk = new Map()
  let pending = Promise.resolve()
  const host = { localStorage: { getItem: k => disk.get(k), setItem: (k,v) => disk.set(k,v) },
    navigator: { locks: { request: (_, fn) => (pending = pending.then(fn)) } } }
  const store = createTransferStore(host, 'history', 1)
  const secondWindow = createTransferStore(host, 'history', 1)
  let a, b
  const off = store.subscribe(rows => { a = rows })
  store.subscribe(rows => { b = rows })
  await Promise.all([store.add({ id: 'partial', stage: {} }), secondWindow.add({ id: 'done', status: 'completed' })])
  await store.patch('partial', { bytes: 42 })
  assert.equal(a, b)
  assert.equal(b.length, 2)
  off()
  await store.clearCompleted()
  assert.equal(a.length, 2)
  assert.equal(b.length, 1)
  assert.equal(b[0].bytes, 42)
  assert.equal(secondWindow.read()[0].id, 'partial')
  await store.remove('partial')
  assert.equal(b.length, 0)
})

test('storage failure reports volatile history without losing the active snapshot', () => {
  const store = createTransferStore({}, 'history', 10)
  let volatile
  store.subscribe((_, flag) => { volatile = flag })
  store.add({ id: 'keep' })
  assert.equal(volatile, true)
  assert.equal(store.read()[0].id, 'keep')
})
