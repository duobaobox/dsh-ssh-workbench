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
window.fetch = async (url, options) => {
  const data = JSON.parse(options.body || '{}')
  const route = url.replace(/^\/dsh-ssh-workbench\//, '')
  requests.push({ route, ...data })
  const result = value => Response.json({ result: value })
  switch (route) {
    case 'servers': return Response.json({ servers: ['one', 'two', 'three'].map(id => ({ id, name: id })) })
    case 'server/warm': return result({})
    case 'sftp/list': {
      const name = data.ref + (data.path === '/' ? '-folder' : '-child')
      return result([{ type: 'dir', name, path: data.path.replace(/\/$/, '') + '/' + name }])
    }
    case 'sftp/stage':
      if (data.action === 'create') return result({ stage: { targetPath: data.targetPath, size: data.size }, session: 'upload' })
      if (data.action === 'commit') return result({ committed: true })
      break
    case 'sftp/write-chunk': return result({ bytes: atob(data.contentBase64).length })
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

async function run({ RemoteFilesPanel, SshGuideEntry }) {
  const h = React.createElement
  const root = ReactDOM.createRoot(document.querySelector('main'))
  let opened
  const useTabInfo = () => ({ tab: { actions: { openTab: (...args) => { opened = args } } } })
  const panel = (id, controlledServer) => h('section', { id },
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
  root.unmount()
  if (!errors.length) report.textContent = 'PASS: guide, isolated pickers, navigation, stale directory/server rejection, staged upload'
}

window.__ModuleLoader__ = {
  load({ factory }) {
    const modules = { react: React, 'react-dom': ReactDOM }
    run(factory(name => modules[name])).catch(fail)
  },
}
