import test from 'node:test'
import assert from 'node:assert/strict'
import { createPlaceStore, placeScope, validPlace } from '../src/client/files/placeStore.js'

function memory() {
  const rows = new Map()
  const storage = { getItem: key => rows.get(key), setItem: (key, value) => rows.set(key, value) }
  return { rows, store: createPlaceStore(() => storage), reload: () => createPlaceStore(() => storage) }
}
const local = navRoot => placeScope({ localMode: true, navRoot })
const remote = resourceId => placeScope({ resourceId })
const workspace = local('/work')
const server = remote('s1')
const empty = { favorites: [], recent: [] }

test('places remain isolated by root and stable resource ID across reloads', () => {
  const { store, reload } = memory()
  store.update(workspace, 'favorite', '/work/src')
  store.update(server, 'visit', '/work/src')
  const next = reload()
  assert.deepEqual(next.read(local('/work/')), { favorites: ['/work/src'], recent: [] })
  assert.deepEqual(next.read(remote('s1')), { favorites: [], recent: ['/work/src'] })
  for (const scope of [local('/work/src'), local('/Work'), remote('/work'), remote('s2')]) assert.deepEqual(next.read(scope), empty)
  assert.equal(remote(''), null)
  assert.equal(local('relative'), null)
})

test('only accepted listings of the current target can update recents', () => {
  const { store } = memory()
  const target = { scope: server, server: 's1', dir: '/new' }
  assert.equal(store.recordVisit(target, 's2', '/new'), null)
  assert.equal(store.recordVisit(target, 's1', '/old'), null)
  assert.equal(store.recordVisit({ ...target, scope: workspace }, 's1', '/new'), null)
  assert.deepEqual(store.read(server), empty)
  assert.deepEqual(store.recordVisit(target, 's1', '/new'), { key: server.key, path: '/new' })
  assert.deepEqual(store.read(server).recent, ['/new'])
})

test('local navigation rejects traversal, sibling prefixes and malformed paths', () => {
  for (const path of [null, 1, 'work/sub', '/work2', '/work/../else', '/work/./child', '/work/child\0', '/work//a/..', '/work\\..\\out', '/work/child ']) {
    assert.equal(validPlace(workspace, path), false, String(path))
  }
  assert.ok(validPlace(workspace, '/work/sub dir/目录'))
  assert.ok(validPlace(local('/'), '/'))
  assert.ok(!validPlace(local('/'), '//host/share'))
  assert.ok(validPlace(local('C:/Root'), 'c:\\ROOT\\src'))
  assert.ok(!validPlace(local('C:/Root'), 'c:/root/.. /out'))
  assert.ok(validPlace(local('\\\\Host\\Share'), '//host/share/src'))
  assert.ok(!validPlace(local('//host/share'), '//host/share2'))
})

test('both lists deduplicate, keep newest first and remain bounded', () => {
  const { store } = memory()
  for (let i = 0; i < 40; i++) {
    store.update(server, 'visit', `/dir${i}`)
    store.update(server, 'favorite', `/dir${i}`)
  }
  store.update(server, 'favorite', '/dir10/')
  store.update(server, 'visit', '/dir25//')
  const { favorites, recent } = store.read(server)
  assert.equal(favorites.length, 32)
  assert.equal(recent.length, 20)
  assert.deepEqual(favorites.slice(0, 2), ['/dir10/', '/dir39'])
  assert.deepEqual(recent.slice(0, 2), ['/dir25//', '/dir39'])
  assert.ok(!favorites.includes('/dir10') && !recent.includes('/dir25'))
})

test('deletion and clear recent do not affect the other list', () => {
  const { store } = memory()
  for (const action of ['visit', 'favorite']) {
    for (const dir of ['C:/Src', 'c:\\src', 'C:/Other']) store.update(server, action, dir)
  }
  store.update(server, 'forget', 'C:/SRC')
  store.update(server, 'unfavorite', 'c:/other')
  assert.deepEqual(store.read(server), { favorites: ['c:\\src'], recent: ['C:/Other'] })
  store.update(server, 'clearRecent')
  assert.deepEqual(store.read(server), { favorites: ['c:\\src'], recent: [] })
})

test('malformed storage is filtered; inaccessible storage falls back to memory', () => {
  const { store, rows } = memory()
  rows.set(workspace.key, '{')
  assert.deepEqual(store.read(workspace), empty)
  rows.set(workspace.key, JSON.stringify({ recent: {}, favorites: [false, '/else', '/work/../other', '/work', '/work/'] }))
  assert.deepEqual(store.read(workspace), { favorites: ['/work'], recent: [] })
  const fallback = createPlaceStore(() => { throw new Error('denied') })
  fallback.update(workspace, 'visit', '/work')
  assert.deepEqual(fallback.read(workspace).recent, ['/work'])
  assert.deepEqual(fallback.read(server), empty)
})
