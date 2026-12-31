import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { File } from 'node:buffer'
import { createLocalFs } from '../lib/core/localfs.js'
import { createFileRoutes } from '../lib/routes/files.js'
import { runFileBatch } from '../src/client/transfer/batch/index.js'

function upload(name, data = '') {
  return Object.assign(new File([data], name.split('/').pop()), { webkitRelativePath: name })
}

async function fixture(t, runtime = {}) {
  const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'batch-test-')))
  const localfs = createLocalFs({ getRoot: () => root })
  const server = { id: 'remote', host: 'mock', port: 22, username: 'test' }
  const routes = createFileRoutes({ loadServers: () => [server], localfs, runtime }, () => {})
  t.after(async () => {
    routes.dispose()
    await fs.rm(root, { recursive: true, force: true })
  })
  async function filesPost(rel, body) {
    let response
    const res = { end(text) { response = JSON.parse(text) } }
    const handler = /-chunk$|close-/.test(rel) ? routes.transfer : routes.handle
    await handler({ method: 'POST', rel, res, body })
    if (!response.ok) throw new Error(response.error)
    return response
  }
  const run = (action, opts) => runFileBatch({ ref: '__local__', destination: root, filesPost, action, ...opts })
  const list = async dir => (await localfs.list(dir ?? root)).entries
  return { root, list, run, filesPost }
}

test('multi-file upload, staged copy, directory move and deletion preserve empty directories', async t => {
  const { root, list, run } = await fixture(t)
  const files = [upload('folder/子/a', 'hello'), upload('folder/b'), upload('other', 'world')]
  const result = await run('upload', { files })
  assert.equal(result.done, 5)
  assert.equal(result.bytes, 10)
  assert.ok(result.results.every(row => row.status === 'completed'), JSON.stringify(result))
  await fs.mkdir(path.join(root, 'folder/empty'))
  const entries = await list()
  const destination = path.join(root, 'copy')
  await fs.mkdir(destination)
  const copy = await run('copy', { entries, destination })
  assert.ok(copy.results.every(row => row.status === 'completed'), JSON.stringify(copy))
  assert.equal(await fs.readFile(path.join(destination, 'folder/子/a'), 'utf8'), 'hello')
  const target = path.join(root, 'moved')
  await fs.mkdir(target)
  const moved = await run('move', { entries, destination: target })
  assert.ok(moved.results.every(row => row.status === 'completed'), JSON.stringify(moved))
  assert.deepEqual(await fs.readdir(path.join(target, 'folder/empty')), [])
  assert.deepEqual((await fs.readdir(root)).sort(), ['copy', 'moved'])
  const deleted = await run('delete', { entries: await list() })
  assert.ok(deleted.results.every(row => row.status === 'completed'))
  assert.deepEqual(await fs.readdir(root), [])
})

test('UTF-8 ZIP contains stored file, valid CRC and empty folder', async t => {
  const { root, list, run } = await fixture(t)
  await fs.mkdir(path.join(root, 'empty'))
  await fs.writeFile(path.join(root, '文件'), '123456789')
  let zip
  const result = await run('download', { entries: await list(), saveDownload: async blob => { zip = Buffer.from(await blob.arrayBuffer()) } })
  assert.equal(result.bytes, 9)
  assert.equal(zip.readUInt32LE(zip.length - 22), 0x06054b50)
  assert.equal(zip.readUInt16LE(zip.length - 12), 2)
  let index = zip.readUInt32LE(zip.length - 6)
  const names = []
  for (let i = 0; i < 2; i++) {
    assert.equal(zip.readUInt32LE(index), 0x02014b50)
    const len = zip.readUInt16LE(index + 28)
    const name = zip.toString('utf8', index + 46, index + 46 + len)
    names.push(name)
    const start = zip.readUInt32LE(index + 42)
    assert.equal(zip.readUInt32LE(start), 0x04034b50)
    if (name === '文件') {
      assert.equal(zip.readUInt32LE(start + 14), 0xcbf43926)
      assert.equal(zip.toString('utf8', start + 30 + len, start + 39 + len), '123456789')
    }
    index += 46 + len
  }
  assert.deepEqual(names.sort(), ['empty/', '文件'])
})

test('directory conflicts block children, file conflicts do not overwrite, peers continue', async t => {
  const { root, run } = await fixture(t)
  await fs.mkdir(path.join(root, 'old'))
  await fs.writeFile(path.join(root, 'file'), 'original')
  const result = await run('upload', { files: [upload('old/x'), upload('file'), upload('new')] })
  assert.deepEqual(result.results.map(r => r.status), ['failed', 'failed', 'failed', 'completed'])
  assert.equal(await fs.readFile(path.join(root, 'file'), 'utf8'), 'original')
  assert.deepEqual(await fs.readdir(path.join(root, 'old')), [])
})

test('late publication conflict and move collision preserve both originals', async t => {
  const { root, list, run, filesPost } = await fixture(t)
  const target = path.join(root, 'file')
  const uploadResult = await run('upload', { files: [upload('file', 'new')],
    filesPost: async (rel, body) => {
      if (body.action === 'commit') await fs.writeFile(target, 'original')
      return filesPost(rel, body)
    } })
  assert.equal(uploadResult.results[0].status, 'failed')
  assert.deepEqual(await fs.readdir(root), ['file'])
  const entries = await list()
  const destination = path.join(root, 'dest')
  await fs.mkdir(destination)
  await fs.writeFile(path.join(destination, 'file'), 'other')
  const moved = await run('move', { entries, destination })
  assert.equal(moved.results[0].status, 'failed')
  assert.equal(await fs.readFile(target, 'utf8'), 'original')
  assert.equal(await fs.readFile(path.join(destination, 'file'), 'utf8'), 'other')
})

test('abort after one chunk discards pending stage and stops the queue', async t => {
  const { root, run } = await fixture(t)
  const ctrl = new AbortController()
  const result = await run('upload', { files: [upload('big', Buffer.alloc(3 << 20)), upload('next')],
    signal: ctrl.signal, onProgress({ bytes }) { if (bytes) ctrl.abort() } })
  assert.equal(result.bytes, 2 << 20)
  assert.equal(result.cancelled, true)
  assert.deepEqual(result.results.map(r => r.status), ['cancelled', 'cancelled'])
  assert.deepEqual(await fs.readdir(root), [])
})

test('refuse links, parents outside scope, and deletion of unexpected children', async t => {
  const { root, run, filesPost } = await fixture(t)
  const real = path.join(root, 'real')
  await fs.mkdir(real)
  await fs.symlink(real, path.join(root, 'link'), 'junction')
  const result = await run('upload', { files: [upload('x')], destination: path.join(root, 'link') })
  assert.equal(result.results[0].status, 'failed')
  const request = { ref: '__local__', batch: true, isDir: true }
  await assert.rejects(filesPost('/sftp/remove', { ...request, path: root }))
  await assert.rejects(filesPost('/sftp/mkdir', { ...request, path: path.dirname(root) }))
  await fs.writeFile(path.join(real, 'new'), 'safe')
  await assert.rejects(filesPost('/sftp/remove', { ...request, path: real }))
  assert.deepEqual(await fs.readdir(real), ['new'])
})

test('bounded planning rejects traversal, duplicate, deep, excessive or oversized inputs before writing', async t => {
  const { root, run } = await fixture(t)
  for (const files of [[upload('../x')], [upload('a'), upload('A')], [upload('d/'.repeat(32) + 'x')], Array(2001).fill(upload('x'))]) {
    await assert.rejects(run('upload', { files }))
  }
  await assert.rejects(run('download', { entries: [{ name: 'huge', path: '/huge', type: 'file', size: 257 << 20 }] }))
  assert.deepEqual(await fs.readdir(root), [])
})

test('remote Windows drive-root destination preserves the SFTP separator', async t => {
  const created = []
  const { run } = await fixture(t, {
    async sftpLstat(server, file) { return { mode: file === 'C:/src' ? 0o040700 : 0o100600 } },
    async sftpList() { return [] },
    async sftpMkdir(server, file) { created.push(file) },
  })
  const entries = [{ path: 'C:/src', name: 'src', type: 'dir' }]
  const result = await run('copy', { entries, ref: 'remote', destination: 'D:/' })
  assert.equal(result.results[0].status, 'completed')
  assert.deepEqual(created, ['D:/src'])
})

test('mock SFTP rejects stale identities and linked ancestors; moves use strict no-replace', async t => {
  let moved = false
  const { filesPost, run } = await fixture(t, {
    async sftpLstat(server, file) {
      if (file === '/link') return { type: 'link' }
      if (moved && file === '/a') throw Object.assign(new Error('missing'), { missing: true })
      return { mode: file === '/a' ? 0o100600 : 0o040700 }
    },
    async sftpRename(server, from, to, options) {
      assert.equal(to, '/target/a')
      assert.deepEqual(options, { staged: true, strict: true, overwrite: false })
      moved = true
    },
  })
  await assert.rejects(filesPost('/sftp/list', { ref: 'remote', path: '/a', expectedTarget: { id: 'stale' } }), /Server changed/)
  const entries = [{ path: '/a', name: 'a', type: 'file' }]
  const failed = await run('move', { entries, ref: 'remote', destination: '/link' })
  assert.equal(failed.results[0].status, 'failed')
  assert.equal(moved, false)
  const ok = await run('move', { entries, ref: 'remote', destination: '/target' })
  assert.equal(ok.results[0].status, 'completed')
  assert.equal(moved, true)
})
