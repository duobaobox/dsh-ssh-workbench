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
    case 'known-hosts': case 'prefs': return Response.json({})
    case 'state': return Response.json({ servers: [{ id: 'demo', name: '192.0.2.9', host: '192.0.2.9', port: 22, username: 'private-user', hostname: 'internal-name', authType: 'password', credentialConfigured: true }] })
    case 'server/credential/reveal': return Response.json({ password: 'fixture' })
    case 'terminal/input': case 'terminal/close': case 'terminal/resize': return result({})
    case 'sftp/remove': return result({ removed: true })
    case 'sftp/mkdir': return result({ path: data.path })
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

async function run({ ServersManager, RemoteFilesPanel, SshGuideEntry, WorkbenchPage, WorkbenchTerminal, createDownloadActions, filesTransferPercent }) {
  const h = React.createElement
  const root = ReactDOM.createRoot(document.querySelector('main'))
  let opened
  const useTabInfo = () => ({ tab: { actions: { openTab: (...args) => { opened = args } } } })
  const panel = (id, controlledServer) => h('section', { id, style: { height: 500, width: id === 'left' ? 375 : 600 } },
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
  const named = (parent, key) => Array.from(parent.querySelectorAll('button')).find(node => node.textContent === key)
  async function chooseUpload(pane, key = 'upload') {
    button(pane, 'uploadMenu').click()
    await until(() => named(pane, 'files.' + key), 'upload choices')
    named(pane, 'files.' + key).click()
    await until(() => !pane.querySelector('[data-sdh-upload-options]'), 'close choices')
  }
  await chooseUpload(left)
  await chooseUpload(right)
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
  await chooseUpload(right)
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
  button(left, 'places').click()
  await until(() => named(left, 'files.favoriteAdd') && !named(left, 'files.favoriteAdd').disabled, 'favorite enabled')
  named(left, 'files.favoriteAdd').click()
  await until(() => named(left, 'files.favoriteRemove'), 'favorite saved')
  left.querySelector('[data-sdh-modal] button[aria-label]').click()
  button(right, 'places').click()
  await until(() => named(right, 'files.favoriteAdd'), 'isolated favorites')
  right.querySelector('[data-sdh-modal] button[aria-label]').click()
  await chooseUpload(left, 'folderUpload')
  const folderPicker = left.querySelector('input[webkitdirectory]')
  check(pickers.at(-1) === folderPicker, 'folder picker not opened')
  const folderData = new DataTransfer()
  const localFile = new File(['demo'], 'inside.txt')
  Object.defineProperty(localFile, 'webkitRelativePath', { value: 'Local/inside.txt' })
  folderData.items.add(localFile)
  folderPicker.files = folderData.files
  folderPicker.dispatchEvent(new Event('change', { bubbles: true }))
  await until(() => left.textContent.includes('Local/inside.txt') && named(left, 'files.cancel'), 'independent folder review')
  named(left, 'files.cancel').click()
  await until(() => !left.querySelector('[data-sdh-modal]'), 'cancel folder')
  await chooseUpload(left, 'folderUpload')
  const retryData = new DataTransfer(); retryData.items.add(localFile)
  folderPicker.files = retryData.files
  folderPicker.dispatchEvent(new Event('change', { bubbles: true }))
  await until(() => named(left, 'files.confirm'), 'folder confirmation')
  named(left, 'files.confirm').click()
  await until(() => requests.some(r => r.batch && r.action === 'commit' && r.ref === 'one' && r.stage.targetPath === '/Local/inside.txt') && !button(left, 'batch').disabled, 'folder committed outside selection')
  button(left, 'batch').click()
  await until(() => left.querySelector('[role=checkbox]'), 'batch selection')
  check(!button(left, 'uploadMenu') && !named(left, 'files.folderUpload') && !input(left), 'uploads available in selection mode')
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
  await until(() => button(left, 'uploadMenu') && !button(left, 'uploadMenu').disabled, 'ready after batch')
  button(right, 'history').click()
  await until(() => right.querySelector('[data-sdh-transfer-direction=delete] details'), 'shared batch log')
  const history = right.querySelector('[data-sdh-transfer-history]')
  const key = 'dsh-ssh-workbench.files.transfers.v1'
  const long = 'filename'.repeat(24) + '.html'
  const records = JSON.parse(localStorage.getItem(key))
  records.unshift({ id: 'long', direction: 'upload', name: long, targetServer: 'one', source: long, destination: '/' + long, status: 'completed', results: [{ path: long, status: 'completed' }] })
  localStorage.setItem(key, JSON.stringify(records))
  window.dispatchEvent(new StorageEvent('storage', { key }))
  await until(() => history.textContent.includes(long), 'long transfer name')
  history.querySelector('summary').click()
  await until(() => history.querySelector('details[open] div'), 'expanded result')
  for (const width of [375, 300]) {
    right.style.width = width + 'px'
    check(history.clientWidth <= width && history.scrollWidth <= history.clientWidth && [...history.querySelectorAll('*')].every(el => !el.clientWidth || el.scrollWidth <= el.clientWidth + 1), 'overflow at ' + width)
  }
  right.style.width = '600px'
  let release
  writeGate = new Promise(resolve => { release = resolve })
  await chooseUpload(left); select(left)
  await until(() => right.querySelector('[data-sdh-job]') && requests.filter(r => !r.batch && r.route === 'sftp/write-chunk').length === 2, 'cross-panel live job')
  root.render(h(React.Fragment, null, h(SshGuideEntry, { useTabInfo }), null, panel('right', 'three')))
  await until(() => !document.querySelector('#left'), 'owner detached')
  check(right.querySelector('[data-sdh-job]').textContent.includes('one'), 'job lost its original destination')
  right.querySelector('[data-sdh-job] button').click()
  release()
  await until(() => !right.querySelector('[data-sdh-job]') && right.querySelector('[data-sdh-transfer-status=cancelled]'), 'remote cancellation')
  check(requests.filter(r => !r.batch && r.action === 'commit').length === 1, 'cancelled job published')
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
  root.render(h(React.Fragment, null, h(ServersManager, { mode: 'settings' }), h(ServersManager, {})))
  const cards = () => [...document.querySelectorAll('[data-sdh-server-card]')]
  const password = () => document.querySelector('input[aria-label="panel.password"]')
  const eye = () => password().parentElement.querySelector('button')
  await until(() => cards().length === 2, 'resource cards')
  named(document, 'settings.edit').click()
  await until(password, 'persistent password input')
  check(password().type === 'password' && !password().value && !requests.some(r => r.route.endsWith('/reveal')), 'unrequested password')
  eye().click()
  await until(() => password().type === 'text' && password().value === 'fixture', 'reveal saved password')
  eye().click()
  await until(() => password().type === 'password' && !password().value, 'clear revealed password')
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(password(), 'changed')
  password().dispatchEvent(new Event('input', { bubbles: true }))
  await until(() => named(document, 'settings.passwordKeep'), 'replace password')
  eye().click()
  await until(() => password().type === 'text' && password().value === 'changed', 'reveal replacement')
  named(document, 'settings.passwordKeep').click()
  await until(() => !password().value && password().type === 'password', 'restore saved password')
  named(document, 'panel.cancel').click()
  await until(() => cards().length === 2, 'close resource form')
  named(document, 'panel.add').click()
  await until(password, 'add resource')
  const resourceForm = password().closest('[role=form]')
  for (const width of [320, 620]) {
    resourceForm.style.width = width + 'px'
    const row = password().closest('[role=form] > div:nth-child(4)')
    check(row && row.children.length === 2 && (row.children[0].offsetTop === row.children[1].offsetTop) === (width === 620), 'responsive resource form')
    check(resourceForm.scrollWidth <= resourceForm.clientWidth + 1, 'resource form overflow')
  }
  check(password().type === 'password' && !password().value, 'new form leaked credential')
  named(document, 'panel.cancel').click()
  await until(() => !password(), 'close add form')
  document.querySelector('[data-sdh-settings-tab=settings]').click()
  const togglePrivacy = () => document.querySelector('[data-sdh-switch=hideAddress]')
  await until(togglePrivacy, 'privacy switch')
  togglePrivacy().click()
  await until(() => cards().length === 1 && !cards()[0].outerHTML.includes('192.0.2.9'), 'sidebar privacy')
  document.querySelector('[data-sdh-settings-tab=servers]').click()
  await until(() => cards().length === 2 && cards().every(c => !/192.0.2.9|internal-name|private-user/.test(c.outerHTML)), 'settings privacy')
  document.querySelector('[data-sdh-settings-tab=settings]').click()
  await until(togglePrivacy, 'privacy off switch')
  togglePrivacy().click()
  await until(() => cards()[0].textContent.includes('private-user@192.0.2.9:22'), 'restore address')
  root.unmount()
  const summary = await stressDownload(createDownloadActions, filesTransferPercent)
  if (!errors.length) report.textContent = `PASS: password reveal/replace/reset, card privacy, guide, isolated pickers, separate folder upload, 375/300px history, stale targets, upload, favorites, batch review, detached cancellation, 10000 entries (${peak} list/${grid} grid mounted), 6 terminals, OSC 7 follow, fresh reconnect, ${summary}`
}

window.__ModuleLoader__ = {
  load({ factory }) {
    const modules = { react: React, 'react-dom': ReactDOM }
    run(factory(name => modules[name])).catch(fail)
  },
}
