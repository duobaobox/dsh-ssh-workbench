/**
 * Local, bounded activity log for the overview page (not an audit log).
 *
 * This is NOT an audit system: entries are best-effort, newest-first, and
 * capped so the file cannot grow without bound. A failed write never fails the
 * operation that produced the entry.
 */
import { activityPath, readTextFile, writePrivateFile } from './paths.js'

export const MAX_ACTIVITY_ENTRIES = 200

/**
 * Human-readable activity outcome for one command result.
 *
 * The overview must distinguish "the command ran and returned non-zero" from
 * "the transport failed": `cat missing-file` is `exit 1`, `docker` on a host
 * without Docker is `exit 127 (COMMAND_NOT_FOUND)`, while a dropped connection
 * is `failed (CONNECT_TIMEOUT)`. Without this, benign non-zero exits look like
 * remote failures.
 */
export function describeResultOutcome(result) {
  if (!result || typeof result !== 'object') return 'unknown'
  if (result.outcome === 'success') return 'success'
  const code = typeof result.errorCode === 'string' && result.errorCode ? result.errorCode : ''
  const hasExit = result.exitCode !== null && result.exitCode !== undefined
  if (hasExit) return code && code !== 'EXEC_FAILED' ? `exit ${result.exitCode} (${code})` : `exit ${result.exitCode}`
  if (code) return `${result.outcome ?? 'failed'} (${code})`
  return String(result.outcome ?? 'failed')
}

// File operations can put a path or a transport exception in the outcome.
// Keep only known status tokens, never arbitrary error text in minimal mode.
function minimalEntry(entry) {
  const allowed = ['at', 'kind', 'servers', 'server', 'sessionId', 'durationMs', 'taskId', 'batchId', 'serverId', 'endpointId', 'taskIndex', 'status', 'queuedAt', 'startedAt', 'background', 'retryOf', 'pid', 'exitCode', 'dialect', 'timeoutMs', 'verifiedAt']
  const result = {}
  for (const key of allowed) if (entry[key] !== undefined) result[key] = entry[key]
  if (entry.outcome === undefined) return result
  const status = String(entry.outcome).match(/^(exit -?\d+|failed|success|timeout|cancelled|started|blocked|ok|saved|removed|trusted|unknown)\b/)
  return { ...result, outcome: status?.[1] ?? 'unknown' }
}

export function createActivityStore({ file = activityPath(), maxEntries = MAX_ACTIVITY_ENTRIES, includeDetails = () => true } = {}) {
  function detailsEnabled() {
    try { return includeDetails() === true } catch { return false }
  }
  if (!Number.isSafeInteger(maxEntries) || maxEntries <= 0) throw new Error('maxEntries must be a positive safe integer')

  function load() {
    const text = readTextFile(file, '[]')
    try {
      const parsed = JSON.parse(text)
      return Array.isArray(parsed) ? parsed.filter((entry) => entry && typeof entry === 'object') : []
    } catch {
      return []
    }
  }

  function save(entries) {
    try {
      writePrivateFile(file, `${JSON.stringify(entries, null, 2)}\n`)
      return true
    } catch {
      return false
    }
  }

  /**
   * Prepend one entry. `at` defaults to now; unknown fields are kept so callers
   * can add outcome/latency without touching the store.
   * @returns the normalized entry (even when the write failed).
   */
  function append(entry) {
    const normalized = {
      at: typeof entry?.at === 'string' ? entry.at : new Date().toISOString(),
      kind: String(entry?.kind ?? 'operation'),
      ...(entry?.taskId ? {
        taskId: entry.taskId, batchId: entry.batchId, serverId: entry.serverId, endpointId: entry.endpointId,
        taskIndex: entry.taskIndex, status: entry.status, startedAt: entry.startedAt, background: !!entry.background,
        ...(typeof entry.queuedAt === 'string' ? { queuedAt: entry.queuedAt } : {}),
        ...(['posix', 'windows'].includes(entry.dialect) ? { dialect: entry.dialect } : {}),
        ...(Number.isSafeInteger(entry.timeoutMs) && entry.timeoutMs > 0 ? { timeoutMs: entry.timeoutMs } : {}),
        ...(entry.retryOf ? { retryOf: entry.retryOf } : {}),
        ...(Number.isSafeInteger(entry.pid) ? { pid: entry.pid } : {}),
        ...(Number.isSafeInteger(entry.exitCode) ? { exitCode: entry.exitCode } : {}),
        ...(typeof entry.statusPath === 'string' && entry.statusPath ? { statusPath: entry.statusPath } : {}),
        ...(typeof entry.verifiedAt === 'string' && entry.verifiedAt ? { verifiedAt: entry.verifiedAt } : {}),
      } : {}),
      ...(Array.isArray(entry?.servers) ? { servers: entry.servers.map(String) } : {}),
      ...(entry?.server !== undefined ? { server: String(entry.server) } : {}),
      ...(entry?.summary !== undefined ? { summary: String(entry.summary) } : {}),
      ...(typeof entry?.cwd === 'string' && entry.cwd ? { cwd: entry.cwd } : {}),
      // `summary` stays bounded for the compact list; the full command is
      // kept separately so the expandable detail and CSV can show all of it.
      ...(typeof entry?.command === 'string' && entry.command.length > 0 ? { command: entry.command } : {}),
      ...(entry?.outcome !== undefined ? { outcome: String(entry.outcome) } : {}),
      // Session/duration let the composer dock summarize this session's remote
      // executions without reading DSH's private session metrics. Absent on
      // older entries; readers must tolerate that.
      ...(typeof entry?.sessionId === 'string' && entry.sessionId.length > 0 ? { sessionId: entry.sessionId } : {}),
      ...(Number.isFinite(entry?.durationMs) && entry.durationMs >= 0 ? { durationMs: Math.round(entry.durationMs) } : {}),
    }
    const stored = detailsEnabled() ? normalized : minimalEntry(normalized)
    const prior = load()
    const next = [stored, ...(stored.taskId ? prior.filter(row => row.taskId !== stored.taskId) : prior)].slice(0, maxEntries)
    save(next)
    return stored
  }

  /** @returns newest-first entries, at most `limit`. */
  function list(limit = 20) {
    const bounded = Number.isSafeInteger(limit) && limit > 0 ? Math.min(limit, maxEntries) : 20
    const entries = load().slice(0, bounded)
    return detailsEnabled() ? entries : entries.map(minimalEntry)
  }

  function clear() {
    return save([])
  }

  /** Update one task record in place without exposing older filtered fields. */
  function updateTask(taskId, patch) {
    if (!taskId) return null
    const entries = load()
    const index = entries.findIndex((entry) => entry?.taskId === taskId)
    if (index < 0) return null
    const merged = { ...entries[index], ...(detailsEnabled() ? patch : minimalEntry(patch)) }
    entries[index] = merged
    save(entries)
    return detailsEnabled() ? merged : minimalEntry(merged)
  }

  return { append, list, clear, updateTask, maxEntries }
}
