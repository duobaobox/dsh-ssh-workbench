import { FILES_CHUNK_BYTES, filesBase64ToBytes, filesBytesToBase64 } from '../chunks.js'
import { planBatch } from './plan.js'
import { batchZip, saveBatchZip } from './zip.js'

// Never abort an in-flight mutating RPC: wait for its authoritative result,
// then cancel before the next chunk or publication. Cleanup ignores abort.
async function transferFile(node, post, check, progress, archive) {
  let read, write, stage
  const chunks = []
  try {
    if (!node.file) {
      const opened = await post('open-read', { path: node.path })
      read = opened.session
      if (opened.size !== node.size) throw new Error('Source size changed')
    }
    check()
    if (!archive) {
      const opened = await post('stage', { action: 'create', targetPath: node.targetPath, size: node.size, copy: true })
      write = opened.session
      stage = opened.stage
    }
    while (node.bytes < node.size) {
      check()
      const offset = node.bytes
      const length = Math.min(FILES_CHUNK_BYTES, node.size - offset)
      const chunk = node.file
        ? new Uint8Array(await node.file.slice(offset, offset + length).arrayBuffer())
        : filesBase64ToBytes((await post('read-chunk', { session: read, offset, length })).base64)
      if (!chunk.length || chunk.length > length) throw new Error('Invalid source chunk')
      check()
      if (archive) chunks.push(chunk)
      else {
        const saved = await post('write-chunk', { session: write, offset, contentBase64: filesBytesToBase64(chunk) })
        if (saved.bytes !== chunk.length) throw new Error('Incomplete write')
      }
      node.bytes += chunk.length
      progress(node.path, chunk.length)
    }
    if (read) {
      await post('close-read', { session: read })
      read = null
    }
    check()
    if (archive) return archive.add(node.relative, chunks, node.size)
    await post('close-write', { session: write })
    write = null
    check()
    const result = await post('stage', { action: 'commit', stage, copy: true })
    if (!result.committed) throw new Error('Destination changed')
    stage = null
  } finally {
    if (read) await post('close-read', { session: read }).catch(() => {})
    if (write) await post('close-write', { session: write, abort: true }).catch(() => {})
    if (stage) await post('stage', { action: 'discard', stage, copy: true }).catch(() => {})
  }
}

export async function runFileBatch(options) {
  const { action, ref, filesPost, signal, onProgress, onResult, saveDownload = saveBatchZip } = options
  if (!ref || !['upload', 'copy', 'move', 'download', 'delete'].includes(action)) throw new Error('Invalid batch operation')
  const post = async (method, payload) => {
    const response = await filesPost(`/sftp/${method}`, { ref, batch: true, ...payload })
    if (!response || response.ok === false) throw new Error(response?.error || 'Batch request failed')
    return response.result
  }
  const aborted = new Error('Cancelled')
  const check = () => { if (signal?.aborted) throw aborted }
  const results = []
  let bytes = 0
  let plan
  try {
    plan = await planBatch(options, post, check)
  } catch (error) {
    if (error !== aborted) throw error
    const selected = action === 'upload' ? options.files : options.entries
    plan = { nodes: Array.from(selected, item => ({ path: item.path || item.webkitRelativePath || item.name, bytes: 0 })), totalBytes: 0 }
  }
  const { nodes, totalBytes } = plan
  const state = () => ({ done: results.length, total: nodes.length, bytes, totalBytes })
  function progress(path, count = 0) {
    bytes += count
    onProgress?.({ ...state(), path })
  }
  function finish(node, error) {
    const status = !error ? 'completed' : error === aborted ? 'cancelled' : 'failed'
    const result = { path: node.path, bytes: node.bytes, status }
    if (status === 'failed') result.error = String(error.message ?? error)
    results.push(result)
    onResult?.(result)
    progress(node.path)
  }
  const archive = action === 'download' ? batchZip() : null
  const pending = []
  const remove = node => post('remove', { path: node.path, isDir: node.dir })
  if (action === 'delete') nodes.reverse()
  for (const node of nodes) {
    progress(node.path)
    try {
      check()
      if (node.error) throw new Error(node.error)
      if (node.parent?.blocked) throw new Error('Parent directory unavailable')
      if (action === 'delete') await remove(node)
      else if (node.dir) {
        if (archive) archive.add(`${node.relative}/`, [], 0)
        else await post('mkdir', { path: node.targetPath })
      } else if (action === 'move') {
        await post('rename', { path: node.path, targetPath: node.targetPath })
      } else await transferFile(node, post, check, progress, archive)
      if (archive || (node.dir && action === 'move')) pending.push(node)
      else finish(node)
    } catch (error) {
      node.blocked = true
      finish(node, error)
    }
  }
  if (archive && pending.length) {
    let failure
    try {
      check()
      await saveDownload(archive.finish(), 'download.zip')
    } catch (error) { failure = error }
    for (const node of pending) finish(node, failure)
  } else {
    // Only rmdir an emptied source. A failed child or a newly arrived file
    // must survive, even if it was absent from the discovery snapshot.
    for (const node of pending.reverse()) {
      try {
        check()
        await remove(node)
        finish(node)
      } catch (error) { finish(node, error) }
    }
  }
  return { ...state(), results, cancelled: Boolean(signal?.aborted) }
}
