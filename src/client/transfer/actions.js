import { filesNewTransferRecord, filesReserveAvailableName, filesRunChunkWindow, filesSuggestAvailableName, filesThrottle } from './progress.js'
import { takeUploadSelection, transferStore } from './store.js'
import { transferCenter } from './center.js'
import { filesBase64ToBytes, filesBytesToBase64, filesTransferPercent } from './chunks.js'
import { useEffect, useRef } from '../platform.js'
import { baseNameOf, joinRemotePath } from '../files/paths.js'
import { messageOf } from '../api.js'
import { tr } from '../composer/mentions.js'

function useUploadActions({ server, setTransfer, dir, setConflict, filesPost, t, uploadInputRef, busy, transfer, target, uploadIntent, setBusy, setError, setDiscardTarget, setNotice, entries, loadDir, currentTarget }) {
  // ── transfer records + progress state ───────────────────────────────
  const pushRecord = fields => {
    const record = filesNewTransferRecord({ targetServer: server, ...fields })
    transferStore.add(record)
    return record
  }
  const patchRecord = transferStore.patch
  const removeRecord = transferStore.remove
  const clearRecords = transferStore.clearCompleted
  // Each async action keeps its own handle even when React re-renders or unmounts.
  let job
  const beginTransfer = fields => {
    job = transferCenter.begin(target, fields)
    setTransfer(job.read())
  }
  const patchTransfer = delta => { job.patch(delta); setTransfer(job.read()) }
  const endTransfer = () => { job.end(); setTransfer(null) }
  const cancelTransfer = () => transfer?.cancel()
  const transferProgress = (doneBytes, totalBytes, startedAt) => ({
    doneBytes,
    totalBytes,
    percent: filesTransferPercent(doneBytes, totalBytes),
    speed: doneBytes / Math.max(1, (Date.now() - startedAt) / 1000),
  })

  // ── upload conflict dialog bridge ───────────────────────────────────
  const attached = useRef(false)
  const conflictResolver = useRef(null)
  useEffect(() => {
    attached.current = true
    setConflict(null)
    return () => {
      attached.current = false
      conflictResolver.current?.({ action: 'cancel' })
      conflictResolver.current = null
    }
  }, [server, dir, target.session, target.resourceId])
  const askConflict = (request) => new Promise((resolve) => {
    if (!attached.current || job.read()?.cancelling || Object.keys(target).some(key => target[key] !== currentTarget.current[key])) {
      resolve({ action: 'cancel' })
      return
    }
    conflictResolver.current = resolve
    setConflict({ ...request, applyAll: false, renameMode: false, renameValue: request.suggestedName || request.name })
  })
  const resolveConflict = (decision) => {
    const resolve = conflictResolver.current
    conflictResolver.current = null
    setConflict(null)
    if (typeof resolve === 'function') resolve(decision)
  }

  const stageRequest = async (action, payload) => (await filesPost('/sftp/stage', { ref: server, action, ...payload })).result
  const writeChunk = async (session, offset, chunk) => {
    const { result } = await filesPost('/sftp/write-chunk', { session, offset, contentBase64: filesBytesToBase64(chunk) })
    if (result.bytes !== chunk.byteLength) throw new Error(t('files.chunkIncomplete'))
  }
  const commitStage = async (stage, controller) => {
    let confirmation = {}
    while (!controller.signal.aborted) {
      const result = await stageRequest('commit', { stage, ...confirmation })
      if (result.committed) return
      if (!result.conflict) throw new Error(t('files.chunkIncomplete'))
      const choice = await askConflict({
        review: true, path: stage.targetPath, name: baseNameOf(stage.targetPath),
        existing: result.target, size: stage.size, server,
      })
      if (choice.action !== 'overwrite') { controller.abort(); break }
      confirmation = { confirmed: result.target }
    }
    throw new Error(t('files.transferStatusCancelled'))
  }

  const triggerUploadInput = (resume = null) => {
    const input = uploadInputRef.current
    if (!input || busy || transfer || server !== target.server) return
    uploadIntent.current = { ...target, resume }
    input.multiple = !resume
    input.value = ''
    input.click()
  }
  const discardPartial = async record => {
    if (transferCenter.read().some(job => job.recordId === record?.id) || !record?.stage?.part || record.targetServer !== server || busy || transfer) return
    setBusy('discard')
    try {
      const result = await stageRequest('discard', { stage: record.stage, saved: true })
      if (result.removed) removeRecord(record.id)
    } catch (cause) { setError(messageOf(cause)) }
    finally { setBusy(''); setDiscardTarget(null) }
  }

  // ── upload ──────────────────────────────────────────────────────────
  const uploadFiles = async (files) => {
    if (!server || busy || transfer || files.length === 0) return
    const controller = new AbortController()
    const startedAt = Date.now()
    const totalBytes = files.reduce((sum, file) => sum + file.size, 0)
    const single = files.length === 1
    let doneBytes = 0
    let uploaded = 0
    let skipped = 0
    let failed = 0
    let cancelled = false
    let lastError = null
    let singlePart = null
    let conflictPolicy = 'ask'
    setBusy('upload')
    setError('')
    setNotice('')
    beginTransfer({
      kind: 'upload',
      label: t('files.transferUploading', { name: single ? files[0].name : tr('files.fileCount', '{n} 个文件').replace('{n}', String(files.length)) }),
      totalBytes,
      cancel: () => { controller.abort(); resolveConflict({ action: 'cancel' }) },
    })
    let listing = entries
    try {
      const body = await filesPost('/sftp/list', { ref: server, path: dir, refresh: true })
      if (Array.isArray(body.result)) listing = body.result
    } catch { /* keep the cached listing */ }
    const reserved = new Set(listing.map((entry) => entry.name))
    const existingDirs = new Set(listing.filter((entry) => entry.type === 'dir').map((entry) => entry.name))
    const resolveTarget = async (file) => {
      let candidate = file.name
      while (true) {
        const targetIsDirectory = existingDirs.has(candidate)
        if (!reserved.has(candidate)) return { name: candidate, overwrite: false }
        if (conflictPolicy === 'skip') return { skipped: true }
        if (conflictPolicy === 'overwrite' && !targetIsDirectory) return { name: candidate, overwrite: true }
        if (conflictPolicy === 'autoRename') {
          candidate = filesReserveAvailableName(candidate, reserved)
          return { name: candidate, overwrite: false }
        }
        const decision = await askConflict({
          name: candidate,
          path: joinRemotePath(dir, candidate),
          suggestedName: filesSuggestAvailableName(candidate, reserved),
          targetIsDirectory, server, size: file.size, existing: listing.find((item) => item.name === candidate),
        })
        if (decision.action === 'cancel') return { cancelled: true }
        if (decision.applyAll) {
          conflictPolicy = decision.action === 'skip' ? 'skip' : decision.action === 'overwrite' ? 'overwrite' : 'autoRename'
        }
        if (decision.action === 'skip') return { skipped: true }
        if (decision.action === 'overwrite') {
          if (targetIsDirectory) continue
          return { name: candidate, overwrite: true }
        }
        if (decision.action === 'rename') candidate = decision.name
      }
    }
    try {
      for (let index = 0; index < files.length; index += 1) {
        if (controller.signal.aborted) { cancelled = true; break }
        const file = files[index]
        let target
        try {
          target = await resolveTarget(file)
        } catch (cause) {
          lastError = cause
          failed += 1
          continue
        }
        if (target.cancelled) { cancelled = true; break }
        if (target.skipped) { skipped += 1; continue }
        const targetPath = joinRemotePath(dir, target.name)
        let stage = null
        let session = ''
        let sessionOpen = false
        let contiguous = 0
        let currentBytes = 0
        try {
          const opened = await stageRequest('create', { targetPath, size: file.size, overwrite: target.overwrite === true })
          stage = opened.stage
          session = opened.session
          sessionOpen = true
          let fileDone = 0
          const report = filesThrottle(() => {
            patchTransfer({
              label: t('files.transferUploading', { name: target.name }),
              ...transferProgress(doneBytes + fileDone, totalBytes, startedAt),
            })
          })
          const outcome = await filesRunChunkWindow({
            totalBytes: file.size,
            signal: controller.signal,
            loadChunk: async (offset, length) => new Uint8Array(await file.slice(offset, offset + length).arrayBuffer()),
            saveChunk: (offset, chunk) => writeChunk(session, offset, chunk),
            onChunkDone: (bytes) => { fileDone += bytes; currentBytes = fileDone; report() },
            onContiguousDone: (offset) => { contiguous = offset },
          })
          if (outcome.outcome === 'cancelled') throw new Error(t('files.transferStatusCancelled'))
          await filesPost('/sftp/close-write', { session })
          sessionOpen = false
          await commitStage(stage, controller)
          reserved.add(target.name)
          fileDone = 0
          doneBytes += file.size
          uploaded += 1
          report(true)
        } catch (cause) {
          if (sessionOpen) {
            await filesPost('/sftp/close-write', { session, abort: true }).catch(() => {})
          }
          if (controller.signal.aborted) cancelled = true
          else { failed += 1; lastError = cause }
          if (stage && single) {
            const checkpoint = await stageRequest('checkpoint', { stage }).catch(() => stage)
            singlePart = { stage: checkpoint, partPath: stage.partPath, targetPath, contiguousBytes: contiguous, sourceMtimeMs: file.lastModified, transferredBytes: currentBytes }
          } else if (stage) {
            await stageRequest('discard', { stage }).catch(() => {})
          }
        }
        if (cancelled) break
      }
      const elapsed = Date.now() - startedAt
      const status = cancelled
        ? 'cancelled'
        : failed > 0
          ? (uploaded > 0 ? 'partial' : 'failed')
          : skipped > 0 && uploaded === 0
            ? 'completed'
            : uploaded === files.length ? 'completed' : 'partial'
      const record = pushRecord({
        direction: 'upload',
        name: single ? files[0].name : tr('files.fileCountMore', '{name} 等 {n} 个文件').replace('{name}', files[0].name).replace('{n}', String(files.length)),
        kind: single ? 'file' : 'folder',
        source: files.map((file) => file.name).slice(0, 3).join(tr('files.fileSeparator', '、')) + (files.length > 3 ? ' ' + tr('files.fileCount', '{n} 个文件').replace('{n}', String(files.length)) : ''),
        destination: dir,
        status,
        totalBytes,
        bytes: doneBytes,
        fileCount: files.length,
        failedCount: failed + skipped,
        averageSpeed: elapsed > 0 ? doneBytes / (elapsed / 1000) : 0,
        startedAt,
        finishedAt: Date.now(),
        targetServer: server,
        ...(singlePart ? { ...singlePart, bytes: singlePart.transferredBytes || 0 } : {}),
        ...(lastError ? { error: messageOf(lastError) } : {}),
      })
      if (lastError && status !== 'completed') setError(t('files.uploadFailed', { msg: messageOf(lastError) }))
      if (status === 'completed') setNotice(t('files.transferStatusCompleted'))
      await loadDir(server, dir)
    } finally {
      setBusy('')
      endTransfer()
    }
  }

  // A timestamp and size do not prove the prefix survived a disconnect. Compare
  // against the selected source in bounded chunks before writing any suffix.
  const verifyPrefix = async (stage, file, length, signal) => {
    if (length === 0) return
    const opened = await filesPost('/sftp/open-read', { ref: server, path: stage.partPath })
    const { session, size } = opened.result
    try {
      if (size < length) throw new Error(t('files.resumeMissing'))
      await filesRunChunkWindow({
        totalBytes: length, signal,
        loadChunk: async (offset, count) => {
          const body = await filesPost('/sftp/read-chunk', { session, offset, length: count }, { signal })
          return filesBase64ToBytes(body.result.base64)
        },
        saveChunk: async (offset, chunk) => {
          const original = new Uint8Array(await file.slice(offset, offset + chunk.length).arrayBuffer())
          if (chunk.some((byte, index) => byte !== original[index])) throw new Error(t('files.resumeMismatch'))
        },
      })
    } finally {
      await filesPost('/sftp/close-read', { session })
    }
  }

  const resumeUpload = async (record, file) => {
    if (!record || !file || busy || transfer || transferCenter.read().some(job => job.recordId === record.id)) return
    const startOffset = record.contiguousBytes
    if (!record.stage || record.stage.partPath !== record.partPath || record.stage.targetPath !== record.targetPath ||
        !Number.isSafeInteger(startOffset) || startOffset < 0 || startOffset > file.size) {
      setError(t('files.resumeMissing'))
      return
    }
    if (record.targetServer !== server || record.name !== file.name || file.size !== record.totalBytes ||
        file.size !== record.stage.size || file.lastModified !== record.sourceMtimeMs) {
      setError(t('files.resumeMismatch'))
      return
    }
    const controller = new AbortController()
    const startedAt = Date.now()
    let contiguous = startOffset
    let stage = record.stage
    let session = ''
    setBusy('resume')
    setError('')
    setNotice('')
    beginTransfer({
      kind: 'upload', recordId: record.id, destination: `${server} · ${record.targetPath}`, label: t('files.stageChecking', { name: file.name }),
      totalBytes: file.size, doneBytes: startOffset, percent: filesTransferPercent(startOffset, file.size),
      cancel: () => { controller.abort(); resolveConflict({ action: 'cancel' }) },
    })
    try {
      if (!stage.part) stage = await stageRequest('checkpoint', { stage })
      await verifyPrefix(stage, file, startOffset, controller.signal)
      if (controller.signal.aborted) throw new Error(t('files.transferStatusCancelled'))
      const opened = await stageRequest('resume', { stage, offset: startOffset })
      session = opened.session
      stage = opened.stage
      let done = startOffset
      const report = filesThrottle(() => {
        patchTransfer({ label: t('files.transferUploading', { name: file.name }), ...transferProgress(done, file.size, startedAt) })
      })
      const outcome = await filesRunChunkWindow({
        totalBytes: file.size, startOffset, signal: controller.signal,
        loadChunk: async (offset, length) => new Uint8Array(await file.slice(offset, offset + length).arrayBuffer()),
        saveChunk: (offset, chunk) => writeChunk(session, offset, chunk),
        onContiguousDone: (offset) => { contiguous = offset },
        onChunkDone: (bytes) => { done += bytes; report() },
      })
      if (outcome.outcome === 'cancelled') throw new Error(t('files.transferStatusCancelled'))
      await filesPost('/sftp/close-write', { session })
      session = ''
      await commitStage(stage, controller)
      patchRecord(record.id, { status: 'completed', bytes: file.size, contiguousBytes: file.size, finishedAt: Date.now(), error: '', stage: null })
      setNotice(t('files.transferStatusCompleted'))
      await loadDir(server, dir)
    } catch (cause) {
      if (session) {
        await filesPost('/sftp/close-write', { session, abort: true }).catch(() => {})
      }
      if (stage !== record.stage) {
        stage = await stageRequest('checkpoint', { stage }).catch(() => ({ ...stage, part: undefined }))
      }
      const cancelled = controller.signal.aborted
      patchRecord(record.id, { stage, status: cancelled ? 'cancelled' : 'partial', bytes: contiguous, contiguousBytes: contiguous, finishedAt: Date.now(), error: messageOf(cause) })
      if (cancelled) setNotice(t('files.transferStatusCancelled'))
      else setError(t('files.uploadFailed', { msg: messageOf(cause) }))
    } finally {
      setBusy('')
      endTransfer()
    }
  }

  const onPickedFiles = (event) => {
    const files = Array.from((event.target && event.target.files) || [])
    if (event.target) event.target.value = ''
    if (files.length === 0) return
    const intent = takeUploadSelection(uploadIntent, currentTarget.current)
    if (!intent || server !== target.server) { setError(t('files.targetChanged')); return }
    const resume = intent.resume
    if (resume) { void resumeUpload(resume, files[0]); return }
    void uploadFiles(files)
  }

  return { pushRecord, removeRecord, clearRecords, beginTransfer, patchTransfer, endTransfer, cancelTransfer, transferProgress, resolveConflict, stageRequest, writeChunk, triggerUploadInput, discardPartial, onPickedFiles }
}

export { useUploadActions }
