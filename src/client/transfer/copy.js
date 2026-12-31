import { filesCopyName, filesReserveAvailableName, filesRunChunkWindow, filesThrottle } from './progress.js'
import { joinRemotePath } from '../files/paths.js'
import { filesBase64ToBytes } from './chunks.js'
import { messageOf } from '../api.js'

function createCopyAction({ server, busy, transfer, entries, dir, setBusy, setError, setNotice, beginTransfer, t, filesPost, stageRequest, patchTransfer, transferProgress, writeChunk, loadDir, pushRecord, endTransfer }) {
  // ── copy file (same directory, chunked) ────────────────────────────
  const copyFileEntry = async (entry) => {
    if (!server || !entry || entry.type === 'dir' || busy || transfer) return
    const reserved = new Set(entries.map((item) => item.name))
    const copyName = filesReserveAvailableName(filesCopyName(entry.name), reserved)
    const targetPath = joinRemotePath(dir, copyName)
    const controller = new AbortController()
    const startedAt = Date.now()
    setBusy('copy')
    setError('')
    setNotice('')
    beginTransfer({ kind: 'copy', destination: `${server} · ${targetPath}`, label: t('files.copying', { name: entry.name }), totalBytes: entry.size, cancel: () => controller.abort() })
    let readSession = ''
    let writeSession = ''
    let copied = 0
    let stage = null
    let publishing = false
    let failure, checkpoint, completed = false
    try {
      const openedRead = await filesPost('/sftp/open-read', { ref: server, path: entry.path })
      readSession = openedRead.result.session
      const size = openedRead.result.size
      const openedWrite = await stageRequest('create', { targetPath, size, copy: true })
      stage = openedWrite.stage
      writeSession = openedWrite.session
      const report = filesThrottle(() => patchTransfer({ label: t('files.copying', { name: entry.name }), ...transferProgress(copied, size, startedAt) }))
      const outcome = await filesRunChunkWindow({
        totalBytes: size,
        signal: controller.signal,
        loadChunk: async (offset, length) => {
          const body = await filesPost('/sftp/read-chunk', { session: readSession, offset, length }, { signal: controller.signal })
          return filesBase64ToBytes(body.result.base64)
        },
        saveChunk: (offset, chunk) => writeChunk(writeSession, offset, chunk),
        onChunkDone: (bytes) => { copied += bytes; report() },
      })
      if (outcome.outcome === 'cancelled') {
        setNotice(t('files.transferStatusCancelled'))
        return
      }
      await filesPost('/sftp/close-write', { session: writeSession })
      writeSession = ''
      await filesPost('/sftp/close-read', { session: readSession })
      readSession = ''
      if (controller.signal.aborted) {
        setNotice(t('files.transferStatusCancelled'))
        return
      }
      publishing = true
      const result = await stageRequest('commit', { stage, copy: true })
      if (!result.committed) throw new Error(t('files.stageChanged'))
      stage = null
      completed = true
      setNotice(t('files.transferStatusCompleted'))
      await loadDir(server, dir)
    } catch (cause) {
      if (controller.signal.aborted && !publishing) setNotice(t('files.transferStatusCancelled'))
      else {
        failure = messageOf(cause)
        setError(t('files.copyFailed', { msg: failure }) + (stage && publishing ? ' ' + t('files.stagePreserved', { path: stage.partPath }) : ''))
      }
      if (stage && publishing) checkpoint = await stageRequest('checkpoint', { stage }).catch(() => null)
    } finally {
      if (writeSession) { try { await filesPost('/sftp/close-write', { session: writeSession, abort: true }) } catch { /* closed */ } }
      if (readSession) { try { await filesPost('/sftp/close-read', { session: readSession }) } catch { /* closed */ } }
      if (stage && !publishing) await stageRequest('discard', { stage }).catch(() => {})
      pushRecord({ direction: 'copy', name: copyName, kind: 'file', source: entry.path, destination: targetPath,
        stage: checkpoint, status: completed ? 'completed' : failure ? 'failed' : 'cancelled', bytes: copied,
        averageSpeed: copied / Math.max(1, (Date.now() - startedAt) / 1000), totalBytes: stage?.size ?? entry.size, startedAt, error: failure })
      setBusy('')
      endTransfer()
    }
  }

  return { copyFileEntry }
}

export { createCopyAction }
