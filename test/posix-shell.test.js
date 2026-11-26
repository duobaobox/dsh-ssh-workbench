import test from 'node:test'
import assert from 'node:assert/strict'

import { applyWorkdir, isTransportFailure, resolveTimeoutMs, wrapRemoteTimeout } from '../lib/core/posix-shell.js'
import { quotePosix } from '../lib/core/posix-quote.js'

const CONFIG = { commandTimeoutMs: 120000, maxCommandTimeoutMs: 600000, timeoutKillAfterMs: 5000 }

test('quotePosix escapes single quotes', () => {
  assert.equal(quotePosix("it's"), "'it'\\''s'")
  assert.equal(quotePosix('/tmp/a b'), "'/tmp/a b'")
})

test('applyWorkdir anchors relative and home paths at the login home', () => {
  assert.deepEqual(applyWorkdir('df -h', ''), { command: 'df -h', cwd: '~' })
  assert.deepEqual(applyWorkdir('df -h', '~'), { command: 'cd -- "$HOME" && df -h', cwd: '~' })
  assert.deepEqual(applyWorkdir('df -h', '~/logs'), { command: `cd -- "$HOME"'/logs' && df -h`, cwd: '~/logs' })
  assert.deepEqual(applyWorkdir('df -h', '/var/log'), { command: "cd -- '/var/log' && df -h", cwd: '/var/log' })
  assert.deepEqual(applyWorkdir('df -h', 'logs'), { command: `cd -- "$HOME"/'logs' && df -h`, cwd: '~/logs' })
  assert.match(applyWorkdir('df -h', 'a\nb').error, /newlines/)
})

test('resolveTimeoutMs clamps the requested value', () => {
  assert.equal(resolveTimeoutMs({}, CONFIG), 120000)
  assert.equal(resolveTimeoutMs({ timeoutMs: 10 }, CONFIG), 1000)
  assert.equal(resolveTimeoutMs({ timeoutMs: 999999 }, CONFIG), 600000)
})

test('wrapRemoteTimeout uses the probed capability and stays under the client deadline', () => {
  assert.equal(wrapRemoteTimeout('df -h', 3000, 'none'), 'df -h')
  // The remote deadline is ceil((timeoutMs - 1500)/1000): a whole second that
  // fires strictly before the broker's client timer, so the exit-124 path
  // maps the result to outcome `timeout` and the remote group is signalled.
  assert.match(wrapRemoteTimeout('df -h', 3000, { mode: 'kill', shell: '/bin/bash' }), /^timeout -k 5 2 '\/bin\/bash' -c /)
  assert.match(wrapRemoteTimeout('df -h', 3000, { mode: 'basic', shell: '/bin/bash' }), /^timeout 2 '\/bin\/bash' -c /)
  assert.match(wrapRemoteTimeout('df -h', 120000, { mode: 'basic', shell: '/bin/bash' }), /^timeout 119 '\/bin\/bash' -c /)
  // Tiny budgets still wrap with at least one second.
  assert.match(wrapRemoteTimeout('df -h', 1000, { mode: 'basic', shell: '/bin/bash' }), /^timeout 1 '\/bin\/bash' -c /)
})

test('isTransportFailure only treats the never-ran cases as transport errors', () => {
  assert.equal(isTransportFailure({ outcome: 'failed', exitCode: null }), true)
  assert.equal(isTransportFailure({ outcome: 'failed', exitCode: 2 }), false)
  assert.equal(isTransportFailure({ outcome: 'timeout', exitCode: null }), false)
  assert.equal(isTransportFailure(undefined), true)
})
