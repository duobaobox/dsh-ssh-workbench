import { ensurePanelStyle } from '../ui/controls.js'
import { ReactDOM, h, useEffect, useRef, useState } from '../platform.js'
import { WorkbenchPage } from './WorkbenchPage.js'
import { closeWorkbenchDock, useWorkbenchDock } from '../state/dock.js'
import { activeConversationSessionId } from '../composer/bridge.js'

/**
 * Bottom workbench panel: the full workbench (terminal tabs + file pane)
 * docked in the center column's bottom row, directly below the
 * conversation; the drag handle resizes the terminal/files split, not the
 * panel height.
 */
const WORKBENCH_DOCK_HEIGHT_KEY = 'dsh-ssh-workbench.dockHeight'

function WorkbenchDockPanel(props) {
  const t = props.t ?? ((key) => key)
  ensurePanelStyle()
  const [height, setHeight] = useState(() => {
    const viewport = typeof window !== 'undefined' ? window.innerHeight : 800
    try {
      const stored = Number(window.localStorage.getItem(WORKBENCH_DOCK_HEIGHT_KEY))
      if (Number.isFinite(stored) && stored >= 200) return Math.min(stored, Math.max(240, viewport - 180))
    } catch { /* storage unavailable */ }
    return Math.max(240, Math.min(480, Math.round(viewport * 0.46)))
  })
  const heightRef = useRef(height)
  const dockRef = useRef(null)
  const resizeCleanupRef = useRef(null)
  const [resizing, setResizing] = useState(false)
  useEffect(() => { heightRef.current = height }, [height])
  const startResize = (event) => {
    if (typeof event.button === 'number' && event.button !== 0) return
    event.preventDefault()
    const dock = dockRef.current
    if (!dock) return
    setResizing(true)
    const startY = event.clientY
    const startHeight = heightRef.current
    const main = document.querySelector('[data-slot="main"]')
    const center = main && typeof main.closest === 'function' ? main.closest('[class*="centerCol"]') : null
    const max = Math.max(240, (center ? center.getBoundingClientRect().height : window.innerHeight) - 180)
    let latest = startHeight
    let frame = 0
    let frameIsRaf = false
    // Paint the new height straight onto the dock once per animation frame.
    // React state is only committed on mouseup, so dragging never re-renders
    // WorkbenchPage (terminal screen, file panel, every tab) per pixel.
    const paint = () => {
      frame = 0
      frameIsRaf = false
      dock.style.height = `${latest}px`
    }
    const move = (moveEvent) => {
      latest = Math.min(Math.max(startHeight - (moveEvent.clientY - startY), 200), max)
      heightRef.current = latest
      if (frame) return
      if (typeof window.requestAnimationFrame === 'function') {
        frame = window.requestAnimationFrame(paint)
        frameIsRaf = true
      } else {
        frame = window.setTimeout(paint, 16)
      }
    }
    const cleanup = () => {
      if (frame) {
        if (frameIsRaf && typeof window.cancelAnimationFrame === 'function') window.cancelAnimationFrame(frame)
        else window.clearTimeout(frame)
      }
      frame = 0
      document.removeEventListener('mousemove', move)
      document.removeEventListener('mouseup', up)
      window.removeEventListener('blur', up)
      if (resizeCleanupRef.current === cleanup) resizeCleanupRef.current = null
    }
    const up = () => {
      cleanup()
      paint()
      setHeight(latest)
      setResizing(false)
      try { window.localStorage.setItem(WORKBENCH_DOCK_HEIGHT_KEY, String(latest)) } catch { /* storage unavailable */ }
    }
    if (resizeCleanupRef.current) {
      try { resizeCleanupRef.current() } catch { /* stale listener */ }
      resizeCleanupRef.current = null
    }
    resizeCleanupRef.current = cleanup
    document.addEventListener('mousemove', move)
    document.addEventListener('mouseup', up)
    window.addEventListener('blur', up)
  }
  useEffect(() => () => {
    if (resizeCleanupRef.current) {
      try { resizeCleanupRef.current() } catch { /* stale listener */ }
      resizeCleanupRef.current = null
    }
  }, [])
  return h('div', {
    'data-sdh-workbench-dock': '',
    'data-sdh-workbench-resizing': resizing ? 'true' : undefined,
    ref: dockRef,
    style: {
      display: 'flex',
      flexDirection: 'column',
      width: '100%',
      height: `${height}px`,
      minHeight: 200,
      background: 'var(--dsw-alias-bg-base)',
      overflow: 'hidden',
      contain: 'layout paint',
      userSelect: resizing ? 'none' : undefined,
    },
  },
    h('div', {
      'data-sdh-workbench-dock-split': '',
      className: 'dsh-ssh-workbench-dock-split',
      role: 'separator',
      'aria-label': t('workbench.dockSplit'),
      title: t('workbench.dockSplit'),
      onMouseDown: startResize,
    }),
    h('div', { style: { flex: 1, minHeight: 0, display: 'flex', pointerEvents: resizing ? 'none' : undefined } },
      h(WorkbenchPage, {
        t,
        openRequest: props.openRequest,
        onClose: closeWorkbenchDock,
        suspendResize: resizing,
        useContextMenu: props.useContextMenu,
        renderFactorySlot: props.renderFactorySlot,
      }),
    ),
  )
}

/**
 * Host for the bottom panel. `shell.bottom` is frame-level, so the host
 * portals the panel into a `PIRFFq_bottomRow`-classed sibling appended to
 * the center column, directly below `mainPanel`. Conversation and terminal
 * then share the center column, while the right sidebar keeps its full
 * height and no geometry needs to be measured.
 */
function WorkbenchBottomHost(props) {
  const t = props.t ?? ((key) => key)
  const state = useWorkbenchDock()
  const [host, setHost] = useState(null)
  useEffect(() => {
    const main = document.querySelector('[data-slot="main"]')
    const center = main && typeof main.closest === 'function'
      ? main.closest('[class*="centerCol"]')
      : null
    if (!center) return undefined
    const host = document.createElement('div')
    const official = document.querySelector('[data-shell-bottom]')
    // Reuse the shell's own bottom-row class for theme/layout CSS, but as a
    // child of the center column instead of the frame grid.
    if (official && official.className) host.className = official.className
    host.setAttribute('data-sdh-workbench-bottom-row', '')
    host.style.cssText = 'display:flex;flex-direction:column;flex:0 0 auto;width:100%;min-height:0'
    center.appendChild(host)
    setHost(host)
    return () => {
      setHost(null)
      if (host.parentNode) host.parentNode.removeChild(host)
    }
  }, [])
  // Leaving the conversation (another main panel, another project or a
  // different session) ends the docked terminal instead of leaving it on
  // top of an unrelated page.
  useEffect(() => {
    if (!state.open) return undefined
    const initial = activeConversationSessionId() || ''
    let misses = 0
    const timer = setInterval(() => {
      const current = activeConversationSessionId() || ''
      if (!current) {
        misses += 1
        if (misses >= 2) closeWorkbenchDock()
        return
      }
      misses = 0
      if (initial && current !== initial) closeWorkbenchDock()
    }, 400)
    return () => clearInterval(timer)
  }, [state.open])
  if (!host || !ReactDOM || typeof ReactDOM.createPortal !== 'function') return null
  const panel = state.open
    ? h(WorkbenchDockPanel, {
        t,
        openRequest: state.request,
        useContextMenu: props.useContextMenu,
        renderFactorySlot: props.renderFactorySlot,
      })
    : null
  return ReactDOM.createPortal(panel, host)
}

export { WorkbenchBottomHost }
