import { FILES_TRANSFER_LIMIT, FILES_TRANSFER_STORAGE_KEY } from './chunks.js'

// One store for all panels. Serialize cross-window read/modify/write on supported hosts.
function createTransferStore(host, key, limit) {
  const listeners = new Set()
  let memory = []
  let volatile = false
  const read = () => {
    if (volatile) return memory
    try {
      const rows = JSON.parse(host.localStorage.getItem(key) || '[]')
      if (Array.isArray(rows)) memory = rows.filter(row => row && typeof row.id === 'string')
    } catch { /* retain the last valid snapshot */ }
    return memory
  }
  const publish = () => { for (const listener of listeners) listener(memory, volatile) }
  const sync = event => { if (event.key === key || event.key === null) { read(); publish() } }
  function subscribe(listener) {
    if (!listeners.size) host.addEventListener?.('storage', sync)
    listeners.add(listener)
    listener(read(), volatile)
    return () => {
      listeners.delete(listener)
      if (!listeners.size) host.removeEventListener?.('storage', sync)
    }
  }
  function mutate(update) {
    const apply = () => {
      let finished = 0
      memory = update(read()).filter(row => row.stage || ++finished <= limit)
      try { host.localStorage.setItem(key, JSON.stringify(memory)); volatile = false }
      catch { volatile = true }
      publish()
    }
    const locks = host.navigator?.locks
    if (!locks) return apply()
    return locks.request(key, apply).catch(() => { volatile = true; publish() })
  }
  return { read, subscribe,
    add: row => mutate(rows => [row, ...rows.filter(other => other.id !== row.id)]),
    patch: (id, patch) => mutate(rows => rows.map(row => row.id === id ? { ...row, ...patch } : row)),
    remove: id => mutate(rows => rows.filter(row => row.id !== id)),
    clearCompleted: () => mutate(rows => rows.filter(row => row.status !== 'completed')),
  }
}
const transferStore = createTransferStore(globalThis, FILES_TRANSFER_STORAGE_KEY, FILES_TRANSFER_LIMIT)

function takeUploadSelection(intent, target) {
  const pending = intent.current
  intent.current = null
  return pending && pending.server === target.server && pending.dir === target.dir &&
    pending.session === target.session && pending.resourceId === target.resourceId ? pending : null
}

export { createTransferStore, takeUploadSelection, transferStore }
