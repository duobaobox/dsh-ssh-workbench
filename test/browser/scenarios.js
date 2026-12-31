'use strict'

const report = document.querySelector('#result')
const errors = []
function fail(error) {
  errors.push(error?.stack || String(error))
  report.textContent = 'FAIL: ' + errors.join('\n')
}
window.onerror = (message, url, line, col, error) => fail(error || message)
window.onunhandledrejection = event => fail(event.reason)

const requests = []
let writeGate, large = false
const polls = []
let endPty = false, ptySeq = 0
window.fetch = async (url, options) => {
  const data = JSON.parse(options.body || '{}')
  const route = url.replace(/^\/dsh-ssh-workbench\//, '')
  requests.push({ route, ...data })
  const result = value => Response.json({ result: value })
  if (route.startsWith('terminal/read?')) {
    polls.push(new URLSearchParams(route.split('?')[1]).get('session'))
    if (polls.at(-1) === 'pty1') return result({ data: '\x1b]7;file://one.test/linked\x07', cursor: polls.length, exited: endPty })
    return result({ data: 'sample', cursor: polls.length })
  }
  switch (route) {
    case 'terminal/input': case 'terminal/close': case 'terminal/resize': return result({})
    case 'sftp/remove': return result({ removed: true })
    case 'terminal/open': return result({ session: `pty${++ptySeq}` })
    case 'localfs/root': return result({ root: '/local' })
    case 'sftp/home': return result({ home: '/' })
    case 'servers': return Response.json({ servers: ['one', 'two', 'three'].map(id => ({ id, name: id, host: id + ".test", port: 22, username: "user" })) })
    case 'server/warm': return result({})
    case 'sftp/list': {
      if (data.batch) return result([])
      if (large) return result(Array.from({ length: 10000 }, (_, i) => { const name = 'item-' + String(i).padStart(5, '0'); return { name, path: '/' + name, type: 'file', size: i } }))
      const name = data.ref + (data.path === '/' ? '-folder' : '-child')
      return result([{ type: 'dir', name, path: data.path.replace(/\/$/, '') + '/' + name }])
    }
    case 'sftp/stage':
      if (data.action === 'create') return result({ stage: { targetPath: data.targetPath, size: data.size }, session: 'upload' })
      if (data.action === 'commit') return result({ committed: true })
      if (data.action === 'checkpoint') return result({ ...data.stage, part: {} })
      break
    case 'sftp/write-chunk': await writeGate; return result({ bytes: atob(data.contentBase64).length })
    case 'sftp/close-write': return result({})
  }
  fail('Unexpected request: ' + JSON.stringify(requests.at(-1)))
  return Response.error()
}

function check(condition, message) {
  if (!condition) throw new Error(message)
}
async function until(condition, label) {
  for (let i = 0; i < 200; i++) {
    if (condition()) return
    await new Promise(resolve => setTimeout(resolve, 10))
  }
  throw new Error('Timeout: ' + label + ' requests=' + JSON.stringify(requests))
}
async function stressDownload(createDownloadActions, filesTransferPercent) {
  const chunk = 2 * 1024 * 1024, size = 129 * chunk
  const base64 = btoa('x'.repeat(chunk)), positions = new Set()
  let closed = false, record, error, active = 0, peak = 0
  window.showSaveFilePicker = async () => ({ createWritable: async () => ({
    async write({ position, data }) {
      check(position % chunk === 0 && position < size && data.length === chunk, 'stream chunk')
      active++; peak = Math.max(active, peak)
      await Promise.resolve()
      active--; positions.add(position)
    },
    async close() { closed = true },
  }) })
  const noop = () => {}
  const { downloadFile } = createDownloadActions({ server: 'one', t: key => key, setNotice: noop, setBusy: noop, setError: msg => { error = msg },
    beginTransfer: noop, patchTransfer: noop, endTransfer: noop, transferProgress: filesTransferPercent, pushRecord: row => { record = row },
    filesPost: async route => ({ result: route === '/sftp/open-read' ? { session: 'fake', size } : { base64 } }) })
  await downloadFile({ type: 'file', path: '/large', name: 'large', size })
  check(!error && closed && record.status === 'completed' && record.bytes === size && positions.size === 129 && peak <= 4, 'large download failed: ' + error)
  return `258 MiB streaming (${positions.size} writes, peak ${peak})`
}

async function run({ RemoteFilesPanel, SshGuideEntry, WorkbenchPage, WorkbenchTerminal, createDownloadActions, filesTransferPercent }) {
  const h = React.createElement
  const root = ReactDOM.createRoot(document.querySelector('main'))
  let opened
  const useTabInfo = () => ({ tab: { actions: { openTab: (...args) => { opened = args } } } })
  const panel = (id, controlledServer) => h('section', { id, style: { height: 500, width: 600 } },
    h(RemoteFilesPanel, { controlledServer, hideServerPicker: true }))
  const render = server => root.render(h(React.Fragment, null,
    h(SshGuideEntry, { useTabInfo }), panel('left', 'one'), panel('right', server)))
  render('two')
  await until(() => document.body.textContent.includes('one-folder') && document.body.textContent.includes('two-folder'), 'both listings')
  document.querySelector('[aria-label="guide.title"]').click()
  check(opened?.[0] === 'sdh-servers' && opened[1]?.replaceTab === true, 'guide must replace the current tab')

  const left = document.querySelector('#left')
  const right = document.querySelector('#right')
  const button = (pane, key) => pane.querySelector(`button[aria-label="files.${key}"]`)
  const input = pane => pane.querySelector('input[type=file]')
  const pickers = []
  document.addEventListener('click', event => {
    if (!event.target.matches('input[type=file]')) return
    event.preventDefault() // No operating system dialog or file-system access.
    pickers.push(event.target)
  }, true)
  function select(pane) {
    const transfer = new DataTransfer()
    transfer.items.add(new File(['abc'], 'demo.txt'))
    input(pane).files = transfer.files
    input(pane).dispatchEvent(new Event('change', { bubbles: true }))
    check(!input(pane).files.length, 'selection must reset for same-file retries')
  }
  button(left, 'upload').click()
  button(right, 'upload').click()
  check(pickers.length === 2 && pickers[0] === input(left) && pickers[1] === input(right), 'wrong panel picker')

  async function rejectSelection(pane) {
    const before = requests.length
    select(pane)
    await until(() => pane.querySelector('[role=alert]')?.textContent === 'files.targetChanged', 'target changed warning')
    check(requests.length === before, 'stale selection initiated a request')
  }
  right.querySelector('.dsh-ssh-workbench-files-row').click()
  await until(() => right.textContent.includes('two-child'), 'open folder')
  check(left.textContent.includes('one-folder') && button(left, 'back').disabled, 'navigation leaked into left pane')
  await rejectSelection(right)
  button(right, 'back').click()
  await until(() => right.textContent.includes('two-folder') && !right.querySelector('[role=alert]'), 'back')
  button(right, 'upload').click()
  render('three')
  await until(() => right.textContent.includes('three-folder'), 'switch server')
  check(input(right) === pickers[2], 'server change must exercise the same picker')
  await rejectSelection(right)

  // The original left intent must survive both changes to the other pane.
  select(left)
  await until(() => left.textContent.includes('files.transferStatusCompleted'), 'successful upload')
  const writes = requests.filter(r => !['servers', 'server/warm', 'sftp/list'].includes(r.route))
  const [create, chunk, close, commit] = writes
  check(writes.length === 4 && create.action === 'create' && create.ref === 'one' && create.targetPath === '/demo.txt' &&
    chunk.route === 'sftp/write-chunk' && chunk.session === 'upload' && atob(chunk.contentBase64) === 'abc' &&
    close.route === 'sftp/close-write' && !close.abort && commit.action === 'commit' && commit.ref === 'one',
  'unexpected transfer: ' + JSON.stringify(writes))
  const named = (parent, key) => Array.from(parent.querySelectorAll('button')).find(node => node.textContent === key)
  button(left, 'places').click()
  await until(() => named(left, 'files.favoriteAdd') && !named(left, 'files.favoriteAdd').disabled, 'favorite enabled')
  named(left, 'files.favoriteAdd').click()
  await until(() => named(left, 'files.favoriteRemove'), 'favorite saved')
  left.querySelector('[data-sdh-modal] button[aria-label]').click()
  button(right, 'places').click()
  await until(() => named(right, 'files.favoriteAdd'), 'isolated favorites')
  right.querySelector('[data-sdh-modal] button[aria-label]').click()
  button(left, 'batch').click()
  await until(() => left.querySelector('[role=checkbox]'), 'batch selection')
  left.querySelector('[role=checkbox]').click()
  await until(() => left.querySelector('[aria-checked=true]'), 'list selection')
  button(left, 'viewGrid').click()
  await until(() => left.querySelector('[data-sdh-files-layout=grid] [aria-checked=true]'), 'grid selection')
  named(left, 'files.delete').click()
  await until(() => named(left, 'files.cancel'), 'delete review')
  named(left, 'files.cancel').click()
  await until(() => !left.querySelector('[data-sdh-modal]'), 'dismiss review')
  check(!requests.some(r => r.route === 'sftp/remove'), 'unexpected delete')
  named(left, 'files.delete').click()
  await until(() => named(left, 'files.confirm'), 'confirm delete')
  named(left, 'files.confirm').click()
  await until(() => requests.some(r => r.route === 'sftp/remove' && r.batch && r.path === '/one-folder'), 'approved batch')
  await until(() => !button(left, 'upload').disabled, 'ready after batch')
  button(right, 'history').click()
  await until(() => right.querySelector('[data-sdh-transfer-direction=delete] details'), 'shared batch log')
  let release
  writeGate = new Promise(resolve => { release = resolve })
  button(left, 'upload').click(); select(left)
  await until(() => right.querySelector('[data-sdh-job]') && requests.filter(r => r.route === 'sftp/write-chunk').length === 2, 'cross-panel live job')
  root.render(h(React.Fragment, null, h(SshGuideEntry, { useTabInfo }), null, panel('right', 'three')))
  await until(() => !document.querySelector('#left'), 'owner detached')
  check(right.querySelector('[data-sdh-job]').textContent.includes('one'), 'job lost its original destination')
  right.querySelector('[data-sdh-job] button').click()
  release()
  await until(() => !right.querySelector('[data-sdh-job]') && right.querySelector('[data-sdh-transfer-status=cancelled]'), 'remote cancellation')
  check(requests.filter(r => r.action === 'commit').length === 1, 'cancelled job published')
  button(right, 'history').click()
  large = true
  button(right, 'refresh').click()
  await until(() => right.textContent.includes('item-00000'), 'large directory')
  const count = () => right.querySelectorAll('[data-sdh-files-row]').length
  const peak = count()
  check(peak < 100, 'unbounded list')
  right.querySelector('[data-sdh-files-row]').dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }))
  await until(() => document.activeElement?.textContent.includes('item-09999'), 'virtual end focus')
  button(right, 'viewGrid').click()
  await until(() => right.querySelector('[data-sdh-files-layout=grid] [data-sdh-files-row]'), 'large grid')
  const grid = count()
  check(grid < 150, 'unbounded grid')
  const terms = Array.from({ length: 6 }, () => ({}))
  const show = index => root.render(h('div', null, terms.map((link, i) => h('section', { key: i, style: { display: i === index ? 'flex' : 'none', height: 260 } }, h(WorkbenchTerminal, { link, active: i === index, sessionId: 'test' + i })))))
  show(0)
  await until(() => polls.length && terms.every(link => link.insert), '6 xterm mounts')
  check(polls.every(id => id === 'test0'), 'inactive term polled')
  show(5)
  await until(() => polls.filter(id => id === 'test5').length >= 3, 'tab switch')
  check(polls.slice(polls.indexOf('test5')).every(id => id === 'test5'), 'background tab still polling')
  check(!terms[0].insert('ignore') && terms[5].insert('cd /tmp'), 'command routed to wrong terminal')
  await until(() => requests.some(r => r.route === 'terminal/input' && r.session === 'test5' && r.data === 'cd /tmp'), 'terminal draft')
  large = false
  root.render(h(WorkbenchPage, { openRequest: { seq: 1, server: 'one' } }))
  await until(() => document.querySelector('label input[type=checkbox]') && polls.includes('pty1'), 'open workbench')
  document.querySelector('label input[type=checkbox]').click()
  await until(() => requests.some(r => r.route === 'sftp/list' && r.path === '/linked'), 'OSC 7 follow')
  await until(() => document.querySelector('[aria-label="workbench.terminalCd"]:not(:disabled)'), 'linked directory ready')
  document.querySelector('[aria-label="workbench.terminalCd"]').click()
  await until(() => requests.some(r => r.route === 'terminal/input' && r.session === 'pty1' && r.data === "cd '/linked'"), 'safe cd')
  endPty = true
  await until(() => named(document, 'workbench.reconnect'), 'show reconnect')
  named(document, 'workbench.reconnect').click()
  await until(() => polls.includes('pty2'), 'new PTY')
  check(document.querySelectorAll('.dsh-ssh-workbench-wb-term').length === 2, 'lost terminal history')
  check(!requests.some(r => r.route === 'terminal/input' && r.session === 'pty2'), 'replayed input')
  check(requests.filter(r => r.route === 'terminal/open').every(r => r.expectedTarget?.host === 'one.test'), 'unbound target')
  root.unmount()
  const summary = await stressDownload(createDownloadActions, filesTransferPercent)
  if (!errors.length) report.textContent = `PASS: guide, isolated pickers, stale targets, upload, favorites, batch review, detached cancellation, 10000 entries (${peak} list/${grid} grid mounted), 6 terminals, OSC 7 follow, fresh reconnect, ${summary}`
}

window.__ModuleLoader__ = {
  load({ factory }) {
    const modules = { react: React, 'react-dom': ReactDOM }
    run(factory(name => modules[name])).catch(fail)
  },
}
