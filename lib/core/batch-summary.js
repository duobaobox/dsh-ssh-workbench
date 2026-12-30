/** A partial PID line alone is not proof the launcher completed. */
export function confirmedLaunch(result, started) {
  return started.pid !== undefined && result?.exitCode === 0 && result.outcome === 'success' && !result.signal
}

/** Keep command output out of the mandatory, ordered batch summary. */
export function summarizeTask({ task, background, result, error }) {
  const entry = { index: task.index, server: task.server.name }
  if (background) return { ...entry, status: 'started', pid: background.pid }
  const code = result?.exitCode
  if (Number.isSafeInteger(code)) entry.exitCode = code
  if (result?.outcome === 'timeout' || result?.outcome === 'cancelled') entry.status = result.outcome
  // No confirmed exit (including thrown SSH errors) means the remote effect is unknown.
  else if (!Number.isSafeInteger(code) || (code === 0 && (error !== undefined || result?.signal || result?.outcome === 'failed'))) entry.status = 'unknown'
  else entry.status = code === 0 ? 'success' : 'failed'
  return entry
}

export function clipText(value, cap) {
  const text = typeof value === 'string' ? value : ''
  if (Buffer.byteLength(text) <= cap) return { text, clipped: false }
  const bytes = Buffer.from(text)
  let end = cap
  // A continuation byte at the boundary means the last code point is incomplete.
  while (end > 0 && (bytes[end] & 0xc0) === 0x80) end--
  return { text: bytes.toString('utf8', 0, end), clipped: true }
}

const marker = '\n[remote_exec output truncated]'

function summaryLine({ index, server, status, exitCode, pid }) {
  const label = String(server).replace(/[\r\n\u2028\u2029]/g, ' ')
  let line = `\n[${index + 1}] ${label} ${status}`
  if (pid !== undefined) line += ` pid: ${pid}`
  if (exitCode !== undefined) line += ` exit code: ${exitCode}`
  return line
}

/** Reserve the longest possible status and signed safe integer before any SSH probe. */
export function prepareBatchSummary(targets, concurrency, budget) {
  const count = new Set(targets.map((server) => server.name)).size
  const header = `remote_exec: ${targets.length} task(s) on ${count} server(s), concurrency ${concurrency}`
  const required = targets.reduce((bytes, server, index) => bytes + Buffer.byteLength(summaryLine({
    index, server: server.name, status: 'cancelled', exitCode: Number.MIN_SAFE_INTEGER,
  })), Buffer.byteLength(header + marker))
  if (budget < required) {
    throw new Error(`maxBatchOutputBytes must be at least ${required} for all ${targets.length} task statuses; no commands ran`)
  }
  return header
}

export function renderBatch(header, outcomes, budget, renderDetail) {
  const entries = outcomes.map(summarizeTask)
  const summary = header + entries.map(summaryLine).join('')
  const details = outcomes.map((outcome) => `\n\n${renderDetail(outcome)}`)
  const remaining = budget - Buffer.byteLength(summary)
  if (details.reduce((n, text) => n + Buffer.byteLength(text), 0) <= remaining) return summary + details.join('')

  // Allocate diagnostics first, sharing the available space among peers. Keep
  // display order stable even when a late failure gets the largest allocation.
  let available = remaining - Buffer.byteLength(marker)
  const priority = { failed: 0, timeout: 0, cancelled: 0, unknown: 0, started: 1, success: 2 }
  const sizes = details.map((text) => Buffer.byteLength(text))
  const order = entries.slice().sort((a, b) => priority[a.status] - priority[b.status] || sizes[a.index] - sizes[b.index])
  let end = 0
  for (let i = 0; i < order.length; i++) {
    const { index, status } = order[i]
    while (end < order.length && priority[order[end].status] === priority[status]) end++
    const share = Math.floor(available / (end - i))
    details[index] = clipText(details[index], share).text
    available -= Buffer.byteLength(details[index])
  }
  return summary + details.join('') + marker
}
