import test from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'

import { createSsh2Loader, pickSsh2Client } from '../lib/core/ssh2-loader.js'

const entry = fileURLToPath(new URL('../vendor/ssh2/lib/index.js', import.meta.url))
const Client = function Client() {}

test('the loader reads the real vendored ssh2 copy', async () => {
  const load = createSsh2Loader({ entry })
  const lib = await load()
  assert.equal(typeof lib.Client, 'function')
  assert.equal(typeof lib.Server, 'function')
})

test('CommonJS interop is accepted under named, default and module.exports keys', () => {
  assert.ok(pickSsh2Client({ Client }))
  assert.ok(pickSsh2Client({ default: { Client } }))
  assert.ok(pickSsh2Client({ 'module.exports': { Client } }))
  assert.equal(pickSsh2Client({}), null)
  assert.equal(pickSsh2Client(null), null)
})

test('a failed load is not cached: the next call retries', async () => {
  let requireCalls = 0
  let importCalls = 0
  const load = createSsh2Loader({
    entry,
    requireImpl: () => {
      requireCalls += 1
      throw new Error('vendor is momentarily missing')
    },
    importImpl: async () => {
      importCalls += 1
      // The first call simulates the poisoned-cache case: an empty namespace.
      if (importCalls <= 2) return {}
      return { Client }
    },
  })

  await assert.rejects(load(), (error) => error.code === 'EXEC_FAILED' && /no Client export/.test(error.message))
  // Every strategy is tried once: require, import, require again, import again.
  const failRequires = requireCalls
  const failImports = importCalls
  assert.equal(failRequires, 2)
  assert.equal(failImports, 2)

  // A later call must retry instead of replaying the rejection.
  const lib = await load()
  assert.equal(lib.Client, Client)
  assert.ok(requireCalls > failRequires, 'the second load must retry require')
  assert.ok(importCalls > failImports, 'the second load must retry import')
})

test('a successful load is memoized', async () => {
  let requireCalls = 0
  const load = createSsh2Loader({
    entry,
    requireImpl: () => {
      requireCalls += 1
      return { Client }
    },
  })
  await load()
  await load()
  await load()
  assert.equal(requireCalls, 1)
})

test('the last attempt busts the ESM module cache', async () => {
  const urls = []
  const load = createSsh2Loader({
    entry,
    requireImpl: () => ({}),
    importImpl: async (url) => {
      urls.push(url)
      return urls.length === 2 ? { Client } : {}
    },
  })
  const lib = await load()
  assert.equal(lib.Client, Client)
  assert.equal(urls.length, 2)
  assert.match(urls[1], /\?v=\d+$/)
})
