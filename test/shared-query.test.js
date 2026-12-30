import test from 'node:test'
import assert from 'node:assert/strict'
import { sharedQuery } from '../src/client/state/sharedQuery.js'

test('one timer and one request across panels; writes coalesce into a follow-up', async () => {
  const timers = new Map(), responses = [], seen = []
  const query = sharedQuery({}, () => new Promise(resolve => responses.push(resolve)), String, {
    setInterval(fn, ms) { timers.set(ms, fn); return ms }, clearInterval(ms) { timers.delete(ms) },
  })
  const off = query.subscribe(() => {}, 100)
  const close = query.subscribe(row => seen.push(row.id), 50)
  await Promise.resolve()
  assert.deepEqual([...timers.keys()], [50])
  timers.get(50)()
  const pending = query.reload()
  assert.equal(query.reload(), pending)
  assert.equal(responses.length, 1)
  responses[0]({ id: 1 })
  await Promise.resolve()
  responses[1]({ id: 2 })
  await pending
  assert.deepEqual(seen, [undefined, 1, 2])
  close()
  assert.deepEqual([...timers.keys()], [100])
  off()
  assert.equal(timers.size, 0)
})

test('temporary failure keeps the last usable resource snapshot', async () => {
  const query = sharedQuery({ servers: ['one'] }, async () => { throw Error('offline') }, e => e.message)
  await query.reload()
  assert.deepEqual(query.read(), { servers: ['one'], loading: false, error: 'offline' })
})
