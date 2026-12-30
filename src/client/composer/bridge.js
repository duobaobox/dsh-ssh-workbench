import { ReactDOM, h, useEffect, useRef, useState } from '../platform.js'
import { services } from '../state/services.js'
import { ensurePanelStyle } from '../ui/controls.js'
import { api } from '../api.js'

function activeConversationSessionId() {
  if (typeof document === 'undefined') return undefined
  const region = document.querySelector('[data-conversation-session]')
  const value = region ? region.getAttribute('data-conversation-session') : undefined
  return value || undefined
}

function ComposerBridge(props) {
  const actions = props && props.inputActions
  const propSessionId = props && props.sessionId
  useEffect(() => {
    if (!actions) return undefined
    const sessionId = propSessionId || activeConversationSessionId()
    services.composerBridge = { actions, sessionId, propSessionId }
    return () => {
      if (services.composerBridge && services.composerBridge.actions === actions) services.composerBridge = null
    }
  }, [actions, propSessionId])
  return null
}

/**
 * Composer dock for the Session's remote resources. The popover deliberately
 * mirrors the shipped usage counter: one header value, a hairline divider,
 * and a label/value grid. It is read-only: targets are shown with their
 * plugin-local execution count for this Session.
 */
function TargetDock(props) {
  const sessionId = props && props.sessionId
  const [stats, setStats] = useState(null)
  const [running, setRunning] = useState(null)
  const [open, setOpen] = useState(false)
  const [rect, setRect] = useState(null)
  const rootRef = useRef(null)
  const panelRef = useRef(null)
  useEffect(() => {
    ensurePanelStyle()
  }, [])
  useEffect(() => {
    if (!sessionId) return undefined
    let alive = true
    const load = async () => {
      try {
        const body = await api('/target?session=' + encodeURIComponent(sessionId))
        if (!alive) return
        setStats(body && body.stats && typeof body.stats === 'object' ? body.stats : null)
        setRunning(body && body.running && typeof body.running === 'object' ? body.running : null)
      } catch {
        if (!alive) return
        setStats(null)
        setRunning(null)
      }
    }
    void load()
    // The dock is a read-only projection of the execution ledger. Tool
    // events already trigger a refresh on the next turn; this low-frequency
    // fallback keeps a long turn from showing stale counts.
    const timer = setInterval(load, 1500)
    return () => {
      alive = false
      clearInterval(timer)
    }
  }, [sessionId])
  useEffect(() => {
    if (!open || typeof document === 'undefined') return undefined
    const onPointerDown = (event) => {
      const node = event.target
      if (node && typeof node.closest === 'function' && node.closest('[data-sdh-target-dock]')) return
      if (rootRef.current && node && rootRef.current.contains(node)) return
      if (panelRef.current && node && panelRef.current.contains(node)) return
      setOpen(false)
    }
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', onPointerDown, true)
    document.addEventListener('keydown', onKeyDown, true)
    return () => {
      document.removeEventListener('mousedown', onPointerDown, true)
      document.removeEventListener('keydown', onKeyDown, true)
    }
  }, [open])

  const tr = (key, fallback) => {
    try {
      const value = services.translate(key)
      return typeof value === 'string' && value !== key ? value : fallback
    } catch {
      return fallback
    }
  }
  const statsServers = stats && Array.isArray(stats.servers) ? stats.servers : []
  const rows = statsServers.filter((bucket) => bucket && Number.isFinite(bucket.count) && bucket.count > 0)
  const total = stats && Number.isFinite(stats.count) ? stats.count : 0
  const runningServers = running && Array.isArray(running.servers) ? running.servers.filter((entry) => entry && entry.name) : []
  const runningNames = [...new Set(runningServers.map((entry) => entry.name))]
  // A session with no remote execution has no dock. While a call is in
  // flight we still render: the live target is the point of the indicator.
  if (rows.length === 0 && total === 0 && runningNames.length === 0) return null
  const togglePanel = (event) => {
    if (open) {
      setOpen(false)
      return
    }
    const bounds = event.currentTarget.getBoundingClientRect()
    const viewportWidth = typeof window !== 'undefined' && Number.isFinite(window.innerWidth) ? window.innerWidth : 320
    const viewportHeight = typeof window !== 'undefined' && Number.isFinite(window.innerHeight) ? window.innerHeight : 600
    const right = Math.max(8, viewportWidth - bounds.right)
    const bottom = Math.max(8, viewportHeight - bounds.top + 6)
    setRect({ right, bottom })
    setOpen(true)
  }
  const runningOne = runningNames.length === 1
  const label = runningOne
    ? tr('target.runningOne', '{name} · running').replace('{name}', runningNames[0])
    : runningNames.length > 1
      ? tr('target.runningMany', '{n} targets · running').replace('{n}', String(runningNames.length))
      : tr('target.execChip', 'Remote · {n}').replace('{n}', String(total))
  const title = runningNames.length > 0
    ? runningOne
      ? tr('target.runningOne', '{name} · running').replace('{name}', runningNames[0])
      : tr('target.runningMany', '{n} targets · running').replace('{n}', String(runningNames.length))
    : tr('target.execTitle', 'Remote executions in this session')
  const icon = h('svg', {
    viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
    strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
  },
    h('rect', { x: 3, y: 4, width: 18, height: 7, rx: 1.5 }),
    h('rect', { x: 3, y: 13, width: 18, height: 7, rx: 1.5 }),
    h('path', { d: 'M6.5 7.5h.01M6.5 16.5h.01M10 7.5h7M10 16.5h7' }))
  const button = h('button', {
    type: 'button',
    className: 'dsh-ssh-workbench-target-pill',
    title,
    'aria-label': title,
    'aria-haspopup': 'dialog',
    'aria-expanded': open ? 'true' : 'false',
    onClick: togglePanel,
  },
    icon,
    h('span', { className: 'dsh-ssh-workbench-target-label' }, label))

  const rowByName = new Map(rows.map((bucket) => [bucket.name, bucket]))
  const detailNames = [
    ...runningNames,
    ...rows.map((bucket) => bucket.name).filter((name) => !runningNames.includes(name)),
  ]
  const details = []
  for (const name of detailNames) {
    const bucket = rowByName.get(name)
    const active = runningNames.includes(name)
    const parts = []
    if (active) parts.push(tr('target.runningLabel', 'running'))
    if (bucket) parts.push(tr('target.rowCount', '{n} runs').replace('{n}', String(bucket.count)))
    details.push(h('dt', { key: name + ':label' }, name))
    details.push(h('dd', {
      key: name + ':value',
      ...(active ? { className: 'dsh-ssh-workbench-target-row-running' } : {}),
    }, parts.join(' · ')))
  }

  const panel = open && rect
    ? h('div', {
        ref: panelRef,
        className: 'dsh-ssh-workbench-target-popover',
        role: 'dialog',
        'aria-label': tr('target.popTitle', 'Remote executions'),
        'data-sdh-target-dock': '',
        style: { right: rect.right + 'px', bottom: rect.bottom + 'px' },
      },
        h('div', { className: 'dsh-ssh-workbench-target-title' },
          h('span', { className: 'dsh-ssh-workbench-target-title-label' }, icon, tr('target.popTitle', 'Remote executions')),
          h('span', { className: 'dsh-ssh-workbench-target-title-value' }, runningNames.length > 0
            ? tr('target.runningValue', '{n} targets running').replace('{n}', String(runningNames.length))
            : tr('target.popCount', '{n} runs').replace('{n}', String(total)))),
        h('div', { className: 'dsh-ssh-workbench-target-rule', 'aria-hidden': true }),
        h('dl', { className: 'dsh-ssh-workbench-target-details' }, ...details))
    : null
  const mountedPanel = panel && ReactDOM && typeof document !== 'undefined'
    ? ReactDOM.createPortal(panel, document.body)
    : panel
  return h('span', { ref: rootRef, className: 'dsh-ssh-workbench-target-anchor', 'data-sdh-target-dock': '' }, button, mountedPanel)
}

/**
 * Insert one native reference chip through the composer's session-scoped
 * event (`slash/input-insert-reference`), the same path a trigger pick uses.
 * The composer bridge owns the draft span; the sessions service exposes the
 * session-scoped ctx whose listener owns the editor insertion.
 */
function insertComposerReference(sessionId, reference) {
  if (!services.sessionsService || typeof services.sessionsService.binding !== 'function') return false
  let binding
  try {
    binding = services.sessionsService.binding(sessionId)
  } catch {
    return false
  }
  const actx = binding && binding.ctx
  if (!actx || typeof actx.bail !== 'function') return false
  const span = services.composerBridge && services.composerBridge.actions ? services.composerBridge.actions.captureInsertion() : undefined
  if (!span) return false
  try {
    // The composer keeps one session-scoped listener for this event; the
    // trigger pipeline dispatches the very same one for a menu pick.
    return actx.bail(actx, 'slash/input-insert-reference', { reference, span }) === true
  } catch {
    return false
  }
}

/** Reference object shared by the @ menu pick and the sidebar "Reference" action. */
function serverReference(name) {
  return {
    source: 'ssh-workbench',
    ref: `@${name}`,
    label: name,
    clipboardText: `@${name}`,
  }
}

/**
 * Prompt spelling of one path, mirroring DSH's `formatFileMention`: a
 * directory keeps a trailing slash, whitespace or quotes switch to the
 * `@"path"` grammar (a quoted directory leaves the quote open so typing can
 * descend). A remote file is server-qualified as `@<server>:<path>` so the
 * model can tell which target owns it; there is no local completion to
 * drive, so a quoted remote directory closes its quote.
 * Returns `undefined` for paths the editor grammar cannot hold.
 */
function fileMentionText(value, isDir, server) {
  const raw = String(value == null ? '' : value)
  if (!raw) return undefined
  const path = isDir ? `${raw.replace(/[\\/]+$/, '')}/` : raw
  const remoteName = typeof server === 'string' ? server.trim() : ''
  const target = remoteName ? `${remoteName}:${path}` : path
  if (/[\u0000-\u001f\u007f-\u009f"]/u.test(target)) return undefined
  if (!/\s/u.test(target)) return `@${target}`
  return isDir && !remoteName ? `@"${target}` : `@"${target}"`
}

/**
 * Reference object for one file-row mention. The chip label carries the
 * remote target (`aly:aether.png`) so the destination is visible before the
 * message is sent; `clipboardText` is what the model actually receives.
 */
function fileReference(mention, label, isDir, server) {
  const remoteName = typeof server === 'string' ? server.trim() : ''
  return {
    source: 'ssh-workbench',
    ref: mention,
    label: remoteName ? `${remoteName}:${label}` : label,
    appearance: isDir ? 'folder' : 'file',
    clipboardText: mention,
  }
}

export { ComposerBridge, TargetDock, activeConversationSessionId, fileMentionText, fileReference, insertComposerReference, serverReference }
