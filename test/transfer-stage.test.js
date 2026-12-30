import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { createLocalFs } from '../lib/core/localfs.js'
import { createLocalFileApi } from '../lib/core/local-file-api.js'

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'workbench-stage-'))
  const api = createLocalFileApi(createLocalFs({ getRoot: () => root }))
  t.after(async () => {
    await api.dispose()
    await fs.rm(root, { recursive: true, force: true })
  })
  return { root, api, targetPath: path.join(root, 'copy.bin') }
}

test('stale listing: source open fails; a new same-name destination must remain intact', async (t) => {
  const { api, root, targetPath } = await fixture(t)
  await fs.writeFile(targetPath, 'other transfer')
  await assert.rejects(api.sftpOpenRead(api.server, path.join(root, 'absent')), /ENOENT/)
  await assert.rejects(api.sftpOpenWrite(api.server, targetPath, true, { exclusive: true }), /EEXIST/)
  assert.equal(await fs.readFile(targetPath, 'utf8'), 'other transfer')
})

test('missing continuation must never be recreated as a sparse file', async (t) => {
  const { api, targetPath } = await fixture(t)
  await assert.rejects(api.sftpOpenWrite(api.server, targetPath, false), /ENOENT/)
  await assert.rejects(fs.stat(targetPath), /ENOENT/)
})
