// UI smoke scenarios — the checks that used to be re-scripted by hand after
// every file-pane change. Each scenario is independent: it reloads the app and
// navigates from scratch, so a failure never leaves the next one in a
// half-driven state.
//
// Run: node test/ui/smoke.mjs [name-filter...]

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import {
  assert, assertEqual, attachPage, click, connect, evaluate, launchBrowser,
  openApp, press, screenshot, shutdown, sleep, waitFor,
} from './harness.mjs'
import { createFixtures, FIXTURE_FILES, removeFixtures } from './fixtures.mjs'

const ARTIFACTS = path.join(os.tmpdir(), 'dsh-ui-artifacts')

// ── page helpers ───────────────────────────────────────────────────────────

/** Open the workbench page from the left sidebar. */
async function openWorkbench(page) {
  await click(page, 'button[aria-label="远程工作台"]')
  await waitFor(page, `Boolean(document.querySelector('[data-sdh-workbench-page]'))`, { label: 'workbench page' })
  await waitFor(page, `document.querySelectorAll('[data-sdh-files-header]').length > 0`, { label: 'file header' })
}

/**
 * Address one file pane. The workbench keeps its local pane mounted while a
 * remote tab is open, so "the" file pane is ambiguous: index 0 is the local
 * split pane, the last one is the most recently opened tab.
 */
function pane(index = 0) {
  const at = index < 0 ? 'at(-1)' : `[${index}]`
  const header = `[...document.querySelectorAll('[data-sdh-files-header]')]${index < 0 ? '.at(-1)' : `[${index}]`}`
  return {
    header,
    panel: `${header}.parentElement`,
    at,
  }
}

async function readPath(page, index = 0) {
  const view = pane(index)
  return evaluate(page, `(() => {
    const panel = ${view.panel}
    const crumb = panel.querySelector('[data-sdh-files-header] [role="button"][title]')
    const input = panel.querySelector('.dsh-ssh-workbench-input-compact')
    return (input ? input.value : '') || (crumb ? crumb.title : '')
  })()`)
}

/** Type an absolute path into the breadcrumb bar and submit it. */
async function navigateTo(page, target, index = 0) {
  const view = pane(index)
  await evaluate(page, `(() => {
    const panel = ${view.panel}
    const bar = panel.querySelector('[data-sdh-files-header] [role="button"][title]')
    if (!bar) throw new Error('path bar not found')
    bar.click()
    return true
  })()`)
  const input = `${view.panel}.querySelector('.dsh-ssh-workbench-input-compact')`
  await waitFor(page, `Boolean(${input})`, { label: 'path input' })
  await evaluate(page, `(() => {
    const node = ${input}
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
    setter.call(node, ${JSON.stringify(target)})
    node.dispatchEvent(new Event('input', { bubbles: true }))
    return node.value
  })()`)
  await press(page, 'Enter', { keyCode: 13 })
  await waitFor(page, `(() => {
    const panel = ${view.panel}
    const input = panel.querySelector('.dsh-ssh-workbench-input-compact')
    if (input) return false
    const crumb = panel.querySelector('[data-sdh-files-header] [role="button"][title]')
    return crumb && crumb.title === ${JSON.stringify(target)}
  })()`, { label: `navigate to ${target}` })
}

async function entriesOf(page, index = 0) {
  const view = pane(index)
  return evaluate(page, `(() => {
    const panel = ${view.panel}
    return [...panel.querySelectorAll('[data-sdh-files-row]')].map((node) => ({
      name: (node.getAttribute('data-sdh-files-path') || '').split(/[\\\\/]/).filter(Boolean).at(-1) || '',
      type: node.getAttribute('data-sdh-files-row'),
      path: node.getAttribute('data-sdh-files-path'),
    }))
  })()`)
}

/** Click one entry by its exact path (paths contain spaces and unicode). */
async function clickEntry(page, entryPath, index = 0) {
  const view = pane(index)
  const point = await waitFor(page, `(() => {
    const row = [...${view.panel}.querySelectorAll('[data-sdh-files-row]')]
      .find((node) => node.getAttribute('data-sdh-files-path') === ${JSON.stringify(entryPath)})
    if (!row) return null
    const rect = row.getBoundingClientRect()
    if (!rect.width || !rect.height) return null
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
  })()`, { label: `entry ${entryPath}` })
  await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: point.x, y: point.y })
  await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: point.x, y: point.y, button: 'left', clickCount: 1 })
  await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: point.x, y: point.y, button: 'left', clickCount: 1 })
  await sleep(150)
}

async function setView(page, mode, index = 0) {
  const view = pane(index)
  await evaluate(page, `(() => {
    const panel = ${view.panel}
    const node = panel.querySelector('[data-sdh-files-view="${mode}"]')
    if (!node) throw new Error('view switch ${mode} not found')
    node.click()
    return true
  })()`)
  await waitFor(page, `Boolean(${view.panel}.querySelector('[data-sdh-files-layout="${mode}"]'))`, { label: `${mode} layout` })
}

async function toolbarOf(page, index = 0) {
  const view = pane(index)
  return evaluate(page, `(() => {
    const header = ${view.header}
    return [...header.querySelectorAll('button')]
      .map((node) => node.getAttribute('aria-label') || node.title || '')
      .filter(Boolean)
  })()`)
}

/**
 * Hover one entry, then open its row menu and return the menu labels.
 *
 * Hovering first matters: the row actions only become clickable once the row
 * is hovered, and the menu itself is portal-rendered by the host's context-menu
 * service, so it is located by role rather than by DOM ancestry.
 */
async function openRowMenu(page, entryPath, index = 0) {
  const view = pane(index)
  const point = await evaluate(page, `(() => {
    const row = [...${view.panel}.querySelectorAll('[data-sdh-files-row]')]
      .find((node) => node.getAttribute('data-sdh-files-path') === ${JSON.stringify(entryPath)})
    if (!row) throw new Error('entry not found: ' + ${JSON.stringify(entryPath)})
    const rect = row.getBoundingClientRect()
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
  })()`)
  await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: point.x, y: point.y })
  await evaluate(page, `(() => {
    const row = [...${view.panel}.querySelectorAll('[data-sdh-files-row]')]
      .find((node) => node.getAttribute('data-sdh-files-path') === ${JSON.stringify(entryPath)})
    const more = row.querySelector('.dsh-ssh-workbench-row-more')
    if (!more) throw new Error('row menu button not found')
    more.click()
    return true
  })()`)
  await waitFor(page, `document.querySelectorAll('[role="menuitem"]').length > 0`, { label: 'row menu' })
  return evaluate(page, `[...document.querySelectorAll('[role="menuitem"]')].map((node) => node.innerText.trim())`)
}

/**
 * Open a remote resource in a new workbench tab.
 *
 * The workbench keeps a single file pane: it follows whichever tab is active,
 * so the signal that the remote tab took over is the path bar switching to that
 * server's login home — not a second header appearing.
 */
async function openRemoteTab(page, server) {
  const before = await readPath(page)
  await click(page, '.dsh-ssh-workbench-wb-add[aria-haspopup="menu"]')
  await waitFor(page, `document.body.innerText.includes(${JSON.stringify(server)})`, { label: `menu entry ${server}` })
  const point = await evaluate(page, `(() => {
    const nodes = [...document.querySelectorAll('[role="menuitem"], .dsh-ssh-workbench-select-item')]
    const node = nodes.find((entry) => entry.innerText.trim() === ${JSON.stringify(server)})
    if (!node) return null
    const rect = node.getBoundingClientRect()
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
  })()`)
  assert(point, `could not locate the ${server} tab menu entry`)
  await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: point.x, y: point.y, button: 'left', clickCount: 1 })
  await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: point.x, y: point.y, button: 'left', clickCount: 1 })
  await waitFor(page, `(() => {
    const bar = document.querySelector('[data-sdh-files-header] [role="button"][title]')
    return Boolean(bar) && bar.title !== ${JSON.stringify(before)}
  })()`, { timeoutMs: 30000, label: `remote pane for ${server}` })
}

// ── scenarios ──────────────────────────────────────────────────────────────

const scenarios = []

function scenario(name, run) {
  scenarios.push({ name, run })
}

scenario('workbench file pane exposes the documented toolbar', async ({ page }) => {
  await openWorkbench(page)
  const labels = await toolbarOf(page)
  assert(labels.length >= 6, `toolbar looks empty: ${JSON.stringify(labels)}`)
  for (const expected of ['后退', '回到根目录', '上传', '多选', '新建文件夹', '显示隐藏文件', '刷新', '列表视图', '网格视图']) {
    assert(labels.includes(expected), `toolbar is missing ${expected}: ${JSON.stringify(labels)}`)
  }
  // Order: the view switch trails the tools it complements. Local panes have no
  // search or transfer history, so it should sit right after refresh there.
  const refreshAt = labels.indexOf('刷新')
  const listAt = labels.indexOf('列表视图')
  assert(listAt > refreshAt, `view switch is not after refresh: ${JSON.stringify(labels)}`)
  assertEqual(labels.indexOf('网格视图'), listAt + 1, 'the two view buttons are not adjacent')
})

scenario('remote pane places the view switch after the transfer history', async ({ page, server }) => {
  await openWorkbench(page)
  await openRemoteTab(page, server)
  const labels = await toolbarOf(page, -1)
  for (const expected of ['刷新', '传输记录', '列表视图', '网格视图']) {
    assert(labels.includes(expected), `remote toolbar is missing ${expected}: ${JSON.stringify(labels)}`)
  }
  const historyAt = labels.indexOf('传输记录')
  const listAt = labels.indexOf('列表视图')
  assert(listAt > historyAt, `view switch is not after transfer history: ${JSON.stringify(labels)}`)
  assertEqual(labels.indexOf('网格视图'), listAt + 1, 'the two view buttons are not adjacent')
})

scenario('list and grid views switch and persist', async ({ page, fixture }) => {
  await openWorkbench(page)
  await navigateTo(page, fixture.root)
  await evaluate(page, `window.localStorage.removeItem('dsh-ssh-workbench.files.viewMode')`)

  const listCount = (await entriesOf(page)).length
  assert(listCount >= 4, `fixture listing looks wrong: ${JSON.stringify(await entriesOf(page))}`)

  await setView(page, 'grid')
  const tiles = await evaluate(page, `document.querySelectorAll('.dsh-ssh-workbench-files-tile').length`)
  assert(tiles >= listCount, `grid rendered ${tiles} tiles for ${listCount} entries`)
  assertEqual(await evaluate(page, `window.localStorage.getItem('dsh-ssh-workbench.files.viewMode')`), 'grid', 'grid mode was not persisted')

  await setView(page, 'list')
  const rows = await evaluate(page, `document.querySelectorAll('.dsh-ssh-workbench-files-row').length`)
  assert(rows >= listCount, `list rendered ${rows} rows for ${listCount} entries`)
  assertEqual(await evaluate(page, `window.localStorage.getItem('dsh-ssh-workbench.files.viewMode')`), 'list', 'list mode was not persisted')
})

scenario('breadcrumbs walk into a directory and back', async ({ page, fixture }) => {
  await openWorkbench(page)
  await navigateTo(page, fixture.root)
  // The path bar settles before the listing arrives, so scanning immediately
  // can see an empty pane and report a missing fixture directory.
  const sub = await waitFor(page, `(() => {
    const rows = [...${pane().panel}.querySelectorAll('[data-sdh-files-row]')]
    const dir = rows.find((node) => node.getAttribute('data-sdh-files-row') === 'dir')
    return dir ? { name: dir.getAttribute('data-sdh-files-path').split(/[\\\\/]/).filter(Boolean).at(-1), path: dir.getAttribute('data-sdh-files-path'), type: 'dir' } : null
  })()`, { label: 'fixture listing' })
  assert(sub, 'fixture has no directory to enter')

  await clickEntry(page, sub.path)
  await waitFor(page, `(() => {
    const panel = ${pane().panel}
    const paths = [...panel.querySelectorAll('[data-sdh-files-row]')].map((node) => node.getAttribute('data-sdh-files-path'))
    return paths.length > 0 && !paths.includes(${JSON.stringify(sub.path)})
  })()`, { label: `enter ${sub.name}` })
  assertEqual(await readPath(page), sub.path, 'path bar did not follow the navigation')

  await click(page, 'button[aria-label="后退"]')
  await waitFor(page, `(() => {
    const panel = ${pane().panel}
    const paths = [...panel.querySelectorAll('[data-sdh-files-row]')].map((node) => node.getAttribute('data-sdh-files-path'))
    return paths.includes(${JSON.stringify(sub.path)})
  })()`, { label: 'navigate back' })
  assertEqual(await readPath(page), fixture.root, 'path bar did not restore the parent directory')
})

scenario('grid tiles reveal row actions on hover', async ({ page, fixture }) => {
  await openWorkbench(page)
  await navigateTo(page, fixture.root)
  await setView(page, 'grid')

  // The first tile is the ".." parent entry, which carries no row actions.
  const tile = `(() => [...${pane().panel}.querySelectorAll('.dsh-ssh-workbench-files-tile')].find((node) => node.querySelector('.dsh-ssh-workbench-row-actions')))()`
  assertEqual(await evaluate(page, `getComputedStyle(${tile}.querySelector('.dsh-ssh-workbench-row-actions')).opacity`), '0', 'row actions should start hidden')

  const point = await evaluate(page, `(() => {
    const rect = ${tile}.getBoundingClientRect()
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
  })()`)
  await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: point.x, y: point.y })
  await waitFor(page, `getComputedStyle(${tile}.querySelector('.dsh-ssh-workbench-row-actions')).opacity === '1'`, { label: 'hover reveal' })

  const boxes = await evaluate(page, `(() => {
    const nodes = [...${tile}.querySelectorAll('.dsh-ssh-workbench-row-actions button')]
    return nodes.map((node) => {
      const rect = node.getBoundingClientRect()
      return { x: Math.round(rect.x), size: [Math.round(rect.width), Math.round(rect.height)], label: node.getAttribute('aria-label') }
    })
  })()`)
  assertEqual(boxes.length, 2, `expected two row actions, got ${JSON.stringify(boxes)}`)
  assert(boxes[0].x < boxes[1].x, `@ action should sit left of the menu action: ${JSON.stringify(boxes)}`)
  for (const box of boxes) assertEqual(box.size.join('x'), '24x24', `row action is not 24x24: ${JSON.stringify(box)}`)
})

scenario('destructive dialogs use the DSH button primitive', async ({ page, fixture }) => {
  await openWorkbench(page)
  await navigateTo(page, fixture.root)
  await setView(page, 'list')
  const victim = (await entriesOf(page)).find((entry) => entry.name === FIXTURE_FILES.plain)
  assert(victim, 'fixture is missing plain.txt')

  const menu = await openRowMenu(page, victim.path)
  const deleteAt = menu.findIndex((label) => label === '删除')
  assert(deleteAt >= 0, `no delete entry in the row menu: ${JSON.stringify(menu)}`)
  await click(page, '[role="menuitem"]', { index: deleteAt })
  await waitFor(page, `Boolean(document.querySelector('[data-sdh-modal]'))`, { label: 'confirm dialog' })

  const buttons = await evaluate(page, `(() => {
    const modal = document.querySelector('[data-sdh-modal]')
    return [...modal.querySelectorAll('button')].map((node) => {
      const rect = node.getBoundingClientRect()
      return {
        text: node.innerText.trim(),
        className: node.className,
        height: Math.round(rect.height),
        padding: getComputedStyle(node).padding,
      }
    })
  })()`)
  const action = buttons.find((entry) => /删除/.test(entry.text))
  assert(action, `confirm dialog has no delete button: ${JSON.stringify(buttons)}`)
  assertEqual(action.height, 36, 'DSH buttons are 36px tall')
  assertEqual(action.padding, '0px 14px', 'DSH buttons use 14px horizontal padding')
  // The ghost/danger pair was replaced by the host primitive; those bespoke
  // classes must not come back.
  for (const button of buttons) {
    assert(!/dsh-ssh-workbench-button-ghost|dsh-ssh-workbench-button-danger/.test(button.className),
      `dialog still uses a bespoke button: ${button.className}`)
  }
  // Cancel out — the smoke run must never delete fixture files.
  await press(page, 'Escape')
  await waitFor(page, `!document.querySelector('[data-sdh-modal]')`, { label: 'dialog closed' })
  assertEqual((await entriesOf(page)).some((entry) => entry.name === FIXTURE_FILES.plain), true, 'cancel removed the file')
})

scenario('markdown preview renders in the viewer', async ({ page, fixture }) => {
  await openWorkbench(page)
  await navigateTo(page, fixture.root)
  await setView(page, 'list')
  const doc = (await entriesOf(page)).find((entry) => entry.name === FIXTURE_FILES.markdown)
  assert(doc, 'fixture is missing alpha.md')

  await clickEntry(page, doc.path)
  await waitFor(page, `Boolean(document.querySelector('[data-sdh-file-viewer]'))`, { label: 'preview viewer' })
  await waitFor(page, `document.querySelector('[data-sdh-file-viewer]').innerText.includes('Fixture markdown')`, { label: 'markdown body' })
  assertEqual(await evaluate(page, `document.querySelectorAll('[data-sdh-file-viewer] h1').length > 0`), true, 'markdown heading did not render')
  await press(page, 'Escape')
})

scenario('grid thumbnails decode real images and skip oversized files', async ({ page, fixture }) => {
  await openWorkbench(page)
  await navigateTo(page, fixture.root)
  await setView(page, 'grid')

  const photo = await waitFor(page, `(() => {
    const panel = ${pane().panel}
    const tile = [...panel.querySelectorAll('[data-sdh-files-row="file"]')]
      .find((node) => /photo\\.png$/.test(node.getAttribute('data-sdh-files-path')))
    if (!tile) return null
    const img = tile.querySelector('img.dsh-ssh-workbench-files-tile-thumb')
    if (!img || !img.complete || !img.naturalWidth) return null
    return { src: img.src, width: img.naturalWidth, height: img.naturalHeight, fit: getComputedStyle(img).objectFit }
  })()`, { timeoutMs: 30000, label: 'photo thumbnail' })
  assert(photo.src.startsWith('blob:'), `thumbnail is not a blob URL: ${photo.src.slice(0, 40)}`)
  assertEqual(photo.width, 120, 'thumbnail decoded the wrong image width')
  assertEqual(photo.fit, 'cover', 'thumbnails should be cropped with object-fit: cover')

  // huge.png is 6.4 MB: over the 2 MiB budget, so it must fall back to a type
  // icon without ever fetching the bytes.
  const oversized = await evaluate(page, `(() => {
    const panel = ${pane().panel}
    const tile = [...panel.querySelectorAll('[data-sdh-files-row="file"]')]
      .find((node) => /huge\\.png$/.test(node.getAttribute('data-sdh-files-path')))
    if (!tile) return null
    return {
      hasThumb: Boolean(tile.querySelector('img.dsh-ssh-workbench-files-tile-thumb')),
      hasPlaceholder: Boolean(tile.querySelector('[data-sdh-thumb-path]')),
    }
  })()`)
  assert(oversized, 'fixture is missing huge.png')
  assertEqual(oversized.hasThumb, false, 'an oversized image still produced a thumbnail')
  assertEqual(oversized.hasPlaceholder, false, 'an oversized image is still queued for a thumbnail fetch')
})

scenario('remote pane resolves the login home instead of the filesystem root', async ({ page, server }) => {
  await openWorkbench(page)
  await openRemoteTab(page, server)
  const remotePath = await readPath(page, -1)
  assert(remotePath.startsWith('/'), `remote path bar shows ${JSON.stringify(remotePath)}`)
  assert(remotePath !== '/', `remote pane fell back to the filesystem root: ${remotePath}`)
  // The path bar settles before the SFTP listing arrives; wait for the pane to
  // stop showing its loading state instead of sampling entries immediately.
  const listed = await waitFor(page, `(() => {
    const panel = ${pane().panel}
    const rows = [...panel.querySelectorAll('[data-sdh-files-row]')]
    return rows.length > 0 ? rows.map((node) => node.getAttribute('data-sdh-files-path')) : null
  })()`, { timeoutMs: 30000, label: 'remote listing' })
  assert(listed.length > 0, 'remote pane listed nothing')
  const error = await evaluate(page, `(() => {
    const panel = ${pane(-1).panel}
    const node = panel.querySelector('.dsh-ssh-workbench-error')
    return node ? node.innerText.trim() : ''
  })()`)
  assertEqual(error, '', `remote pane reported an error: ${error}`)
})

scenario('remote grid renders image thumbnails over SFTP', async ({ page, server }) => {
  await openWorkbench(page)
  await openRemoteTab(page, server)

  // Wait for the SFTP listing: the path bar settles before the entries arrive,
  // and scanning too early would silently report "no image" on a server that
  // has one. The remote fixture lives in the login home; skip cleanly when the
  // target has no image (the harness must not create files on a real server).
  const listing = await waitFor(page, `(() => {
    const rows = [...${pane(-1).panel}.querySelectorAll('[data-sdh-files-row]')]
    return rows.length > 0 ? rows.map((node) => node.getAttribute('data-sdh-files-path')) : null
  })()`, { timeoutMs: 30000, label: 'remote listing' })
  const hasImage = listing.some((entryPath) => /\.(png|jpe?g|webp|gif|bmp|ico)$/i.test(entryPath))
  if (!hasImage) {
    console.log(`    (skipped: no image file in ${server}'s login home)`)
    return
  }

  await setView(page, 'grid', -1)
  const thumb = await waitFor(page, `(() => {
    const panel = ${pane(-1).panel}
    const img = panel.querySelector('img.dsh-ssh-workbench-files-tile-thumb')
    if (!img || !img.complete || !img.naturalWidth) return null
    return { src: img.src, width: img.naturalWidth, height: img.naturalHeight }
  })()`, { timeoutMs: 40000, label: 'remote thumbnail' })
  assert(thumb.src.startsWith('blob:'), `remote thumbnail is not a blob URL: ${thumb.src.slice(0, 40)}`)
  assert(thumb.width > 0 && thumb.height > 0, 'remote thumbnail decoded to zero size')
})

/**
 * The "dead resource" scenario needs a target that really cannot be reached.
 * Which server that is depends on the network the suite runs in, so it is opt-in
 * through DSH_UI_UNREACHABLE=<name>; without it the scenario reports a skip.
 */
scenario('a dead resource shows progress and then a bounded timeout', async ({ page }) => {
  const dead = process.env.DSH_UI_UNREACHABLE || ''
  if (!dead) {
    console.log('    (skipped: set DSH_UI_UNREACHABLE=<server> to run this one)')
    return
  }

  await openWorkbench(page)
  const tabsBefore = await evaluate(page, `document.querySelectorAll('.dsh-ssh-workbench-wb-tab').length`)

  await click(page, '.dsh-ssh-workbench-wb-add[aria-haspopup="menu"]')
  const point = await waitFor(page, `(() => {
    const nodes = [...document.querySelectorAll('[role="menuitem"], .dsh-ssh-workbench-select-item')]
    const node = nodes.find((entry) => entry.innerText.trim() === ${JSON.stringify(dead)})
    if (!node) return null
    const rect = node.getBoundingClientRect()
    if (!rect.width || !rect.height) return null
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
  })()`, { label: `menu entry ${dead}` })
  await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: point.x, y: point.y, button: 'left', clickCount: 1 })
  await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: point.x, y: point.y, button: 'left', clickCount: 1 })

  // First beat: the strip must acknowledge the click immediately, long before
  // ssh2 gives up on the handshake (~15s).
  const pending = await waitFor(page, `(() => {
    const node = document.querySelector('[data-sdh-wb-opening]')
    return node ? node.innerText.trim() : null
  })()`, { timeoutMs: 3000, label: 'pending open indicator' })
  assert(pending.includes(dead), `pending indicator does not name the target: ${pending}`)
  const tabsDuring = await evaluate(page, `document.querySelectorAll('.dsh-ssh-workbench-wb-tab').length`)
  assertEqual(tabsDuring, tabsBefore, 'a dead resource must not create a tab')

  // Second beat: the wait ends with a localized message instead of silence.
  // ssh2's own handshake deadline (~15s) usually beats the client's 20s budget,
  // so either wording passes — one is "无法连接该资源：<detail>", the other is
  // the client-side "连接 <name> 超时（20 秒）". The ssh2 detail stays inside the
  // localized envelope on purpose (it helps when debugging a real host).
  const alertText = await waitFor(page, `(() => {
    const node = document.querySelector('[data-sdh-workbench-page] [role="alert"]')
    return node && node.innerText.trim() ? node.innerText.trim() : null
  })()`, { timeoutMs: 30000, label: 'open failure alert' })
  assert(
    /无法连接该资源/.test(alertText) || /连接 .* 超时/.test(alertText),
    `open failure is not localized: ${alertText}`,
  )

  // And the pending indicator must be gone, or the strip would lie forever.
  await waitFor(page, `!document.querySelector('[data-sdh-wb-opening]')`, { label: 'pending indicator cleared' })
})

// ── runner ─────────────────────────────────────────────────────────────────

async function main() {
  const filters = process.argv.slice(2)
  const selected = filters.length
    ? scenarios.filter((entry) => filters.some((filter) => entry.name.includes(filter)))
    : scenarios
  if (selected.length === 0) {
    console.error(`no scenario matched ${JSON.stringify(filters)}`)
    process.exit(1)
  }

  fs.mkdirSync(ARTIFACTS, { recursive: true })
  const server = process.env.DSH_UI_SERVER || 'aly'
  const session = await connect()
  const fixture = createFixtures()
  console.log(`DSH UI smoke — ${session.authority}, ${selected.length} scenario(s), fixtures at ${fixture.root}\n`)

  const browser = await launchBrowser({ headless: process.env.DSH_UI_HEADLESS !== '0' })
  const page = await attachPage(browser)
  await openApp(browser, page, session)

  let failed = 0
  for (const entry of selected) {
    const started = Date.now()
    // Reload before every scenario: the workbench keeps its tabs and the file
    // pane keeps its directory, so a scenario that opened a remote tab would
    // otherwise hand the next one a pane pointing at the wrong server.
    await page.send('Page.navigate', { url: `http://${session.authority}/` })
    await waitFor(page, `document.body.innerText.length > 60`, { label: 'app reload' })
    try {
      await entry.run({ page, browser, session, server, fixture })
      console.log(`  ok    ${entry.name} (${Date.now() - started}ms)`)
    } catch (error) {
      failed += 1
      const name = entry.name.replace(/[^a-z0-9]+/gi, '-').slice(0, 60)
      const shot = await screenshot(page, ARTIFACTS, name).catch(() => null)
      console.log(`  FAIL  ${entry.name} (${Date.now() - started}ms)`)
      console.log(`        ${error.message}`)
      if (shot) console.log(`        screenshot: ${shot}`)
    }
  }

  await shutdown(browser, page)
  if (process.env.DSH_UI_KEEP === '1') {
    console.log(`\nfixtures kept at ${fixture.root} (DSH_UI_KEEP=1)`)
  } else {
    removeFixtures(fixture)
  }
  console.log(`\n${failed ? 'FAILED' : 'PASSED'} — ${selected.length - failed}/${selected.length} passed`)
  if (failed) process.exitCode = 1
}

main().catch((error) => {
  console.error(`harness error: ${error.stack || error.message}`)
  process.exit(1)
})
