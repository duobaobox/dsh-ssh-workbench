import { useEffect, useState } from '../platform.js'


/**
 * Bottom workbench panel: the full workbench (terminal tabs + file pane)
 * docked below all columns via `shell.bottom`. Resource-card terminal
 * buttons open it for one resource; `request.seq` makes every click an
 * explicit open request without re-opening it on unrelated re-renders.
 */
const workbenchDock = { open: false, request: null, seq: 0, listeners: new Set() }
function notifyWorkbenchDock() {
  for (const listener of [...workbenchDock.listeners]) {
    try { listener() } catch { /* a listener must never break the dock */ }
  }
}
function openWorkbenchDock(serverName) {
  workbenchDock.open = true
  workbenchDock.seq += 1
  workbenchDock.request = {
    seq: workbenchDock.seq,
    server: typeof serverName === 'string' ? serverName : '',
  }
  notifyWorkbenchDock()
}
function closeWorkbenchDock() {
  if (!workbenchDock.open) return
  workbenchDock.open = false
  workbenchDock.request = null
  notifyWorkbenchDock()
}
function useWorkbenchDock() {
  const [, force] = useState(0)
  useEffect(() => {
    const listener = () => force((value) => value + 1)
    workbenchDock.listeners.add(listener)
    return () => { workbenchDock.listeners.delete(listener) }
  }, [])
  return workbenchDock
}


/** The open conversation's session id, exposed on the chat region for a11y/debugging. */

export { closeWorkbenchDock, openWorkbenchDock, useWorkbenchDock }
