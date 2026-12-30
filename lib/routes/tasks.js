import { createTaskChecker } from './task-check.js'
import { summarizeExecution } from '../core/execution-stats.js'
import { send } from './shared.js'

/** Read the bounded activity log without letting a store failure break /target. */
function targetActivityEntries(activity, limit = 200) {
  try {
    return typeof activity?.list === 'function' ? activity.list(limit) : []
  } catch {
    return []
  }
}

/** Latest remote execution for one Session, derived from the activity ledger. */
function lastExecutedServer(entries, session) {
  const entry = (Array.isArray(entries) ? entries : []).find(
    (item) => item?.kind === 'exec' && item.sessionId === session && typeof item.server === 'string',
  )
  return entry?.server ?? null
}

export function createTaskRoutes({ runtime, taskHistory, loadServers, activity, targets, liveExecutions }) {
  const checkTasks = createTaskChecker(runtime, taskHistory)

  return async function tasks({ rel, res, body, searchParams }) {
    if (rel === '/target') {
      const session = String(searchParams.get('session') ?? '')
      const state = session && typeof targets?.get === 'function' ? targets.get(session) : undefined
      const entries = targetActivityEntries(activity)
      return send(res, 200, {
        ok: true,
        candidates: state?.candidates ?? [],
        lastExecuted: lastExecutedServer(entries, session),
        running: typeof liveExecutions?.snapshot === 'function'
          ? liveExecutions.snapshot(session)
          : { count: 0, servers: [] },
        version: state?.version ?? 0,
        // The dock is a read-only projection of this Session's executions:
        // only servers that actually ran appear (zero-count candidates would
        // make the total disagree with the rows).
        stats: summarizeExecution(entries, { sessionId: session, candidates: [] }),
      })
    }
    if (rel === '/tasks') {
      return send(res, 200, { ok: true, entries: taskHistory?.snapshot(loadServers()) ?? [] })
    }
    if (rel === '/activity') {
      const entries = typeof activity?.list === 'function' ? activity.list(200) : []
      return send(res, 200, { ok: true, entries, total: entries.length })
    }
    if (rel === '/activity/clear') {
      const cleared = typeof activity?.clear === 'function' ? activity.clear() : false
      return send(res, 200, { ok: true, cleared })
    }
    if (rel === '/tasks/check') {
      if (!body || typeof body !== 'object' || Array.isArray(body) ||
          (body.taskId !== undefined && (typeof body.taskId !== 'string' || !body.taskId.trim()))) {
        return send(res, 400, { ok: false, error: 'expected an object with an optional non-empty taskId' })
      }
      return send(res, 200, { ok: true, ...await checkTasks(loadServers(), body.taskId) })
    }
  }
}
