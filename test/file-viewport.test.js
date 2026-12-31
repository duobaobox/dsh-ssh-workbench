import test from 'node:test'
import assert from 'node:assert/strict'
import { fileKeyIndex, fileRange } from '../src/client/files/range.js'

test('grid columns follow padding, gaps and 108px minimum; stale scroll offsets clamp', () => {
  for (const [width, columns] of [[0, 1], [239, 1], [240, 2], [354, 3], [696, 6]]) {
    const range = fileRange(101, true, width, 480, 900000)
    assert.equal(range.columns, columns)
    assert.equal(range.stop, 101)
    assert.equal(range.start % columns, 0)
    assert.ok(range.start < 101)
  }
  assert.equal(fileRange(0, false, 720, 480, 100).stop, 0)
})

test('paging and arrows follow rows and leave activation and menus to entry handlers', () => {
  const range = fileRange(101, true, 354, 480, 0)
  const next = (key, i) => fileKeyIndex(key, i, 101, range)
  assert.equal(next('ArrowDown', 3), 6)
  assert.equal(next('ArrowUp', 1), 0)
  assert.equal(next('ArrowLeft', 4), 3)
  assert.equal(next('ArrowRight', 100), 100)
  assert.equal(next('PageDown', 4), 16)
  assert.equal(next('PageUp', 16), 4)
  for (const key of ['Tab', 'Enter', ' ', 'F10']) assert.equal(next(key, 4), null)
})

test('10,000 entries: full scroll keeps constant total height and bounded render counts', (t) => {
  for (const grid of [false, true]) {
    let peak = 0
    const started = performance.now()
    const count = 10000
    const height = 600
    const total = grid ? Math.ceil(count / 6) * 120 - 6 + 24 : count * 34 + 16
    for (let step = 0; step <= 10000; step++) {
      const y = (total - height) * step / 10000
      const r = fileRange(count, grid, 696, height, y)
      const rows = Math.ceil((r.stop - r.start) / r.columns)
      assert.equal(r.paddingTop + rows * r.stride - (grid ? 6 : 0) + r.paddingBottom, total)
      assert.ok(r.start === 0 || r.paddingTop <= y)
      assert.ok(r.stop === count || total - r.paddingBottom >= y + height)
      peak = Math.max(peak, r.stop - r.start)
    }
    assert.ok(peak <= (grid ? 72 : 25))
    t.diagnostic(`${grid ? 'grid' : 'list'}: 10001 ranges in ${(performance.now() - started).toFixed(2)}ms, peak ${peak}/${count}`)
  }
})

// Exercise the component without installing React or connecting to a server.
test('viewport renders only the window, focuses unmounted destinations and preserves status rows', async (t) => {
  const refs = []
  let cursor, box, resize, effects, focused
  const React = {
    createElement: (type, props, ...children) => ({ type, props, children }),
    useRef: (current) => refs[cursor++] ??= { current },
    useState: (initial) => [box ??= initial, (next) => { box = typeof next === 'function' ? next(box) : next }],
    useLayoutEffect: (effect) => effects.push(effect),
  }
  const original = globalThis.require
  const observer = globalThis.ResizeObserver
  t.after(() => {
    globalThis.require = original
    globalThis.ResizeObserver = observer
  })
  globalThis.require = (id) => id === 'react' ? React : null
  globalThis.ResizeObserver = class {
    constructor(callback) { resize = callback }
    observe() {}
    disconnect() {}
  }
  const { FileViewport } = await import('../src/client/files/viewport.js')
  const root = { clientWidth: 696, clientHeight: 600, scrollTop: 0 }
  const entries = Array.from({ length: 10000 }, (_, id) => ({ id }))
  let calls = 0
  const render = (entry) => { calls++; return { ...entry, focus() { focused = entry.id }, scrollIntoView() {} } }
  const props = {
    viewMode: 'grid', visibleEntries: entries, renderGridTile: render, renderListRow: render,
    upTile: render({ id: -1 }), thumbGridRef: {}, t: (key) => key,
  }
  function draw() {
    cursor = calls = 0
    effects = []
    const node = FileViewport(props)
    node.props.ref.current = root
    root.firstElementChild = node.children[0]
    const content = node.props.onScroll ? root.firstElementChild : node
    for (const item of content.children) item.parentElement = content
    for (const effect of effects) effect()
    return node
  }
  draw()
  let node = draw()
  assert.equal(props.thumbGridRef.current, root)
  assert.equal(calls, 47)
  const key = (key, target) => node.props.onKeyDown({ key, target, currentTarget: root, preventDefault() {} })
  key('ArrowDown', root.firstElementChild.children[0])
  assert.equal(focused, 5)
  key('End', root.firstElementChild.children[1])
  node = draw()
  assert.equal(focused, 9999)
  assert.ok(calls <= 72)
  key('Home', root.firstElementChild.children.at(-1))
  node = draw()
  assert.equal(focused, -1)
  root.clientWidth = 240
  resize()
  root.scrollTop = 12010
  node.props.onScroll({ currentTarget: root })
  node = draw()
  assert.equal(root.firstElementChild.children[0].id, 193)
  assert.equal(calls, 22)
  root.scrollTop += 1
  node.props.onScroll({ currentTarget: root })
  const sameWindow = box
  root.scrollTop += 1
  node.props.onScroll({ currentTarget: root })
  assert.equal(box, sameWindow)
  props.viewMode = 'list'
  root.scrollTop = 0
  draw()
  draw()
  assert.equal(calls, 21)
  props.loading = true
  assert.equal(draw().children[0].children[0], 'files.loading')
  assert.equal(calls, 0)
  props.loading = false
  props.visibleEntries = []
  assert.equal(draw().children[0].children[0], 'files.empty')
  props.visibleEntries = entries.slice(0, 4)
  assert.equal(draw().children.length, 4)
})
