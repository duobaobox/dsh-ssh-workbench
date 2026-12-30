const concurrency = 4
const readTimeoutMs = 4000
const batchTimeoutMs = 10000

async function evidence(runtime, item) {
  if (!item.statusPath || !runtime?.sftpRead) return { status: 'unknown' }
  try {
    const data = await runtime.sftpRead(item.server, item.statusPath, { maxBytes: 512 })
    const marker = !data?.truncated && /^exit (-?\d+)\s*$/.exec(data?.content ?? '')
    if (marker && Number.isSafeInteger(Number(marker[1]))) {
      const exitCode = Number(marker[1])
      return exitCode === 0 ? { status: 'success', exitCode } : { status: 'failed', exitCode }
    }
  } catch { /* Offline and missing evidence are not command failures. */ }
  return { status: 'unknown' }
}

export function createTaskChecker(runtime, history) {
  // SFTP reads cannot be cancelled. Keep their slots until they actually settle,
  // including across concurrent requests; only the winning result can update history.
  const active = new Set()
  return async function check(servers, taskId) {
    const pending = (history?.verifiable?.(servers) ?? []).filter(item => taskId === undefined || item.taskId === taskId)
    const counts = { checked: 0, success: 0, failed: 0, unknown: 0, timedOut: 0, skipped: 0 }
    const deadline = Date.now() + batchTimeoutMs
    let next = 0
    async function worker() {
      while (next < pending.length) {
        const item = pending[next++]
        const remaining = deadline - Date.now()
        if (item.unavailable || active.has(item.taskId) || active.size >= concurrency || remaining <= 0) {
          counts.skipped++
          continue
        }
        active.add(item.taskId)
        const read = evidence(runtime, item).finally(() => active.delete(item.taskId))
        let timer
        const timeout = new Promise(resolve => {
          timer = setTimeout(() => resolve(null), Math.min(readTimeoutMs, remaining))
        })
        const result = await Promise.race([read, timeout]).finally(() => clearTimeout(timer))
        if (!result) counts.timedOut++
        const { status, exitCode } = result ?? { status: 'unknown' }
        counts.checked++
        counts[status]++
        history.updateStatus?.(item.taskId, { status, exitCode,
          outcome: status === 'failed' ? `exit ${exitCode}` : status, verifiedAt: new Date().toISOString() })
      }
    }
    await Promise.all(Array.from({ length: Math.min(concurrency, pending.length) }, worker))
    return { ...counts, entries: history?.snapshot(servers) ?? [] }
  }
}
