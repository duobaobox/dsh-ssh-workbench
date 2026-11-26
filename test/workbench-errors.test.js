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
