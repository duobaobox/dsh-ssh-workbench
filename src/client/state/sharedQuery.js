// Polls join the current read. Explicit reloads after a write must see a newer snapshot.
export function sharedQuery(initial, fetchSnapshot, describe, clock = globalThis) {
  const subscribers = new Map()
  let current = initial, pending, dirty = false, timer, period
  function refresh(force = false) {
    if (pending) {
      if (force) dirty = true
      return pending
    }
    pending = Promise.resolve().then(async () => {
      try {
        do {
          dirty = false
          try { current = await fetchSnapshot() }
          catch (cause) { current = { ...current, loading: false, error: describe(cause) } }
          for (const notify of subscribers.keys()) notify(current)
        } while (dirty)
      } finally { pending = undefined }
    })
    return pending
  }
  function schedule() {
    const next = Math.min(...Array.from(subscribers.values()).filter(ms => ms > 0))
    if (next === period) return
    if (timer !== undefined) clock.clearInterval(timer)
    period = next
    timer = Number.isFinite(next) ? clock.setInterval(() => refresh(), next) : undefined
  }
  function subscribe(notify, interval) {
    const first = !subscribers.size
    subscribers.set(notify, interval)
    notify(current)
    schedule()
    if (first) refresh()
    return () => { subscribers.delete(notify); schedule() }
  }
  return { read: () => current, subscribe, reload: () => refresh(true) }
}
