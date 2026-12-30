import { createHash, randomUUID } from 'node:crypto'

// Names are labels. Reusing a name or changing the endpoint must never retarget a retry.
function endpoint(server) {
  return createHash('sha256').update(JSON.stringify([server.host, server.port ?? 22, server.username])).digest('hex')
}

export function sameTarget(entry, server) {
  return !!entry.serverId && server?.enabled !== false && server?.id === entry.serverId && endpoint(server) === entry.endpointId
}

export function createTaskHistory(activity) {
  const running = new Set()
  function begin({ server, batchId = randomUUID(), taskIndex = 0, sessionId, retryOf, background }) {
    const task = { taskId: randomUUID(), batchId, taskIndex, serverId: server.id, endpointId: endpoint(server),
      startedAt: new Date().toISOString(), background: !!background, ...(retryOf ? { retryOf } : {}) }
    running.add(task.taskId)
    // Persist uncertainty before dispatch. Only this host instance knows which calls are live.
    try {
      activity.append({ ...task, kind: 'pending', server: server.name, sessionId, status: 'unknown', outcome: 'unknown' })
    } catch { /* history is best effort */ }
    return task
  }

  function finish(entry) {
    running.delete(entry.taskId)
    // A lost channel does not establish whether the remote command took effect.
    const uncertain = entry.status === 'failed' && !Number.isSafeInteger(entry.exitCode)
    const status = uncertain ? 'unknown' : entry.status ?? 'unknown'
    activity.append({ ...entry, status, outcome: status === 'failed' ? `exit ${entry.exitCode}` : status })
  }

  function validateRetry(id, server) {
    if (typeof id !== 'string' || !id) throw new Error('retryOf must be a task id')
    const prior = activity.list(200).find(row => row.taskId === id)
    if (prior?.status !== 'failed' || !sameTarget(prior, server)) {
      throw new Error('Cannot retry: missing failure record or changed resource. Verify the original target and result first.')
    }
  }

  function snapshot(servers) {
    const inventory = new Map(servers.map(server => [server.id, server]))
    return activity.list(200).filter(entry => entry.taskId).map(entry => {
      const server = inventory.get(entry.serverId)
      const available = sameTarget(entry, server)
      const status = running.has(entry.taskId) ? 'running' : entry.status
      const { endpointId, ...row } = entry
      return { ...row, available, currentName: available ? server.name : undefined, status }
    })
  }

  function verifiable(servers) {
    const inventory = new Map(servers.map(server => [server.id, server]))
    return activity.list(200).filter(entry => entry.taskId && entry.background && !running.has(entry.taskId) &&
      (entry.status === 'started' || entry.status === 'unknown')).map(entry => {
      const server = inventory.get(entry.serverId)
      return sameTarget(entry, server)
        ? { taskId: entry.taskId, status: entry.status, statusPath: entry.statusPath, server }
        : { taskId: entry.taskId, status: entry.status, unavailable: true }
    })
  }

  function updateStatus(taskId, patch) {
    return activity.updateTask?.(taskId, patch) ?? null
  }

  return { begin, finish, validateRetry, snapshot, verifiable, updateStatus }
}
