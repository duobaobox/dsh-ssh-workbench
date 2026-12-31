import { BASE, h, useEffect, useRef, useState } from '../platform.js'
import { api, apiPath, messageOf, post } from '../api.js'
import { ensureXterm } from './loader.js'
import { WORKBENCH_DARK_TERM_THEME, WORKBENCH_LIGHT_TERM_THEME } from './theme.js'

/** Map backend terminal-open failures to actionable localized copy (E1). */
function workbenchTerminalOpenError(t, message) {
  const text = String(message || '')
  if (/too many terminals/i.test(text)) return t('workbench.errTooManyTerminals')
  if (/unknown (resource|server)/i.test(text)) return t('workbench.errUnknownResource')
  if (/is disabled/i.test(text)) return t('workbench.errDisabledResource')
  if (/terminals are unavailable/i.test(text)) return t('workbench.errTerminalsUnavailable')
  // The transport reports an unreachable host as "Timed out while waiting
  // for handshake" (ssh2's own wording), which used to reach the Chinese UI
  // untranslated; match the handshake phrasing too, not just "timeout".
  if (/connect (ENETUNREACH|EHOSTUNREACH|ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|ENETDOWN|EPIPE)|getaddrinfo (?:ENOTFOUND|EAI_AGAIN)|connect timed out|timed out while (?:connecting|waiting for (?:the )?handshake)|handshake (?:timeout|timed out)/i.test(text)) {
    return t('workbench.errConnect', { msg: text })
  }
  return text
}

/** One xterm screen connected to one Host terminal session. */
function WorkbenchTerminal(props) {
  const t = props.t ?? ((key) => key)
  const hostRef = useRef(null)
  const termRef = useRef(null)
  const fitRef = useRef(null)
  // Refs carry the *latest* values into the async initializer: the mount
  // closure would otherwise freeze the theme (L4) and the active-tab state
  // that gates output polling (P1).
  const activeRef = useRef(props.active !== false)
  const darkRef = useRef(props.dark !== false)
  const suspendResizeRef = useRef(props.suspendResize === true)
  const resizeRef = useRef(null)
  const resumePollRef = useRef(null)
  const pausePollRef = useRef(null)
  const [status, setStatus] = useState('loading')
  const [error, setError] = useState('')

  useEffect(() => {
    const host = hostRef.current
    if (!host || !props.sessionId) return undefined
    let disposed = false
    let term = null
    let fit = null
    let observer = null
    let timer = null
    let pollAbort = null
    let resizeFrame = 0
    let resizeFrameIsRaf = false
    let resizeTimer = 0
    let lastSentCols = -1
    let lastSentRows = -1
    let cursor = 0
    let exited = false
    let ready = false
    let failures = 0
    let resizeListener = null
    let inputQueue = []
    let inputBusy = false
    let inputFailures = 0

    // ── keyboard input: one POST in flight, strictly ordered (R1) ─────
    const flushInput = async () => {
      if (inputBusy || disposed) return
      inputBusy = true
      try {
        while (!disposed && inputQueue.length > 0) {
          const data = inputQueue.join('')
          inputQueue = []
          if (!data) continue
          try {
            await post('/terminal/input', { session: props.sessionId, data })
            inputFailures = 0
          } catch {
            // A failed delivery must not block later keystrokes; keep count.
            inputFailures += 1
          }
        }
      } finally {
        inputBusy = false
      }
    }
    const postInput = (data) => {
      if (disposed || exited || typeof data !== 'string' || data.length === 0) return
      inputQueue.push(data)
      void flushInput()
    }

    // ── output: long-poll only while this tab is active (P1) ──────────
    const schedulePoll = (delay) => {
      if (disposed || exited || !ready || !activeRef.current) return
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => { timer = null; void pollOnce() }, delay)
    }
    const pausePolling = () => {
      if (timer) { clearTimeout(timer); timer = null }
      if (pollAbort) {
        try { pollAbort.abort() } catch { /* already settled */ }
        pollAbort = null
      }
    }
    const markExited = () => {
      if (exited) return
      exited = true
      inputQueue = []
      pausePolling()
      if (props.link) props.link.insert = null
      props.onExit?.()
      workbenchCloseSession(props.sessionId)
      try { term.write(`\r\n\x1b[2m[${t('workbench.terminalExited')}]\x1b[0m\r\n`) } catch { /* disposed */ }
    }
    const pollOnce = async () => {
      if (disposed || exited || !ready || !activeRef.current) return
      const controller = typeof AbortController === 'function' ? new AbortController() : null
      pollAbort = controller
      try {
        const body = await api(
          `/terminal/read?session=${encodeURIComponent(props.sessionId)}&cursor=${cursor}&wait=12000`,
          controller ? { signal: controller.signal } : undefined,
        )
        pollAbort = null
        if (disposed) return
        failures = 0
        const result = body.result || {}
        if (result.reset) { try { term.reset() } catch { /* disposed */ } }
        if (result.data) term.write(result.data)
        cursor = Number.isInteger(result.cursor) ? result.cursor : cursor
        if (result.exited) { markExited(); return }
      } catch (cause) {
        pollAbort = null
        if (disposed || exited) return
        if (controller?.signal.aborted) return
        if (!activeRef.current) return
        const message = messageOf(cause)
        if (/terminal session not found|no such (terminal )?session|session (is )?(closed|missing)/i.test(message)) {
          markExited()
          return
        }
        // A transient route failure must not kill an interactive session,
        // but repeated failures should back off instead of hammering.
        failures += 1
        schedulePoll(Math.min(3000, 300 * (2 ** Math.min(failures, 4))))
        return
      }
      if (!disposed && !exited) schedulePoll(30)
    }
    // Reactivating flushes from the saved cursor; the pending request of a
    // tab that just went inactive is aborted to free its connection.
    resumePollRef.current = () => {
      if (disposed || exited || !ready || !activeRef.current) return
      pausePolling()
      schedulePoll(0)
    }
    pausePollRef.current = pausePolling

    ;(async () => {
      try {
        const X = await ensureXterm()
        if (disposed) return
        term = new X.Terminal({
          cursorBlink: true,
          fontFamily: '"SFMono-Regular", Menlo, Consolas, "Liberation Mono", monospace',
          fontSize: 13,
          scrollback: 4000,
          // darkRef always holds the newest toggle value (L4).
          theme: darkRef.current ? WORKBENCH_DARK_TERM_THEME : WORKBENCH_LIGHT_TERM_THEME,
        })
        fit = new X.FitAddon()
        term.loadAddon(fit)
        term.open(host)
        try { fit.fit() } catch { /* a hidden pane has no measurable size yet */ }
        termRef.current = term
        fitRef.current = fit
        ready = true
        setStatus('ready')
        // The screen may be created after a theme click; apply the live
        // value once here even if the theme effect already ran (L4).
        try { term.options.theme = darkRef.current ? WORKBENCH_DARK_TERM_THEME : WORKBENCH_LIGHT_TERM_THEME } catch { /* disposed */ }
        term.onData(postInput)
        if (props.link) {
          props.link.insert = (command) => {
            if (disposed || exited || !activeRef.current || term.buffer?.active?.type === 'alternate') return false
            postInput(command)
            term.focus()
            return true
          }
          // xterm handles partial escape sequences across poll boundaries.
          term.parser?.registerOscHandler?.(7, (data) => {
            if (!disposed && !exited && activeRef.current) props.onDirectory?.(data)
            return true
          })
        }
        const sendResize = () => {
          // Hidden tabs report a 0×0 box; resizing the PTY to it would
          // garble the remote shell. The active tab always sends its size.
          if (disposed || !activeRef.current || resizeFrame || suspendResizeRef.current) return
          const run = () => {
            resizeFrame = 0
            resizeFrameIsRaf = false
            if (disposed || !activeRef.current) return
            try { fit.fit() } catch { return }
            // Fit the local screen every frame, but tell the remote PTY
            // once after the drag settles: per-pixel window-change
            // requests made dragging choppy and caused terminal redraws.
            if (resizeTimer) clearTimeout(resizeTimer)
            resizeTimer = setTimeout(() => {
              resizeTimer = 0
              if (disposed || !activeRef.current) return
              if (term.cols === lastSentCols && term.rows === lastSentRows) return
              lastSentCols = term.cols
              lastSentRows = term.rows
              post('/terminal/resize', { session: props.sessionId, cols: term.cols, rows: term.rows }).catch(() => {})
            }, 90)
          }
          if (typeof window.requestAnimationFrame === 'function') {
            resizeFrameIsRaf = true
            resizeFrame = window.requestAnimationFrame(run)
          } else {
            resizeFrame = window.setTimeout(run, 16)
          }
        }
        resizeListener = sendResize
        resizeRef.current = sendResize
        window.addEventListener('resize', sendResize)
        if (typeof ResizeObserver === 'function') {
          observer = new ResizeObserver(sendResize)
          observer.observe(host)
        }
        sendResize()
        // New or reactivated tab: typing must work without clicking first.
        const focusTerm = () => {
          if (disposed || !activeRef.current) return
          try { termRef.current?.focus() } catch { /* hidden or disposed */ }
        }
        setTimeout(focusTerm, 0)
        if (activeRef.current) schedulePoll(0)
      } catch (cause) {
        if (!disposed) {
          setStatus('failed')
          setError(messageOf(cause))
        }
      }
    })()
    return () => {
      disposed = true
      if (props.link) props.link.insert = null
      pausePolling()
      if (resizeFrame) {
        if (resizeFrameIsRaf) window.cancelAnimationFrame(resizeFrame)
        else window.clearTimeout(resizeFrame)
        resizeFrame = 0
      }
      if (resizeTimer) clearTimeout(resizeTimer)
      if (observer) observer.disconnect()
      if (resizeListener) window.removeEventListener('resize', resizeListener)
      resizeRef.current = null
      termRef.current = null
      fitRef.current = null
      resumePollRef.current = null
      pausePollRef.current = null
      if (term) { try { term.dispose() } catch { /* disposed */ } }
    }
  }, [props.sessionId])

  // While the conversation dock is being dragged, skip the expensive xterm
  // fit on every height change; fit once when the drag settles.
  useEffect(() => {
    suspendResizeRef.current = props.suspendResize === true
    if (!suspendResizeRef.current) resizeRef.current?.()
  }, [props.suspendResize])

  // Terminal light/dark switch: update the existing screen in place. `status`
  // is a dependency so the first screen also receives the newest theme.
  useEffect(() => {
    const dark = props.dark !== false
    darkRef.current = dark
    const term = termRef.current
    if (!term) return
    try { term.options.theme = dark ? WORKBENCH_DARK_TERM_THEME : WORKBENCH_LIGHT_TERM_THEME } catch { /* disposed */ }
  }, [props.dark, status])

  // Active tab: resume the long poll from the saved cursor and take focus.
  // Inactive tabs pause polling so ≥6 tabs no longer starve the connection
  // pool (P1); switching back flushes immediately without losing output.
  useEffect(() => {
    const active = props.active !== false
    activeRef.current = active
    if (!active) {
      pausePollRef.current?.()
      return undefined
    }
    const handle = setTimeout(() => {
      let term = null
      try { fitRef.current?.fit() } catch { /* hidden or disposed */ }
      try { term = termRef.current; term?.focus() } catch { /* hidden or disposed */ }
      // Hidden tabs skip resize notifications; send the real size once on
      // activation so the remote PTY matches the newly visible pane.
      if (term) post('/terminal/resize', { session: props.sessionId, cols: term.cols, rows: term.rows }).catch(() => {})
    }, 0)
    resumePollRef.current?.()
    return () => clearTimeout(handle)
  }, [props.active])

  return h('div', {
    className: 'dsh-ssh-workbench-wb-term',
    style: {
      position: 'relative', flex: 1, minHeight: 0, width: '100%',
      background: props.dark === false ? WORKBENCH_LIGHT_TERM_THEME.background : WORKBENCH_DARK_TERM_THEME.background,
    },
  },
    h('div', { ref: hostRef, style: { position: 'absolute', inset: 0, padding: '4px 6px' } }),
    status === 'loading'
      ? h('div', { className: 'dsh-ssh-workbench-wb-term-note' }, t('workbench.terminalLoading'))
      : null,
    status === 'failed'
      ? h('div', { className: 'dsh-ssh-workbench-wb-term-note dsh-ssh-workbench-wb-term-error' }, t('workbench.terminalFailed', { msg: error }))
      : null,
  )
}

/**
 * Last-resort close for a terminal session. A normal fetch is cancelled when
 * the document unloads, which used to leak server sessions across reloads
 * (S4); `navigator.sendBeacon` survives the unload. Hosts without it are
 * allowed to swallow the attempt.
 */
function workbenchBeaconClose(session) {
  const id = String(session || '')
  if (!id) return false
  try {
    const nav = typeof navigator !== 'undefined' ? navigator : null
    if (!nav || typeof nav.sendBeacon !== 'function') return false
    const url = apiPath(`${BASE}/terminal/close`)
    return nav.sendBeacon(url, new Blob([JSON.stringify({ session: id })], { type: 'application/json' }))
  } catch {
    return false
  }
}

/** Close one session now; fall back to the beacon if the fetch is cut off. */
function workbenchCloseSession(session) {
  const id = String(session || '')
  if (!id) return
  post('/terminal/close', { session: id }).catch(() => { workbenchBeaconClose(id) })
}

/** Full-page SSH Workbench: terminal tabs on the left, files on the right. */

export { WorkbenchTerminal, workbenchBeaconClose, workbenchCloseSession, workbenchTerminalOpenError }
