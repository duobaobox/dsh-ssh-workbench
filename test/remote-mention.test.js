import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

// The client half is a classic bundle with no exports, so the two reference
// builders are lifted out of it and evaluated here. A rename in the bundle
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

const { fileMentionText, fileReference } = new Function(
  `${extractFunction('fileMentionText')}\n${extractFunction('fileReference')}\nreturn { fileMentionText, fileReference }`,
)()

test('a remote file mention carries its server', () => {
  assert.equal(fileMentionText('/root/aether.png', false, 'aly'), '@aly:/root/aether.png')
  assert.equal(fileMentionText('/root/aether.png', false, ''), '@/root/aether.png')
  // Windows target paths keep their drive shape behind the server prefix.
  assert.equal(fileMentionText('C:/Users/me/a.png', false, 'winbox'), '@winbox:C:/Users/me/a.png')
})

test('spaces quote the whole server-qualified path and close a remote directory', () => {
  assert.equal(fileMentionText('/root/my file.png', false, 'aly'), '@"aly:/root/my file.png"')
  // A local directory deliberately leaves the quote open for DSH's file
  // completion; a remote path has no local completion to drive, so it closes.
  assert.equal(fileMentionText('/root/my dir', true, ''), '@"/root/my dir/')
  assert.equal(fileMentionText('/root/my dir', true, 'aly'), '@"aly:/root/my dir/"')
})

test('directories keep the trailing slash and invalid paths are refused', () => {
  assert.equal(fileMentionText('/root/logs', true, 'aly'), '@aly:/root/logs/')
  assert.equal(fileMentionText('/root/a\u0000b', false, 'aly'), undefined)
  assert.equal(fileMentionText('/root/a"b', false, 'aly'), undefined)
  assert.equal(fileMentionText('', false, 'aly'), undefined)
})

test('the reference label shows the target before the file name', () => {
  const remote = fileReference('@aly:/root/aether.png', 'aether.png', false, 'aly')
  assert.equal(remote.source, 'ssh-workbench')
  assert.equal(remote.ref, '@aly:/root/aether.png')
  assert.equal(remote.label, 'aly:aether.png')
  assert.equal(remote.clipboardText, '@aly:/root/aether.png')
  assert.equal(remote.appearance, 'file')

  const local = fileReference('@/root/aether.png', 'aether.png', false, '')
  assert.equal(local.label, 'aether.png')
  assert.equal(local.appearance, 'file')

  const dir = fileReference('@aly:/root/logs/', 'logs', true, 'aly')
  assert.equal(dir.appearance, 'folder')
})
