import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'

import { joinSftpPath, sftpPathSeparator, sftpReadHighWaterMark } from '../lib/core/ssh.js'

// The client half is a classic script with no exports, so the path helpers are
// lifted straight out of the bundle and evaluated in a bare context. Keeping
// them here (rather than duplicating the logic) means a rename in the bundle
// fails this test instead of silently drifting.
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

function loadHelpers() {
  const names = ['isAbsoluteFilePath', 'normalizeFilePath', 'relativeToRoot', 'isWithinFilePath', 'filePathDepth', 'dirNameOf']
  const code = [
    'const DRIVE_ROOT_RE = /^[A-Za-z]:[\\\\/]/',
    ...names.map(extractFunction),
    `return { ${names.join(', ')} }`,
  ].join('\n')
  return new Function(code)()
}

const {
  isAbsoluteFilePath,
  normalizeFilePath,
  relativeToRoot,
  isWithinFilePath,
  filePathDepth,
  dirNameOf,
} = loadHelpers()

test('absolute paths are recognized on POSIX, Windows and UNC shapes', () => {
  assert.equal(isAbsoluteFilePath('/home/duobao'), true)
  assert.equal(isAbsoluteFilePath('C:/Users/duobao'), true)
  assert.equal(isAbsoluteFilePath('C:\\Users\\duobao'), true)
  assert.equal(isAbsoluteFilePath('\\\\srv\\share\\x'), true)
  assert.equal(isAbsoluteFilePath('relative/child'), false)
  assert.equal(isAbsoluteFilePath('C:relative'), false)
  assert.equal(isAbsoluteFilePath(''), false)
  assert.equal(isAbsoluteFilePath('   '), false)
})

test('normalization folds separators and Windows case but keeps POSIX case', () => {
  assert.equal(normalizeFilePath('/a//b/'), '/a/b')
  assert.equal(normalizeFilePath('C:\\Users\\Duobao\\'), 'c:/users/duobao')
  assert.equal(normalizeFilePath('/Users/Duobao'), '/Users/Duobao')
  assert.equal(normalizeFilePath(''), '/')
})

test('root containment is segment-aware, not a string prefix', () => {
  // The bug this replaces: '/a/bc'.startsWith('/a/b') was true.
  assert.equal(isWithinFilePath('/a/bc', '/a/b'), false)
  assert.equal(isWithinFilePath('/a/b/c', '/a/b'), true)
  assert.equal(isWithinFilePath('/a/b', '/a/b'), true)
  assert.equal(isWithinFilePath('/a', '/a/b'), false)
  assert.equal(isWithinFilePath('/anything', '/'), true)
  assert.equal(isWithinFilePath('relative', '/'), false)
})

test('Windows roots compare case-insensitively across separator styles', () => {
  assert.equal(isWithinFilePath('C:\\work\\sub', 'C:/work'), true)
  assert.equal(isWithinFilePath('c:/WORK/Sub', 'C:\\Work'), true)
  assert.equal(isWithinFilePath('C:\\workbench', 'C:\\work'), false)
  assert.equal(isWithinFilePath('\\\\HOST\\share\\sub', '\\\\host\\share'), true)
  assert.equal(relativeToRoot('C:\\work\\sub\\file.txt', 'C:/work'), 'sub/file.txt')
})

test('relative segments keep the casing the caller wrote', () => {
  // Folding is for the comparison only; breadcrumbs render these segments, so
  // returning `users/duobao` for `C:\Users\Duobao` would look broken.
  assert.equal(relativeToRoot('C:\\Users\\Duobao\\Docs', 'c:/users'), 'Duobao/Docs')
  assert.equal(relativeToRoot('\\\\SRV\\Share\\Sub', '\\\\srv\\share'), 'Sub')
  assert.equal(relativeToRoot('\\\\SRV\\Share\\Sub\\Deep', '\\\\srv\\share'), 'Sub/Deep')
})

test('relative paths and depths split on either separator', () => {
  assert.equal(relativeToRoot('/a/b/c', '/a/b'), 'c')
  assert.equal(relativeToRoot('/a/b', '/a/b'), '')
  assert.equal(relativeToRoot('/other', '/a/b'), null)
  assert.equal(filePathDepth('a/b/c'), 2)
  assert.equal(filePathDepth('a\\b\\c'), 2)
  assert.equal(filePathDepth('file.txt'), 0)
  assert.equal(filePathDepth(''), 0)
  assert.equal(dirNameOf('a/b/c.md'), 'a/b')
  assert.equal(dirNameOf('a\\b\\c.md'), 'a\\b')
  assert.equal(dirNameOf('file.txt'), '')
})

test('sftp listings join with the separator the remote root already uses', () => {
  assert.equal(sftpPathSeparator('/home/duobao'), '/')
  assert.equal(sftpPathSeparator('C:/Users/duobao'), '/')
  assert.equal(sftpPathSeparator('C:\\Users\\duobao'), '\\')
  assert.equal(joinSftpPath('/home/duobao', 'notes.txt'), '/home/duobao/notes.txt')
  assert.equal(joinSftpPath('/', 'etc'), '/etc')
  assert.equal(joinSftpPath('/home/duobao/', 'notes.txt'), '/home/duobao/notes.txt')
  // Windows: never mix `\` with `/`.
  assert.equal(joinSftpPath('C:/Users/duobao', 'notes.txt'), 'C:/Users/duobao/notes.txt')
  assert.equal(joinSftpPath('C:\\Users\\duobao', 'notes.txt'), 'C:\\Users\\duobao\\notes.txt')
  // A bare drive letter is a root, so it needs the separator back.
  assert.equal(joinSftpPath('C:', 'Windows'), 'C:\\Windows')
  assert.equal(joinSftpPath('', 'etc'), '/etc')
})

test('the browser bundle evaluates with the helpers in scope', () => {
  // Guards against a helper that compiles alone but breaks the bundle at load.
  let registration = null
  const window = {
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    __ModuleLoader__: { load(entry) { registration = entry } },
  }
  vm.runInNewContext(source, { window })
  assert.ok(registration && typeof registration.factory === 'function')
})

test('an SFTP read asks for a chunk sized to the caller budget', () => {
  // ssh2 defaults to 64 KiB, which is latency-bound on a high-RTT link; the
  // measured sweet spot is 1 MiB, and a smaller read budget must not pull more.
  assert.equal(sftpReadHighWaterMark(undefined), 1024 * 1024)
  assert.equal(sftpReadHighWaterMark(5 * 1024 * 1024), 1024 * 1024)
  assert.equal(sftpReadHighWaterMark(2 * 1024 * 1024), 1024 * 1024)
  assert.equal(sftpReadHighWaterMark(1024 * 1024), 1024 * 1024)
  assert.equal(sftpReadHighWaterMark(262144), 262144)
  // Never below ssh2's own default: a tiny budget still fills one chunk.
  assert.equal(sftpReadHighWaterMark(1024), 64 * 1024)
  assert.equal(sftpReadHighWaterMark(0), 1024 * 1024)
  assert.equal(sftpReadHighWaterMark(-5), 1024 * 1024)
})
