import { React, h, useEffect, useState } from '../platform.js'
import { api, messageOf, post } from '../api.js'
import { Modal, UiButton } from '../ui/controls.js'
import { services } from '../state/services.js'

function TaskHistoryPanel({ t, close, embedded }) {
  const [rows, setRows] = useState([])
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [filter, setFilter] = useState('all')
  const [retry, setRetry] = useState(null)
  const [command, setCommand] = useState('')
  const [manual, setManual] = useState('')
  const label = key => t('tasks.' + key)
  const load = async () => {
    setBusy(true); setNotice(''); setError(''); setManual(''); setRows([])
    try {
      const data = await api('/tasks')
      setRows(Array.isArray(data.entries) ? data.entries : [])
    } catch (cause) { setError(messageOf(cause)) } finally { setBusy(false) }
  }
  useEffect(() => { void load() }, [])
  const checkBackground = async (taskId) => {
    setBusy(true); setNotice(''); setError(''); setManual('')
    try {
      const data = await post('/tasks/check', taskId ? { taskId } : {})
      setRows(Array.isArray(data.entries) ? data.entries : [])
      setNotice(data.checked == null ? label('checked') : t('tasks.checkSummary', data))
    } catch (cause) { setError(label('checkFailed').replace('{msg}', messageOf(cause))) } finally { setBusy(false) }
  }
  const flex = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }
  const muted = { color: 'var(--dsw-alias-label-secondary)', overflowWrap: 'anywhere' }
  const action = (key, onClick, disabled = false) => h(UiButton, { variant: 'outline', size: 'sm', onClick, disabled }, label(key))
  const summarize = row => JSON.stringify({ server: row.serverId, name: row.server, task: row.taskId, batch: row.batchId, status: row.status, exitCode: row.exitCode, at: row.at, pid: row.pid })
  const draft = text => {
    setNotice(''); setManual('')
    const bridge = services.composerBridge
    try {
      const span = bridge?.actions?.captureInsertion()
      if (span && bridge.actions.insertText(text, span)) { close?.(); return }
    } catch { /* leave a selectable draft */ }
    setManual(text)
  }
  const copy = async row => {
    setManual(''); setNotice('')
    try { await navigator.clipboard.writeText(summarize(row)); setNotice(label('copied')) }
    catch { setManual(summarize(row)) }
  }
  const groups = new Map()
  const matches = (row, id) => id === 'all' || (id === 'verify' ? ['started', 'unknown', 'cancelled'].includes(row.status) : row.status === id)
  for (const row of rows) {
    if (!matches(row, filter)) continue
    if (!groups.has(row.batchId)) groups.set(row.batchId, [])
    groups.get(row.batchId).push(row)
  }
  const detail = row => h('details', { key: row.taskId, 'data-sdh-task-status': row.status ?? 'unknown', style: { padding: '8px 0', borderBottom: '0.5px solid var(--dsw-alias-border-l2)' } },
    h('summary', { style: { cursor: 'pointer', overflowWrap: 'anywhere' } },
      `${(row.taskIndex ?? 0) + 1}. ${row.server} · ${label(row.status ?? 'unknown')}`,
      row.exitCode != null ? ` · exit ${row.exitCode}` : '', row.pid ? ` · PID ${row.pid}` : ''),
    h('div', { style: { ...muted, margin: '8px 0' } },
      `${label('task')} ${row.taskId} · ${row.serverId} · ${new Date(row.startedAt || row.at).toLocaleString()}`,
      row.durationMs != null ? ` · ${row.durationMs} ms` : '',
      row.verifiedAt ? ` · ${label('verifiedAt')} ${new Date(row.verifiedAt).toLocaleString()}` : '',
      row.currentName && row.currentName !== row.server ? ` → ${row.currentName}` : '',
      row.retryOf ? h('div', null, label('parent') + ' ' + row.retryOf) : null,
      row.command ? h('pre', { style: { whiteSpace: 'pre-wrap' } }, row.command) : null,
      row.cwd ? h('div', null, label('cwd') + ' ' + row.cwd) : null,
      !row.command ? h('div', null, label('missing')) : null,
      !row.available ? h('div', null, label('unavailable')) : null),
    h('div', { style: flex },
      action('copy', () => copy(row)),
      action('draft', () => draft(label('analysis') + '\n' + summarize(row))),
      row.sessionId && services.workspaceNavigation?.openSession ? action('session', () => { close?.(); services.workspaceNavigation.openSession(row.sessionId) }) : null,
      row.background && row.available && ['started', 'unknown'].includes(row.status) ? action('check', () => checkBackground(row.taskId), busy) : null,
      row.status === 'failed' && row.available ? action('retry', () => { setRetry(row); setCommand(row.command || '') }) : null))
  const dismiss = () => { setRetry(null); setCommand('') }
  return h('div', { role: embedded ? undefined : 'tabpanel', 'data-sdh-task-view': embedded ? 'embedded' : 'standalone', style: { marginTop: embedded ? 0 : 16 } },
    h('p', { style: muted }, label('hint')),
    h('div', { style: flex }, ...['all', 'failed', 'timeout', 'verify'].map(id => h(UiButton, {
      key: id, size: 'sm', variant: id === filter ? 'primary' : 'outline', 'aria-pressed': id === filter, onClick: () => setFilter(id),
    }, label(id) + ' ' + rows.filter(row => matches(row, id)).length)),
    h(UiButton, { size: 'sm', variant: 'outline', disabled: busy, onClick: load }, t('panel.refresh')),
    rows.some(row => row.background && row.available && ['started', 'unknown'].includes(row.status)) ? action('check', () => checkBackground(), busy) : null),
    error ? h('p', { role: 'alert' }, error) : null,
    notice ? h('p', { role: 'status' }, notice) : null,
    manual ? h('label', null, label('manual'), h('textarea', { readOnly: true, rows: 5, value: manual, onFocus: e => e.target.select(), style: { width: '100%' } })) : null,
    busy ? h('p', { role: 'status' }, t('common.loading')) : !error && !groups.size ? h('p', { style: muted }, label(rows.length ? 'noMatch' : 'empty')) : null,
    ...Array.from(groups, ([id, items]) => h('section', { key: id },
      h('h4', { title: id, style: { margin: '16px 0 4px' } }, label('batch') + ' ' + id.slice(0, 8) + ' · ' + new Date(items[0].queuedAt || items[0].startedAt || items[0].at).toLocaleString()),
      ...items.sort((a, b) => a.taskIndex - b.taskIndex).map(detail))),
    retry ? h(Modal, { name: 'task-retry', open: true, width: 480, title: label('retry'), closeLabel: t('common.close'), onClose: dismiss,
      footer: h(React.Fragment, null, h(UiButton, { variant: 'outline', onClick: dismiss }, t('panel.cancel')),
        action('insert', () => {
          const tool = retry.dialect === 'windows' ? 'remote_pwsh' : retry.dialect === 'posix' ? 'remote_bash' : ''
          draft([label('confirm'), tool, JSON.stringify({ server: retry.serverId, retryOf: retry.taskId, command,
            workdir: retry.cwd, timeoutMs: retry.timeoutMs, run_in_background: retry.background,
          })].filter(Boolean).join('\n'))
          dismiss()
        }, !command.trim())) },
      h('strong', null, `${retry.currentName} · ${retry.serverId}`), h('p', { style: muted }, label('review')),
      h('div', { style: muted }, [retry.cwd || label('missing'), retry.dialect, retry.timeoutMs && `${retry.timeoutMs} ms`, retry.background ? 'run_in_background: true' : 'run_in_background: false'].filter(Boolean).join(' · ')),
      h('textarea', { className: 'dsh-ssh-workbench-input', rows: 5, style: { width: '100%', height: 'auto' }, value: command, placeholder: label('missing'), 'aria-label': label('missing'), onChange: e => setCommand(e.target.value) })) : null)
}

export { TaskHistoryPanel }
