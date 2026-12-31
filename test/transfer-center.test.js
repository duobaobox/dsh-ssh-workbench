import test from 'node:test'
import assert from 'node:assert/strict'
import { createTransferCenter } from '../src/client/transfer/center.js'

test('live jobs detach, reattach, and cancel exactly once without crossing destinations', () => {
  const center = createTransferCenter()
  let visible, cancels = 0
  const target = { server: 'a', dir: '/one' }
  const stop = center.subscribe(rows => { visible = rows })
  const first = center.begin(target, { cancel() { cancels++ } })
  target.dir = '/two'
  const second = center.begin(target, { cancel() { assert.fail('wrong job') } })
  assert.notEqual(first.id, second.id)
  assert.equal(visible[0].target.dir, '/one')
  stop()
  first.patch({ percent: 34 })
  assert.equal(visible[0].percent, 0)
  const close = center.subscribe(rows => { visible = rows })
  assert.equal(visible[0].percent, 34)
  visible[0].cancel(); first.cancel()
  assert.equal(cancels, 1)
  assert.equal(visible[0].cancelling, true)
  first.end(); first.patch({ percent: 67 }); first.cancel()
  assert.deepEqual(visible.map(row => row.id), [second.id])
  assert.equal(cancels, 1)
  second.end(); close()
  assert.deepEqual(center.read(), [])
})
