import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { createLocalFs } from '../lib/core/localfs.js'
import { createLocalFileApi } from '../lib/core/local-file-api.js'
import { stageTransfer } from '../lib/core/transfer-stage.js'

async function setup(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'workbench-stage-'))
  const api = createLocalFileApi(createLocalFs({ getRoot: () => root }))
  const server = { ...api.server, id: 'local-test', host: 'localhost', port: 22, username: 'local' }
  t.after(async () => { await api.dispose(); await fs.rm(root, { recursive: true, force: true }) })
  return { root, api, server, path: name => path.join(root, name) }
}

async function finish(api, server, { session, stage }, data) {
  await api.sftpWriteChunk(session, 0, Buffer.from(data))
  await api.sftpCloseTransfer(session)
  const checkpoint = await stageTransfer(api, server, { action: 'checkpoint', stage })
  return checkpoint
}

test('staged upload checks full size, commits verified bytes, and removes its part', async t => {
  const h = await setup(t)
  const targetPath = h.path('uploaded.txt')
  const opened = await stageTransfer(h.api, h.server, { action: 'create', targetPath, size: 11 })
  const stage = await finish(h.api, h.server, opened, 'hello world')
  assert.equal(stage.part.size, 11)
  const committed = await stageTransfer(h.api, h.server, { action: 'commit', stage })
  assert.equal(committed.committed, true)
  assert.equal(await fs.readFile(targetPath, 'utf8'), 'hello world')
  await assert.rejects(fs.stat(stage.partPath), /ENOENT/)
})

test('overwrite waits for confirmation when the destination changes', async t => {
  const h = await setup(t)
  const targetPath = h.path('config.ini')
  await fs.writeFile(targetPath, 'old-original')
  const opened = await stageTransfer(h.api, h.server, { action: 'create', targetPath, size: 3, overwrite: true })
  const stage = await finish(h.api, h.server, opened, 'NEW')
  await fs.writeFile(targetPath, 'external-edit')
  const conflict = await stageTransfer(h.api, h.server, { action: 'commit', stage })
  assert.equal(conflict.conflict, true)
  assert.equal(await fs.readFile(targetPath, 'utf8'), 'external-edit')
  assert.equal((await fs.stat(stage.partPath)).size, 3)
  const committed = await stageTransfer(h.api, h.server, { action: 'commit', stage, confirmed: conflict.target })
  assert.equal(committed.committed, true)
  assert.equal(await fs.readFile(targetPath, 'utf8'), 'NEW')
})

test('a new same-name destination blocks commit until the user confirms it', async t => {
  const h = await setup(t)
  const targetPath = h.path('fresh.txt')
  const opened = await stageTransfer(h.api, h.server, { action: 'create', targetPath, size: 4 })
  const stage = await finish(h.api, h.server, opened, 'mine')
  await fs.writeFile(targetPath, 'other transfer')
  const conflict = await stageTransfer(h.api, h.server, { action: 'commit', stage })
  assert.equal(conflict.conflict, true)
  assert.equal(await fs.readFile(targetPath, 'utf8'), 'other transfer')
  const committed = await stageTransfer(h.api, h.server, { action: 'commit', stage, confirmed: conflict.target })
  assert.equal(committed.committed, true)
  assert.equal(await fs.readFile(targetPath, 'utf8'), 'mine')
})

test('resume writes only the suffix and preserves the original prefix', async t => {
  const h = await setup(t)
  const targetPath = h.path('resume.txt')
  const opened = await stageTransfer(h.api, h.server, { action: 'create', targetPath, size: 11 })
  await h.api.sftpWriteChunk(opened.session, 0, Buffer.from('hello '))
  await h.api.sftpCloseTransfer(opened.session)
  const snapshot = await stageTransfer(h.api, h.server, { action: 'checkpoint', stage: opened.stage })
  assert.equal(snapshot.part.size, 6)
  const resumed = await stageTransfer(h.api, h.server, { action: 'resume', stage: snapshot, offset: 6 })
  await h.api.sftpWriteChunk(resumed.session, 6, Buffer.from('world'))
  await h.api.sftpCloseTransfer(resumed.session)
  const committed = await stageTransfer(h.api, h.server, { action: 'commit', stage: resumed.stage })
  assert.equal(committed.committed, true)
  assert.equal(await fs.readFile(targetPath, 'utf8'), 'hello world')
})

test('a missing or modified partial file is never recreated for resume', async t => {
  const h = await setup(t)
  const targetPath = h.path('vanished.txt')
  const opened = await stageTransfer(h.api, h.server, { action: 'create', targetPath, size: 8 })
  await h.api.sftpWriteChunk(opened.session, 0, Buffer.from('hello'))
  await h.api.sftpCloseTransfer(opened.session)
  const snapshot = await stageTransfer(h.api, h.server, { action: 'checkpoint', stage: opened.stage })
  await fs.unlink(snapshot.partPath)
  await assert.rejects(stageTransfer(h.api, h.server, { action: 'resume', stage: snapshot, offset: 5 }))
  await assert.rejects(fs.stat(snapshot.partPath), /ENOENT/)
  // Restoring a different partial file is not trusted either.
  await fs.writeFile(snapshot.partPath, 'other')
  await assert.rejects(stageTransfer(h.api, h.server, { action: 'resume', stage: snapshot, offset: 3 }), /changed|restart/i)
  await assert.rejects(fs.stat(targetPath), /ENOENT/)
})

test('missing snapshot blocks resume even when the file still looks plausible', async t => {
  const h = await setup(t)
  const targetPath = h.path('nosnap.txt')
  const opened = await stageTransfer(h.api, h.server, { action: 'create', targetPath, size: 8 })
  await h.api.sftpWriteChunk(opened.session, 0, Buffer.from('hello'))
  await h.api.sftpCloseTransfer(opened.session)
  await assert.rejects(stageTransfer(h.api, h.server, { action: 'resume', stage: opened.stage, offset: 5 }), /changed|restart/i)
})

test('copy and strict publication failure leave the existing target untouched', async t => {
  const h = await setup(t)
  const targetPath = h.path('copy.bin')
  await fs.writeFile(targetPath, 'original')
  await assert.rejects(stageTransfer(h.api, h.server, { action: 'create', targetPath, size: 4, overwrite: true, copy: true }), /already exists/i)
  const fake = { ...h.api, async sftpRename(server, from, to, options) { if (options.strict) throw new Error('Missing posix-rename@openssh.com'); return h.api.sftpRename(server, from, to, options) } }
  const opened = await stageTransfer(fake, h.server, { action: 'create', targetPath: h.path('resumed.bin'), size: 4 })
  await fake.sftpWriteChunk(opened.session, 0, Buffer.from('data'))
  await fake.sftpCloseTransfer(opened.session)
  const stage = await stageTransfer(fake, h.server, { action: 'checkpoint', stage: opened.stage })
  await fs.writeFile(stage.partPath, 'data')
  await assert.rejects(stageTransfer(fake, h.server, { action: 'commit', stage: { ...stage, strict: true } }), /Missing posix-rename/)
  assert.equal(await fs.readFile(targetPath, 'utf8'), 'original')
  assert.equal(await fs.readFile(stage.partPath, 'utf8'), 'data')
})

test('discard only removes the owned part file', async t => {
  const h = await setup(t)
  const keep = h.path('keep.txt')
  await fs.writeFile(keep, 'keep')
  const opened = await stageTransfer(h.api, h.server, { action: 'create', targetPath: h.path('new.txt'), size: 1 })
  const stage = await finish(h.api, h.server, opened, 'x')
  await stageTransfer(h.api, h.server, { action: 'discard', stage })
  await assert.rejects(fs.stat(stage.partPath), /ENOENT/)
  assert.equal(await fs.readFile(keep, 'utf8'), 'keep')
})

test('saved cleanup refuses missing snapshots, changed bytes and different resources', async t => {
  const h = await setup(t)
  const opened = await stageTransfer(h.api, h.server, { action: 'create', targetPath: h.path('out'), size: 10 })
  const stage = await finish(h.api, h.server, opened, 'one')
  const discard = (server, stage) => stageTransfer(h.api, server, { action: 'discard', saved: true, stage })
  await assert.rejects(discard(h.server, opened.stage), /changed/)
  await assert.rejects(discard({ ...h.server, id: 'other' }, stage), /another resource/)
  await fs.appendFile(stage.partPath, 'two')
  await assert.rejects(discard(h.server, stage), /changed/)
  assert.equal(await fs.readFile(stage.partPath, 'utf8'), 'onetwo')
})
