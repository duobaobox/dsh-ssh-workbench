import { h, React, useEffect, useState } from '../platform.js'
import { icon, Modal, UiButton } from '../ui/controls.js'
import { runFileBatch } from '../transfer/batch/index.js'
import { filesThrottle } from '../transfer/progress.js'
import { messageOf } from '../api.js'
import { isAbsoluteFilePath } from './paths.js'

const names = { upload: 'files.folderUpload', download: 'files.downloadFile', copy: 'files.copy', move: 'files.move', delete: 'files.delete' }

export function useBatchSelection(entries, target, showHidden) {
  const [picked, setPicked] = useState(null)
  const scope = JSON.stringify([target.server, target.resourceId, target.session, target.dir, showHidden])
  useEffect(() => setPicked(null), [entries, scope])
  const toggle = entry => setPicked(previous => {
    const next = new Set(previous)
    if (!next.delete(entry.path)) next.add(entry.path)
    return next
  })
  return { picked, setPicked, toggle, scope }
}

export function BatchControls({ selection, visibleEntries, folderFiles, target, currentTarget, busy, t, filesPost, setError, setNotice, setBusy, loadDir, beginTransfer, patchTransfer, endTransfer, pushRecord, onClose }) {
  const { picked, setPicked } = selection
  const uploading = !!folderFiles
  const [operation, setOperation] = useState('')
  const [destination, setDestination] = useState('')
  const action = uploading ? 'upload' : operation
  const files = folderFiles || []
  const selected = picked ? visibleEntries.filter(entry => picked.has(entry.path)) : []
  const needsPath = action === 'copy' || action === 'move'
  const items = uploading ? files : selected
  const cancel = () => { if (uploading) onClose(); else { setOperation(''); setDestination('') } }
  const start = async () => {
    if (uploading === !!picked || busy || !items.length || items.length > 2000 || (needsPath && !isAbsoluteFilePath(destination))) return
    if (Object.keys(target).some(key => target[key] !== currentTarget.current[key])) return
    const controller = new AbortController()
    const startedAt = Date.now(), label = t(names[action])
    const output = needsPath ? destination : uploading ? target.dir : action === 'download' ? 'ZIP' : '—'
    let progress = { done: 0, total: items.length, bytes: 0, totalBytes: 0 }
    const results = []
    const report = filesThrottle(() => {
      const { done, total, bytes, totalBytes, path } = progress
      patchTransfer({ label: `${label} · ${done}/${total} · ${path || ''}`, doneBytes: bytes, totalBytes,
        percent: Math.floor(100 * (totalBytes ? bytes / totalBytes : done / Math.max(1, total))), speed: bytes / Math.max(1, (Date.now() - startedAt) / 1000) })
    })
    setBusy('batch'); setError(''); setNotice('')
    beginTransfer({ kind: action, label, destination: `${target.server} · ${target.dir} → ${output}`, cancel: () => controller.abort() })
    onClose()
    let failure, cancelled = false
    try {
      const result = await runFileBatch({ action, ref: target.resourceId, entries: selected, files, destination: output, filesPost, signal: controller.signal,
        onProgress: value => { progress = value; report() }, onResult: value => results.push(value) })
      progress = result
      cancelled = result.cancelled
      failure = results.find(row => row.status === 'failed')?.error
    } catch (cause) {
      cancelled = controller.signal.aborted
      if (!cancelled) failure = messageOf(cause)
    } finally {
      const failedCount = results.filter(row => row.status === 'failed').length
      const status = cancelled ? 'cancelled' : failure || failedCount ? (results.some(row => row.status === 'completed') ? 'partial' : 'failed') : 'completed'
      const name = uploading ? items[0].webkitRelativePath.split('/')[0] : items[0].name
      pushRecord({ direction: action, name: `${name} (${items.length})`, kind: 'folder', source: uploading ? name : target.dir, destination: output,
        status, results, error: failure, startedAt, failedCount, bytes: progress.bytes, totalBytes: progress.totalBytes, fileCount: progress.total,
        averageSpeed: progress.bytes / Math.max(1, (Date.now() - startedAt) / 1000) })
      setBusy(''); endTransfer()
      if (action !== 'download') await loadDir(target.server, target.dir, true)
      if (failure) setError(failure)
      else setNotice(t(cancelled ? 'files.transferStatusCancelled' : status === 'completed' ? 'files.transferStatusCompleted' : 'files.transferStatusPartial'))
    }
  }
  const all = !!selected.length && selected.length === visibleEntries.length
  const button = (key, onClick, disabled = false) => h(UiButton, { key, size: 'sm', variant: 'outline', onClick, disabled: !!busy || disabled }, t(key))
  return h(React.Fragment, null,
    picked ? h('div', { 'data-sdh-batch': '', style: { display: 'flex', flexWrap: 'wrap', gap: 4, alignItems: 'center', padding: '6px 10px', fontSize: 12 } },
      h('span', null, `${selected.length}/${visibleEntries.length}`),
      button(all ? 'files.clearSelection' : 'files.selectAll', () => setPicked(new Set(all ? [] : visibleEntries.map(e => e.path)))),
      selected.length && !all ? button('files.clearSelection', () => setPicked(new Set())) : null,
      ...['download', 'copy', 'move', 'delete'].map(key => button(names[key], () => setOperation(key), !selected.length)),
      button('common.close', onClose)) : null,
    action ? h(Modal, { name: 'batch-review', open: true, title: t(names[action]) + ` (${items.length})`, closeLabel: t('common.close'), width: 460, onClose: cancel,
      footer: h(React.Fragment, null, button('files.cancel', cancel), h(UiButton, { variant: 'primary', disabled: busy || items.length > 2000 || (needsPath && !isAbsoluteFilePath(destination)), onClick: start }, t('files.confirm'))) },
      h('strong', { style: { overflowWrap: 'anywhere' } }, `${target.server} · ${target.dir}`),
      h('div', { style: { maxHeight: 150, overflowY: 'auto', overflowWrap: 'anywhere' } }, items.length > 2000 ? t('files.batchLimit') : items.map(item => h('div', { key: item.path || item.webkitRelativePath || item.name }, item.webkitRelativePath || item.name))),
      needsPath ? h('label', null, t('files.batchDestination'), h('input', { autoFocus: true, className: 'dsh-ssh-workbench-input', style: { width: '100%' }, value: destination, onChange: e => setDestination(e.target.value) })) : null,
      h('p', { style: action === 'delete' ? { color: 'var(--dsw-alias-state-error-primary)' } : {} }, t(action === 'delete' ? 'files.removeBatch' : action === 'download' ? 'files.zipHint' : 'files.noOverwrite'), ' ', t('files.batchLimit'))) : null)
}

export function batchIcon() { return icon(15, [h('path', { d: 'M9 5H4v15h15V9M9 11l4 4L21 4' })]) }
