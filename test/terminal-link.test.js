import test from 'node:test'
import assert from 'node:assert/strict'
import { installXtermVendor } from '../src/client/vendor/xterm.js'
import { resolveTerminalTarget, terminalDirectoryCommand, terminalOpenPayload, terminalOscDirectory } from '../src/client/terminal/terminalLink.js'

test('insert only a quoted literal directory; never submit terminal input', () => {
  const path = "/a b/it's $(echo no); & 中文"
  assert.equal(terminalDirectoryCommand(path), "cd '/a b/it'\\''s $(echo no); & 中文'")
  for (const bad of ['x', '~', '//host', '/a/../b', '/a\rb', '/a\nb', '/a\x1bb', '/a\0', '/a\tb', '/a\u202eb']) {
    assert.equal(terminalDirectoryCommand(bad), null)
  }
})

test('Windows terminal commands use only the cmd and PowerShell common subset', () => {
  assert.equal(terminalDirectoryCommand('C:/a b', true), 'cd "C:\\a b"')
  for (const bad of ['C:/%TEMP%', 'D:/a&b', 'C:/a"', 'C:/a”', 'D:/$(x)', '/mnt/c', 'D:/a\rb']) {
    assert.equal(terminalDirectoryCommand(bad, true), null)
  }
})

test('OSC 7 follows only well-formed paths for the selected host and workspace', () => {
  const options = { hosts: ['server'], root: '/repo' }
  assert.equal(terminalOscDirectory('file://SERVER/repo/a%20b', options), '/repo/a b')
  assert.equal(terminalOscDirectory('file:///repo/%E4%B8%AD', options), '/repo/中')
  for (const bad of ['file://other/repo', 'file://u@server/repo', 'file:///repoX', 'file:///repo/%2e%2e',
    'file:///repo/%00', 'file:///repo/%0D', 'file:///repo/%', 'file:///repo?a', 'file:////repo', 'https://server/repo']) {
    assert.equal(terminalOscDirectory(bad, options), null, bad)
  }
  assert.equal(terminalOscDirectory('file:///C:/repo/a', { windows: true, root: 'c:/repo' }), 'C:\\repo\\a')
})

test('vendored xterm assembles split OSC 7, ignores prompts and other OSC codes', async () => {
  const previous = globalThis.window
  globalThis.window = {}
  let term
  try {
    installXtermVendor()
    term = new window.__SdhXterm.Terminal()
    const reports = []
    term.parser.registerOscHandler(7, (data) => { reports.push(terminalOscDirectory(data)); return true })
    const write = (data) => new Promise(resolve => term.write(data, resolve))
    await write('pwd: /fake\r\n\x1b]2;file:///fake\x07\x1b]7;file:///rea')
    assert.deepEqual(reports, [])
    await write('l\x1b\\\x1b]7;file:///two\x07')
    assert.deepEqual(reports, ['/real', '/two'])
  } finally {
    term?.dispose()
    if (previous === undefined) delete globalThis.window
    else globalThis.window = previous
  }
})

const server = { id: 'id-1', name: 'web', host: 'example.test', port: 22, username: 'u' }
test('reconnect rejects reassignment, endpoint edits, ambiguity, removal and disabled resources', () => {
  assert.equal(resolveTerminalTarget([server], { name: 'web' }), server)
  assert.equal(resolveTerminalTarget([server], { ...server, name: 'renamed' }), server)
  for (const change of [{ id: 'new' }, { host: 'other' }, { port: 222 }, { username: 'new' }, { enabled: false }]) {
    assert.equal(resolveTerminalTarget([{ ...server, ...change }], server), null)
  }
  assert.equal(resolveTerminalTarget([], server), null)
  assert.equal(resolveTerminalTarget([server, server], server), null)
})

test('a fresh PTY is pinned to its endpoint without old input, session or cwd', () => {
  const old = { ...server, session: 'old', input: 'cmd', cwd: '/old', password: 'not sent' }
  assert.deepEqual(terminalOpenPayload('remote', old), { kind: 'remote', ref: server.id, cols: 100, rows: 28,
    expectedTarget: { id: server.id, host: server.host, port: 22, username: 'u' } })
  assert.deepEqual(terminalOpenPayload('local', old), { kind: 'local', cols: 100, rows: 28 })
  assert.throws(() => terminalOpenPayload('remote', { name: 'web' }))
})
