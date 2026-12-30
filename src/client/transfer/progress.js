import { FILES_CHUNK_BYTES, FILES_TRANSFER_WINDOW } from './chunks.js'
import { tr } from '../composer/mentions.js'

function filesNewTransferRecord(fields) {
  return {
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`,
    ...fields,
    startedAt: fields.startedAt ?? Date.now(),
    finishedAt: fields.finishedAt ?? Date.now(),
  }
}

/** Browser-style name reservation: a.tar.gz → a (1).tar.gz. */
function filesSuggestAvailableName(name, reserved) {
  if (!reserved.has(name)) return name
  const dot = name.indexOf('.')
  const hasExtension = dot > 0
  const stem = hasExtension ? name.slice(0, dot) : name
  const extension = hasExtension ? name.slice(dot) : ''
  let index = 1
  while (reserved.has(`${stem} (${index})${extension}`)) index += 1
  return `${stem} (${index})${extension}`
}

function filesReserveAvailableName(name, reserved) {
  const candidate = filesSuggestAvailableName(name, reserved)
  reserved.add(candidate)
  return candidate
}

function filesCopyName(name) {
  const dot = name.lastIndexOf('.')
  return dot > 0 ? `${name.slice(0, dot)}-copy${name.slice(dot)}` : `${name}-copy`
}

/** Luminax `runChunkWindow` equivalent: keep N chunks in flight, cancel by signal. */
async function filesRunChunkWindow(options) {
  const totalBytes = Number(options.totalBytes) || 0
  const startOffset = Number.isInteger(options.startOffset) ? options.startOffset : 0
  const windowSize = Number.isInteger(options.windowSize) ? options.windowSize : FILES_TRANSFER_WINDOW
  const chunkBytes = Number.isInteger(options.chunkBytes) ? options.chunkBytes : FILES_CHUNK_BYTES
  const signal = options.signal
  let nextOffset = startOffset
  let contiguousOffset = startOffset
  const completed = new Map()
  let failure
  const worker = async () => {
    while (failure === undefined && !(signal && signal.aborted)) {
      const offset = nextOffset
      const length = Math.min(chunkBytes, totalBytes - offset)
      if (length <= 0) return
      nextOffset = offset + length
      try {
        const chunk = await options.loadChunk(offset, length)
        if (!chunk || chunk.byteLength !== length) throw new Error(tr('files.chunkIncomplete', '文件分块读取不完整'))
        if (failure !== undefined || (signal && signal.aborted)) return
        await options.saveChunk(offset, chunk)
        completed.set(offset, offset + length)
        while (completed.has(contiguousOffset)) {
          const next = completed.get(contiguousOffset)
          completed.delete(contiguousOffset)
          contiguousOffset = next
        }
        if (typeof options.onContiguousDone === 'function') options.onContiguousDone(contiguousOffset)
        if (typeof options.onChunkDone === 'function') options.onChunkDone(chunk.byteLength)
      } catch (error) {
        failure ??= error
        throw error
      }
    }
  }
  const outcomes = await Promise.allSettled(Array.from({ length: Math.max(1, windowSize) }, worker))
  if (signal && signal.aborted) return { outcome: 'cancelled', contiguous: contiguousOffset }
  for (const outcome of outcomes) if (outcome.status === 'rejected') throw outcome.reason
  return { outcome: 'completed', contiguous: contiguousOffset }
}

function filesThrottle(callback, intervalMs = 120) {
  let lastAt = -Infinity
  return (force = false) => {
    const now = Date.now()
    if (!force && now - lastAt < intervalMs) return
    lastAt = now
    callback()
  }
}

export { filesCopyName, filesNewTransferRecord, filesReserveAvailableName, filesRunChunkWindow, filesSuggestAvailableName, filesThrottle }
