import { h, useState } from '../platform.js'
import { UiButton, panelUi } from '../ui/controls.js'
import { filesFormatBytes, filesFormatTime } from '../files/paths.js'
import { filesSpeed } from './chunks.js'

function BatchResults({ results, t }) {
  const [expanded, setExpanded] = useState(false)
  return h('details', { onToggle: event => setExpanded(event.currentTarget.open) },
    h('summary', { style: { cursor: 'pointer' } }, `${t('files.items')} (${results.length})`),
    expanded ? h('div', { style: { maxHeight: 220, overflowY: 'auto', overflowWrap: 'anywhere' } },
      results.map((row, i) => h('div', { key: i }, t(row.status === 'completed' ? 'files.transferStatusCompleted' : row.status === 'cancelled' ? 'files.transferStatusCancelled' : 'files.transferStatusFailed'), ' · ', String(row.path), row.error ? ' · ' + row.error : ''))) : null)
}

function renderTransferHistory({ historyOpen, jobs, t, records, clearRecords, setHistoryOpen, volatileHistory, server, setNotice, triggerUploadInput, busy, transfer, setDiscardTarget, removeRecord }) {
  const historyPanel = historyOpen
    ? h('div', { style: { flex: 1, minHeight: 0, overflowY: 'auto', padding: '8px 8px 10px' }, 'data-sdh-transfer-history': '' },
        h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 } },
          h('strong', { style: { fontSize: 12, flex: 1 } }, t('files.history')),
          h('span', { style: { ...panelUi.fieldLabel, fontSize: 11 } }, t('files.transfersCount', { n: records.length })),
          h('button', { className: 'dsh-ssh-workbench-button dsh-ssh-workbench-button-ghost', style: { ...panelUi.ghostButton, padding: '2px 8px' }, disabled: !records.some(row => row.status === 'completed'), onClick: clearRecords }, t('files.historyClear')),
          h('button', { className: 'dsh-ssh-workbench-button dsh-ssh-workbench-button-ghost', style: { ...panelUi.ghostButton, padding: '2px 8px' }, onClick: () => setHistoryOpen(false) }, t('files.historyClose')),
        ),
        volatileHistory ? h('div', { role: 'alert' }, t('files.storageFailed')) : null,
        jobs.length ? h('strong', null, t('files.activeJobs')) : null,
        jobs.map(job => h('div', { key: job.id, 'data-sdh-job': job.id, style: { ...panelUi.card, marginBottom: 6, overflowWrap: 'anywhere' } },
          h('div', null, job.destination + ' · ' + job.label),
          h('progress', { max: 100, value: job.percent, style: { width: '100%' } }),
          h('div', { style: { display: 'flex', gap: 6, alignItems: 'center' } },
            h('span', { style: { flex: 1 } }, `${job.percent}% · ${filesFormatBytes(job.doneBytes)} / ${filesFormatBytes(job.totalBytes)} · ${filesSpeed(job.speed)}`),
            h(UiButton, { size: 'sm', variant: 'outline', onClick: job.cancel, disabled: job.cancelling }, t(job.cancelling ? 'files.stopping' : 'files.transferCancel'))))),
        !records.length && !jobs.length
          ? h('div', { className: 'dsh-ssh-workbench-files-note' }, t('files.historyEmpty'))
          : records.map((record) => {
              const statusKey = record.status === 'completed' ? 'files.transferStatusCompleted'
                : record.status === 'partial' ? 'files.transferStatusPartial'
                  : record.status === 'cancelled' ? 'files.transferStatusCancelled'
                    : 'files.transferStatusFailed'
              const locked = jobs.some(job => job.recordId === record.id)
              const resumable = !locked && !busy && !transfer && record.targetServer === server && record.stage && record.direction === 'upload' && record.kind === 'file' && Boolean(record.partPath) && Boolean(record.targetPath) && record.status !== 'completed'
              return h('div', {
                key: record.id,
                'data-sdh-transfer-record': record.id,
                'data-sdh-transfer-status': record.status,
                'data-sdh-transfer-direction': record.direction,
                style: { ...panelUi.card, marginBottom: 6, display: 'flex', gap: 8, alignItems: 'flex-start' },
              },
                h('div', { style: { flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 } },
                  h('div', { style: { fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } },
                    `${['move', 'delete', 'copy'].includes(record.direction) ? t('files.' + record.direction) : record.direction === 'download' ? t('files.transferDownload') : t('files.transferUpload')} · ${record.name}`),
                  h('div', { style: { ...panelUi.fieldLabel, fontSize: 11 } },
                    `${t(statusKey)} · ${filesFormatBytes(record.bytes || 0)} / ${filesFormatBytes(record.totalBytes || 0)} · ${filesSpeed(record.averageSpeed || 0)} · ${filesFormatTime(Math.floor((record.finishedAt || record.startedAt || Date.now()) / 1000))}`),
                  h('div', { style: { ...panelUi.fieldLabel, fontSize: 11, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }, title: `${record.source} → ${record.destination}` },
                    `${record.targetServer} · ${record.source} → ${record.destination}`),
                  record.error ? h('div', { style: { fontSize: 11, color: 'var(--dsw-alias-state-error-primary)', wordBreak: 'break-all' } }, record.error) : null,
                  Array.isArray(record.results) && record.results.length ? h(BatchResults, { results: record.results, t }) : null,
                ),
                h('div', { style: { display: 'flex', flexDirection: 'column', gap: 4, flexShrink: 0 } },
                  resumable
                    ? h('button', {
                        className: 'dsh-ssh-workbench-button dsh-ssh-workbench-button-ghost', style: { ...panelUi.ghostButton, padding: '2px 8px' },
                        onClick: () => {
                          setHistoryOpen(false)
                          setNotice(t('files.resumeSelect'))
                          triggerUploadInput(record)
                        },
                      }, t('files.historyResume'))
                    : null,
                  record.stage?.part && record.targetServer === server ? h(UiButton, { size: 'sm', variant: 'outline', disabled: locked || !!busy || !!transfer, onClick: () => setDiscardTarget(record) }, t('files.discardPart')) : null,
                  h('button', { className: 'dsh-ssh-workbench-button dsh-ssh-workbench-button-ghost', style: { ...panelUi.ghostButton, padding: '2px 8px' }, disabled: locked, onClick: () => removeRecord(record.id) }, t('files.historyDelete')),
                ),
              )
            }),
      )
    : null

  return { historyPanel }
}

export { renderTransferHistory }
