import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

// A pane parked on a resource that will not answer re-probes the login home on
// a backoff instead of pinning itself to '/' for the session. The schedule is
// small and load-bearing (a dead host must not be handshaked in a tight loop),
// so the real implementation is lifted out of the bundle and exercised here.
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

function extractConst(name) {
  const match = source.match(new RegExp(`const ${name} = [^\\n]+`))
  assert.ok(match, `${name} is missing from the client bundle`)
  return match[0]
}

function loadSchedule() {
  const names = ['WORKBENCH_HOME_RETRY_MS', 'WORKBENCH_HOME_PROBE_TIMEOUT_MS', 'WORKBENCH_HOME_MAX_RETRY_MS']
  const code = [
    ...names.map(extractConst),
    extractFunction('homeRetryDelay'),
    'return { homeRetryDelay, WORKBENCH_HOME_RETRY_MS, WORKBENCH_HOME_PROBE_TIMEOUT_MS, WORKBENCH_HOME_MAX_RETRY_MS }',
  ].join('\n')
  return new Function(code)()
}

const schedule = loadSchedule()

test('the first retry follows the base cooldown', () => {
  assert.equal(schedule.WORKBENCH_HOME_RETRY_MS, 2000)
  assert.equal(schedule.homeRetryDelay(0), 2000)
  assert.equal(schedule.homeRetryDelay(1), 2000)
})

test('consecutive failures double the wait', () => {
  assert.equal(schedule.homeRetryDelay(2), 4000)
  assert.equal(schedule.homeRetryDelay(3), 8000)
  assert.equal(schedule.homeRetryDelay(4), 16000)
  assert.equal(schedule.homeRetryDelay(5), 32000)
})

test('the wait stops growing at the cap', () => {
  assert.equal(schedule.WORKBENCH_HOME_MAX_RETRY_MS, 60000)
  assert.equal(schedule.homeRetryDelay(6), 60000)
  assert.equal(schedule.homeRetryDelay(40), 60000)
  // A runaway counter cannot raise the exponent past 2**10, so the cap is
  // reached by arithmetic rather than by an accidental Infinity.
  assert.equal(schedule.homeRetryDelay(Number.MAX_SAFE_INTEGER), 60000)
})

test('garbage counters behave like a first failure', () => {
  assert.equal(schedule.homeRetryDelay(undefined), 2000)
  assert.equal(schedule.homeRetryDelay(NaN), 2000)
  assert.equal(schedule.homeRetryDelay(-3), 2000)
  assert.equal(schedule.homeRetryDelay(2.7), 4000)
})

test('a single probe is bounded well above the transport connect timeout', () => {
  // The SSH handshake gives up at 15s; the client watchdog has to outlive it,
  // otherwise a slow-but-alive host is abandoned before it can answer.
  assert.equal(schedule.WORKBENCH_HOME_PROBE_TIMEOUT_MS, 20000)
})
