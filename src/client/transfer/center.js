// Live handles belong to this renderer, not to a mounted React panel or persisted JSON.
export function createTransferCenter() {
  const active = new Map(), listeners = new Set()
  let sequence = 0
  const read = () => [...active.values()]
  function emit() { for (const fn of listeners) fn(read()) }
  function subscribe(fn) {
    listeners.add(fn)
    fn(read())
    return () => listeners.delete(fn)
  }
  function begin(target, fields) {
    const id = `job-${++sequence}`
    const { cancel: abort, ...info } = fields
    function patch(delta) {
      if (!active.has(id)) return
      active.set(id, { ...active.get(id), ...delta })
      emit()
    }
    function cancel() {
      if (!active.has(id) || active.get(id).cancelling) return
      patch({ cancelling: true })
      abort()
    }
    active.set(id, { startedAt: Date.now(), doneBytes: 0, totalBytes: 0, percent: 0, speed: 0,
      destination: `${target.server} · ${target.dir}`, ...info, id, target: { ...target }, cancel })
    emit()
    return { id, patch, cancel, read: () => active.get(id), end() { if (active.delete(id)) emit() } }
  }
  return { begin, read, subscribe }
}
export const transferCenter = createTransferCenter()
