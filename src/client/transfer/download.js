import { filesRunChunkWindow, filesThrottle } from './progress.js'
import { FILES_DOWNLOAD_LIMIT, filesBase64ToBytes } from './chunks.js'
import { messageOf } from '../api.js'
import { saveBytesAsFile } from '../files/host.js'

function createDownloadActions({ setBusy, setError, setNotice, beginTransfer, t, filesPost, server, patchTransfer, transferProgress, pushRecord, endTransfer, busy, transfer }) {
  // ── download ────────────────────────────────────────────────────────
  /**
   * Large downloads do not fit the in-memory `Uint8Array` + Blob path:
   * holding a multi-GiB backup in the renderer, then copying it into a
   * Blob, doubled the memory and could crash the page. Ask Chromium for a
   * save handle and stream 2 MiB SFTP chunks straight into that file.
   */
  const downloadFileStreamed = async (entry, handle, destinationName) => {
    const controller = new AbortController()
    const startedAt = Date.now()
    setBusy('download')
    setError('')
    setNotice('')
    beginTransfer({ kind: 'download', destination: `${server} · ${entry.path} → ${destinationName}`, label: t('files.transferDownloading', { name: entry.name }), totalBytes: entry.size, cancel: () => controller.abort() })
    let session = ''
    let received = 0
    let writable = null
    try {
      const opened = await filesPost('/sftp/open-read', { ref: server, path: entry.path })
      session = opened.result.session
      const size = opened.result.size ?? entry.size
      writable = await handle.createWritable()
      const report = filesThrottle(() => patchTransfer({ label: t('files.transferDownloading', { name: entry.name }), ...transferProgress(received, size, startedAt) }))
      const outcome = await filesRunChunkWindow({
        totalBytes: size,
        signal: controller.signal,
        loadChunk: async (offset, length) => {
          const body = await filesPost('/sftp/read-chunk', { session, offset, length }, { signal: controller.signal })
          return filesBase64ToBytes(body.result.base64)
        },
        saveChunk: async (offset, chunk) => {
          await writable.write({ type: 'write', position: offset, data: chunk })
        },
        onChunkDone: (bytes) => { received += bytes; report() },
      })
      if (outcome.outcome === 'cancelled') {
        try { await writable.abort() } catch { /* already closed */ }
        writable = null
        pushRecord({ direction: 'download', name: entry.name, kind: 'file', source: entry.path, destination: destinationName, status: 'cancelled', totalBytes: size, bytes: received, fileCount: 1, failedCount: 0, averageSpeed: 0, startedAt, finishedAt: Date.now(), targetServer: server })
        setNotice(t('files.transferStatusCancelled'))
        return
      }
      await writable.close()
      writable = null
      pushRecord({ direction: 'download', name: entry.name, kind: 'file', source: entry.path, destination: destinationName, status: 'completed', totalBytes: size, bytes: received, fileCount: 1, failedCount: 0, averageSpeed: received / Math.max(1, (Date.now() - startedAt) / 1000), startedAt, finishedAt: Date.now(), targetServer: server })
      setNotice(t('files.transferStatusCompleted'))
    } catch (cause) {
      if (writable) { try { await writable.abort() } catch { /* already closed */ } }
      setError(t('files.downloadFailed', { msg: messageOf(cause) }))
      pushRecord({ direction: 'download', name: entry.name, kind: 'file', source: entry.path, destination: destinationName, status: controller.signal.aborted ? 'cancelled' : 'failed', totalBytes: entry.size, bytes: received, fileCount: 1, failedCount: 1, averageSpeed: 0, startedAt, finishedAt: Date.now(), targetServer: server, error: messageOf(cause) })
    } finally {
      if (session) { try { await filesPost('/sftp/close-read', { session }) } catch { /* closed */ } }
      setBusy('')
      endTransfer()
    }
  }

  const downloadFile = async (entry) => {
    if (!server || !entry || entry.type === 'dir' || busy || transfer) return
    // Files above the memory budget (or with an unknown size) stream to
    // disk instead of being buffered whole. This is the normal path for
    // multi-GiB backups; there is no 256 MiB ceiling anymore.
    if (!(Number.isFinite(entry.size) && entry.size <= FILES_DOWNLOAD_LIMIT)) {
      if (typeof window.showSaveFilePicker !== 'function') {
        setError(t('files.downloadStreamUnsupported'))
        return
      }
      let handle = null
      try {
        handle = await window.showSaveFilePicker({ suggestedName: entry.name })
      } catch (cause) {
        if (!cause || cause.name !== 'AbortError') setError(t('files.downloadFailed', { msg: messageOf(cause) }))
        return
      }
      if (!handle || typeof handle.createWritable !== 'function') {
        setError(t('files.downloadStreamUnsupported'))
        return
      }
      await downloadFileStreamed(entry, handle, handle.name || entry.name)
      return
    }
    const controller = new AbortController()
    const startedAt = Date.now()
    setBusy('download')
    setError('')
    setNotice('')
    beginTransfer({ kind: 'download', destination: `${server} · ${entry.path} → ${entry.name}`, label: t('files.transferDownloading', { name: entry.name }), totalBytes: entry.size, cancel: () => controller.abort() })
    let session = ''
    let received = 0
    try {
      const opened = await filesPost('/sftp/open-read', { ref: server, path: entry.path })
      session = opened.result.session
      const size = opened.result.size ?? entry.size
      if (!Number.isSafeInteger(size) || size < 0 || size > FILES_DOWNLOAD_LIMIT) throw new Error(t('files.downloadStreamUnsupported'))
      const data = new Uint8Array(size)
      const report = filesThrottle(() => patchTransfer({ label: t('files.transferDownloading', { name: entry.name }), ...transferProgress(received, size, startedAt) }))
      const outcome = await filesRunChunkWindow({
        totalBytes: size,
        signal: controller.signal,
        loadChunk: async (offset, length) => {
          const body = await filesPost('/sftp/read-chunk', { session, offset, length })
          return filesBase64ToBytes(body.result.base64)
        },
        saveChunk: async (offset, chunk) => { data.set(chunk, offset) },
        onChunkDone: (bytes) => { received += bytes; report() },
      })
      if (outcome.outcome === 'cancelled') {
        pushRecord({ direction: 'download', name: entry.name, kind: 'file', source: entry.path, destination: entry.name, status: 'cancelled', totalBytes: size, bytes: received, fileCount: 1, failedCount: 0, averageSpeed: 0, startedAt, finishedAt: Date.now(), targetServer: server })
        setNotice(t('files.transferStatusCancelled'))
        return
      }
      saveBytesAsFile(data, entry.name, 'application/octet-stream')
      pushRecord({ direction: 'download', name: entry.name, kind: 'file', source: entry.path, destination: entry.name, status: 'completed', totalBytes: size, bytes: received, fileCount: 1, failedCount: 0, averageSpeed: received / Math.max(1, (Date.now() - startedAt) / 1000), startedAt, finishedAt: Date.now(), targetServer: server })
      setNotice(t('files.transferStatusCompleted'))
    } catch (cause) {
      setError(t('files.downloadFailed', { msg: messageOf(cause) }))
      pushRecord({ direction: 'download', name: entry.name, kind: 'file', source: entry.path, destination: entry.name, status: controller.signal.aborted ? 'cancelled' : 'failed', totalBytes: entry.size, bytes: received, fileCount: 1, failedCount: 1, averageSpeed: 0, startedAt, finishedAt: Date.now(), targetServer: server, error: messageOf(cause) })
    } finally {
      if (session) { try { await filesPost('/sftp/close-read', { session }) } catch { /* closed */ } }
      setBusy('')
      endTransfer()
    }
  }

  return { downloadFile }
}

export { createDownloadActions }
