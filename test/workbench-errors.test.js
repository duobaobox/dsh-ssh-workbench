import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

// Terminal-open failures come back as raw transport text. The client maps the
// ones users can act on to localized copy; everything else stays verbatim so a
// new failure mode is not hidden behind a vague message. Slicing the mapper out
// of the bundle keeps this honest if the copy or the patterns move.
const source = fs.readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8')

function extractFunction(name) {
  const start = source.indexOf(`function ${name}(`)
  assert.ok(start >= 0, `${name} is missing from the client bundle`)
  let depth = 0
  let index = source.indexOf('{', start)
  const open = index
  for (; index < source.length; index += 1) {
    if (source[index] === '{') depth += 1
    else if (source[index] === '}') {
      depth -= 1
      if (depth === 0) {
        index += 1
        break
      }
    }
  }
  assert.ok(open >= 0 && index > open, `could not slice ${name}`)
  return source.slice(start, index)
}

function loadMapper() {
  const code = `${extractFunction('workbenchTerminalOpenError')}\nreturn workbenchTerminalOpenError`
  return new Function(code)()
}

const map = loadMapper()
// Mirror the real `t`: interpolate `{msg}` so assertions can see the payload.
const t = (key, params) => {
  const template = key === 'workbench.errConnect' ? 'connect failed: {msg}' : key
  return params ? template.replace('{msg}', params.msg) : template
}

test('only a complete first-use fingerprint for the selected resource offers trust', () => {
  const request = new Function(`${extractFunction('firstUseRequest')}; return firstUseRequest`)()
  const hostKeyTarget = { name: 'web', id: 's1', host: 'web.example', port: 22 }
  const fingerprint = '9a'.repeat(32)
  const cause = { code: 'HOST_KEY_UNKNOWN', fingerprint, hostKeyTarget }
  assert.deepEqual(request(cause, 'web'), { ref: 's1', firstUseTarget: hostKeyTarget, fingerprint })
  assert.equal(request(cause, 'other'), null)
  assert.equal(request({ ...cause, hostKeyTarget: undefined }, 'web'), null)
  assert.equal(request({ ...cause, fingerprint: '' }, 'web'), null)
  assert.equal(request({ ...cause, fingerprint: fingerprint.slice(0, 32) }, 'web'), null)
  for (const code of ['HOST_KEY_MISMATCH', 'AUTH_FAILED', 'NETWORK']) {
    assert.equal(request({ ...cause, code }, 'web'), null)
  }
})

test('connection tests distinguish first use, changed keys and regular errors', () => {
  const prompt = new Function(`${extractFunction('testTrustPrompt')}; return testTrustPrompt`)()
  const target = { id: 's1', name: 'web', host: 'web.example', port: 22 }
  const fingerprint = 'a2'.repeat(32)
  const previous = 'a2'.repeat(31) + 'a3'
  const known = new Map([['web.example:22', previous]])
  const first = { ok: false, errorCode: 'HOST_KEY_UNKNOWN', fingerprint: 'SHA256:' + fingerprint.toUpperCase() }
  const changed = { ...first, errorCode: 'HOST_KEY_MISMATCH' }
  assert.deepEqual(prompt(target, first, new Map()), { target, fingerprint, previous: undefined, changed: false })
  assert.deepEqual(prompt(target, changed, known), { target, fingerprint, previous, changed: true })
  assert.equal(prompt(target, changed, new Map()), null)
  assert.equal(prompt(target, { ...changed, fingerprint: previous }, known), null)
  assert.equal(prompt(target, { ...first, fingerprint: fingerprint.slice(0, 32) }, known), null)
  assert.equal(prompt(target, { ...first, ok: true }, known), null)
  assert.equal(prompt(target, { ...first, errorCode: 'AUTH_FAILED' }, known), null)
})

test('the ssh2 handshake timeout is localized like any other connect failure', () => {
  assert.equal(
    map(t, 'Timed out while waiting for handshake'),
    'connect failed: Timed out while waiting for handshake',
  )
  assert.equal(
    map(t, 'Timed out while waiting for the handshake'),
    'connect failed: Timed out while waiting for the handshake',
  )
  assert.equal(
    map(t, 'Handshake timeout'),
    'connect failed: Handshake timeout',
  )
})

test('socket and DNS failures keep their connect copy', () => {
  assert.match(map(t, 'connect ECONNREFUSED 10.0.0.2:22'), /^connect failed: connect ECONNREFUSED/)
  assert.match(map(t, 'connect EHOSTUNREACH 192.168.1.4:22'), /^connect failed:/)
  assert.match(map(t, 'getaddrinfo ENOTFOUND example.invalid'), /^connect failed:/)
})

test('actionable open failures map to their own copy', () => {
  assert.equal(map(t, 'too many terminals (12); close one first'), 'workbench.errTooManyTerminals')
  assert.equal(map(t, 'unknown resource "nope"'), 'workbench.errUnknownResource')
  assert.equal(map(t, 'resource "web-1" is disabled'), 'workbench.errDisabledResource')
  assert.equal(map(t, 'terminals are unavailable on this host'), 'workbench.errTerminalsUnavailable')
})

test('unknown failures stay verbatim', () => {
  assert.equal(map(t, 'some brand new failure'), 'some brand new failure')
  assert.equal(map(t, ''), '')
})
