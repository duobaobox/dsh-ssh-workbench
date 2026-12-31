import { UiButton, ensurePanelStyle, icon, iconClose, spinner } from '../ui/controls.js'
import { LOCAL_REF, h, primitives, useEffect, useRef, useState } from '../platform.js'
import { WORKBENCH_FILES_COLLAPSED_KEY, WORKBENCH_HOME_PROBE_TIMEOUT_MS, WORKBENCH_OPEN_TIMEOUT_MS, WORKBENCH_RATIO_KEY, WORKBENCH_THEME_KEY, homeRetryDelay } from './theme.js'
import { api, messageOf, post } from '../api.js'
import { isAbsoluteFilePath } from '../files/paths.js'
import { availableResource } from '../inventory/ResourceFiles.js'
import { WorkbenchTerminal, workbenchBeaconClose, workbenchCloseSession, workbenchTerminalOpenError } from './WorkbenchTerminal.js'
import { WorkbenchTabArtwork } from '../inventory/guide.js'
import { ServersManager } from '../inventory/ServersManager.js'
import { RemoteFilesPanel } from '../files/RemoteFilesPanel.js'
import { RemoteFileViewer } from '../files/preview.js'
import { resolveTerminalTarget, terminalDirectoryCommand, terminalOpenPayload, terminalOscDirectory } from './terminalLink.js'

function WorkbenchPage(props) {
  const t = props.t ?? ((key) => key)
  ensurePanelStyle()
  const [tabs, setTabs] = useState([])
  const [links, setLinks] = useState({})
  const updateLink = (id, change) => setLinks((current) => {
    const previous = current[id]
    if (!previous || previous.exited) return current
    const next = change(previous)
    return previous === next ? current : { ...current, [id]: next }
  })
  const [activeId, setActiveId] = useState('')
  const [servers, setServers] = useState([])
  const [menuOpen, setMenuOpen] = useState(false)
  const [error, setError] = useState('')
  /** Pending open shown next to the tab strip: `{ label }` or null. */
  const [opening, setOpening] = useState(null)
  const [failedOpen, setFailedOpen] = useState(null)
  const [repairTarget, setRepairTarget] = useState(null)
  const [ratio, setRatio] = useState(() => {
    try {
      const stored = Number.parseFloat(window.localStorage.getItem(WORKBENCH_RATIO_KEY) || '')
      if (Number.isFinite(stored) && stored >= 0.3 && stored <= 0.8) return stored
    } catch { /* storage unavailable */ }
    return 0.58
  })
  const [filesCollapsed, setFilesCollapsed] = useState(() => {
    try { return window.localStorage.getItem(WORKBENCH_FILES_COLLAPSED_KEY) === '1' } catch { return false }
  })
  const toggleFilesPane = () => {
    setFilesCollapsed((current) => {
      const next = !current
      try { window.localStorage.setItem(WORKBENCH_FILES_COLLAPSED_KEY, next ? '1' : '0') } catch { /* storage unavailable */ }
      return next
    })
  }
  const [localRoot, setLocalRoot] = useState('')
  /** In-pane file preview: the clicked file replaces the right-side list. */
  const [preview, setPreview] = useState(null)
  /**
   * Remote resource → `{ home }` or `{ failed: true }`; absent while
   * asking. A failure is not final: the effect retries it the next time the
   * tab becomes active, so a resource that was asleep for a moment is not
   * pinned to '/' for the rest of the session.
   */
  const [remoteHomes, setRemoteHomes] = useState({})
  /** Bumped to re-probe the login home without a tab switch (see below). */
  const [homeTick, setHomeTick] = useState(0)
  const [termTheme, setTermTheme] = useState(() => {
    try { return window.localStorage.getItem(WORKBENCH_THEME_KEY) === 'light' ? 'light' : 'dark' } catch { return 'dark' }
  })
  useEffect(() => {
    try { window.localStorage.setItem(WORKBENCH_THEME_KEY, termTheme) } catch { /* storage unavailable */ }
  }, [termTheme])
  const tabsRef = useRef([])
  const splitRef = useRef(null)
  const ratioRef = useRef(ratio)
  const dragCleanupRef = useRef(null)
  /** False once this page unmounted; async opens must not build tabs then. */
  const mountedRef = useRef(true)
  /** Opens that have not resolved yet (S4 orphan-session protection). */
  const pendingOpensRef = useRef(new Set())
  /** Monotonic counter so a stale open cannot clear a newer pending row. */
  const openSeqRef = useRef(0)
  /** Last `openRequest.seq` the docked workbench already handled. */
  const handledOpenSeqRef = useRef(0)
  /** Resource → when its last login-home probe started (ms), for the retry cooldown. */
  const homeProbeAtRef = useRef({})
  /**
   * Resource → how many login-home probes failed in a row, used to back off
   * the retry wait while a pane sits on a host that stays unreachable.
   */
  const homeFailuresRef = useRef({})
  /** Resources whose home probe is still in flight, so reruns do not stack requests. */
  const homeProbesRef = useRef(new Set())
  useEffect(() => { tabsRef.current = tabs }, [tabs])

  // Switching tabs (or closing one) drops a preview that belonged to the
  // previous terminal's file panel.
  useEffect(() => { setPreview(null) }, [activeId])

  // Default the remote file pane to the resource's login home. The route is
  // newer than this client: when it is absent (404) or fails/times out the
  // pane falls back to '/'. Wait for that answer so the pane never flashes
  // a wrong (or unreadable) root directory first (U5).
  //
  // A resolved home is final, but a failure is only a snapshot of that
  // moment: hosts sleep, VPNs drop. A failed probe is therefore retried on
  // a backoff while the pane stays put, and immediately-ish when the tab is
  // activated again. An in-flight marker keeps the two paths from stacking
  // handshakes, and the delay grows so a host that stays down costs at most
  // one attempt per minute instead of a busy loop.
  useEffect(() => {
    const tab = tabs.find((entry) => entry.id === activeId)
    const ref = tab && tab.kind === 'remote' ? tab.server : ''
    if (!ref) return undefined
    const known = remoteHomes[ref]
    if (known && !known.failed) return undefined
    if (homeProbesRef.current.has(ref)) return undefined
    const failures = homeFailuresRef.current[ref] || 0
    if (known && Date.now() - (homeProbeAtRef.current[ref] || 0) < homeRetryDelay(failures)) return undefined
    let alive = true
    let retryTimer = 0
    /** Last answer this probe produced, so `finish` knows whether to back off. */
    let outcome = ''
    homeProbesRef.current.add(ref)
    const settle = (info) => {
      outcome = info && info.failed ? 'failed' : 'home'
      if (!alive) return
      if (outcome === 'home') delete homeFailuresRef.current[ref]
      setRemoteHomes((current) => {
        const prior = current[ref]
        // A success always wins; a failure must never clobber a home that
        // arrived after our own 5s client-side deadline (U5).
        if (prior && !prior.failed) return current
        return { ...current, [ref]: info }
      })
    }
    // The in-flight marker is released when the request settles, not when
    // the 5s UI deadline fires: a probe that is still handshaking must not
    // be joined by a second one just because the user flipped tabs again.
    // The watchdog keeps a never-settling fetch from disabling retries.
    let finished = false
    const finish = () => {
      if (finished) return
      finished = true
      homeProbesRef.current.delete(ref)
      homeProbeAtRef.current[ref] = Date.now()
      if (outcome !== 'failed') return
      homeFailuresRef.current[ref] = (homeFailuresRef.current[ref] || 0) + 1
      // Park the pane on a resource that keeps failing: come back on our
      // own after the backoff, so a host that recovers lands on its home
      // without a tab switch. A success clears the counter above.
      const missed = homeFailuresRef.current[ref]
      if (!alive) return
      retryTimer = setTimeout(() => { if (alive) setHomeTick((count) => count + 1) }, homeRetryDelay(missed) + 250)
    }
    const timer = setTimeout(() => settle({ failed: true }), 5000)
    // A fetch that never settles still counts as a failed probe, otherwise
    // the watchdog would only free the marker and leave the pane parked on
    // '/' with no retry scheduled at all.
    const watchdog = setTimeout(() => {
      if (!outcome) outcome = 'failed'
      finish()
    }, WORKBENCH_HOME_PROBE_TIMEOUT_MS)
    // Warm the pooled connection first: the home probe and the directory
    // listing then share one SSH/SFTP connection.
    post('/server/warm', { ref }).catch(() => {})
    post('/sftp/home', { ref })
      .then((body) => {
        const home = body?.result?.home
        // POSIX homes arrive as `/home/x`, Windows homes as `C:/Users/x`
        // or `C:\Users\x`; both are absolute and usable roots.
        if (typeof home === 'string' && isAbsoluteFilePath(home)) settle({ home })
        else settle({ failed: true })
      })
      .catch(() => settle({ failed: true }))
      .finally(() => { clearTimeout(watchdog); finish() })
    // The watchdog deliberately survives this cleanup: the request is still
    // in flight after a tab switch, and its marker must be released even if
    // the fetch never settles. `finish` only touches refs, so it is safe on
    // an unmounted page, and it is idempotent.
    return () => { alive = false; clearTimeout(timer); clearTimeout(retryTimer) }
  }, [activeId, tabs, homeTick])

  useEffect(() => {
    let alive = true
    api('/servers')
      .then((body) => { if (alive) setServers((body.servers || []).filter((entry) => entry.enabled !== false)) })
      .catch(() => {})
    api('/localfs/root')
      .then((body) => { if (alive && body?.result?.root) setLocalRoot(body.result.root) })
      .catch(() => {})
    return () => { alive = false }
  }, [])

  useEffect(() => {
    if (!menuOpen) return undefined
    const close = (event) => {
      if (event.target && typeof event.target.closest === 'function' && event.target.closest('[data-sdh-wb-menu]')) return
      setMenuOpen(false)
    }
    document.addEventListener('mousedown', close, true)
    return () => document.removeEventListener('mousedown', close, true)
  }, [menuOpen])

  const openTab = async (kind, server) => {
    setError('')
    setFailedOpen(null)
    setMenuOpen(false)
    if (kind === 'remote' && !server?.id) server = availableResource(servers, server) || server
    const label = kind === 'remote' && server ? server.name : ''
    const seq = openSeqRef.current += 1
    // The route only answers once the SSH handshake finished, so a dead
    // resource used to leave the click silent for the whole connect
    // timeout. Announce the attempt immediately instead.
    setOpening({ seq, label })
    // Track the in-flight open: if this page unmounts before it resolves,
    // close the new server session instead of leaking it (S4).
    const pending = { kind }
    pendingOpensRef.current.add(pending)
    // Race the request with a local timer rather than aborting it: the
    // server may still create a session after this page gave up, so the
    // request keeps running and any late session is closed below.
    let timedOut = false
    let timer = 0
    const deadline = new Promise((resolve, reject) => {
      timer = setTimeout(() => {
        timedOut = true
        const error = new Error('terminal open timed out')
        error.code = 'WORKBENCH_OPEN_TIMEOUT'
        reject(error)
      }, WORKBENCH_OPEN_TIMEOUT_MS)
    })
    try {
      const request = (async () => {
        if (kind === 'remote') {
          const latest = await api('/servers')
          if (timedOut || !mountedRef.current) return null
          const target = resolveTerminalTarget(latest.servers || [], server)
          if (!target) throw Object.assign(new Error(), { code: 'TARGET_CHANGED' })
          server = target
        }
        return post('/terminal/open', terminalOpenPayload(kind, server))
      })()
      request.then((late) => {
        const lateResult = (late && late.result) || {}
        const lateSession = typeof lateResult.session === 'string' ? lateResult.session : ''
        if (timedOut && lateSession) workbenchCloseSession(lateSession)
      }, () => {})
      const body = await Promise.race([request, deadline])
      if (!body) return
      const result = body.result || {}
      const session = typeof result.session === 'string' ? result.session : ''
      if (!session) throw new Error(t('workbench.errTerminalsUnavailable'))
      if (!mountedRef.current) {
        workbenchCloseSession(session)
        return
      }
      const tab = {
        id: session,
        kind,
        title: kind === 'local' ? t('workbench.local') : server.name,
        server: kind === 'remote' ? server.id : null,
        target: kind === 'remote' ? server : null,
        windows: kind === 'remote' ? (server.facts?.dialect ?? server.dialect ?? server.platform) === 'windows' : /^[A-Za-z]:[\\/]/.test(result.cwd || localRoot),
        root: kind === 'local' ? result.cwd || localRoot : undefined,
        link: { insert: null },
      }
      setLinks((current) => ({ ...current, [session]: { follow: false, cwd: null } }))
      setTabs((current) => (current.some((entry) => entry.id === tab.id) ? current : [...current, tab]))
      setActiveId(tab.id)
    } catch (cause) {
      if (!mountedRef.current || seq !== openSeqRef.current) return
      if (cause?.code === 'TARGET_CHANGED') {
        setError(t('workbench.targetChanged'))
        return
      }
      setFailedOpen({ kind, server })
      if (cause && cause.code === 'WORKBENCH_OPEN_TIMEOUT') {
        setError(t('workbench.errConnectTimeout', {
          name: label || t('workbench.local'),
          seconds: Math.round(WORKBENCH_OPEN_TIMEOUT_MS / 1000),
        }))
      } else {
        setError(workbenchTerminalOpenError(t, messageOf(cause)))
      }
    } finally {
      clearTimeout(timer)
      pendingOpensRef.current.delete(pending)
      if (mountedRef.current) setOpening((current) => (current && current.seq === seq ? null : current))
    }
  }

  const failedResource = failedOpen?.kind === 'remote'
    ? availableResource(servers, failedOpen.server)
    : null
  const finishRepair = () => {
    setRepairTarget(null)
    // Refresh after edits, including renames. A removed id must never fall
    // back to a different resource with the same display name.
    const id = repairTarget.id
    setFailedOpen((current) => current ? { ...current, server: { ...current.server, id } } : null)
    api('/servers').then((body) => {
      if (mountedRef.current) setServers((body.servers || []).filter((entry) => entry.enabled !== false))
    }).catch(() => {})
  }

  // The bottom workbench dock asks this page to open a resource terminal.
  // Reusing the same page keeps every workbench affordance (extra tabs,
  // local terminal, files) instead of maintaining a second terminal UI.
  useEffect(() => {
    const request = props.openRequest
    if (!request || !Number.isInteger(request.seq)) return
    if (request.seq <= handledOpenSeqRef.current) return
    handledOpenSeqRef.current = request.seq
    const serverName = typeof request.server === 'string' ? request.server : ''
    if (!serverName) return
    const selected = availableResource(servers, { name: serverName })
    const existing = tabsRef.current.find((tab) => tab.kind === 'remote' && !links[tab.id]?.exited && tab.server === selected?.id)
    if (existing) {
      setActiveId(existing.id)
      return
    }
    void openTab('remote', { name: serverName })
  }, [props.openRequest])

  const closeTab = async (tab) => {
    // Focus/selection moves to the neighbour on the right, then the left
    // (L1); this also hands keyboard focus to that tab's terminal (U3).
    const current = tabsRef.current
    const index = current.findIndex((entry) => entry.id === tab.id)
    const next = index >= 0 ? (current[index + 1] || current[index - 1] || null) : null
    setTabs((list) => list.filter((entry) => entry.id !== tab.id))
    setLinks((state) => {
      const next = { ...state }
      delete next[tab.id]
      return next
    })
    if (next) setActiveId(next.id)
    else setActiveId((value) => (value === tab.id ? '' : value))
    try { await post('/terminal/close', { session: tab.id }) } catch { workbenchBeaconClose(tab.id) }
  }

  // Keep the active tab valid after a close or a failed open.
  useEffect(() => {
    if (tabs.length === 0) {
      if (activeId) setActiveId('')
      return
    }
    if (!tabs.some((tab) => tab.id === activeId)) setActiveId(tabs[tabs.length - 1].id)
  }, [tabs, activeId])

  // Session lifecycle: closing the workbench closes every terminal, and a
  // pagehide/refresh gets a sendBeacon fallback because unload cancels the
  // cleanup fetch (S4). No terminal is auto-opened on mount (U2): the empty
  // state and the + menu are the only entries.
  useEffect(() => {
    mountedRef.current = true
    let listening = false
    let beaconed = false
    const onPageHide = () => {
      // pagehide + beforeunload can both fire; one beacon pass is enough.
      if (beaconed) return
      beaconed = true
      for (const tab of tabsRef.current) workbenchBeaconClose(tab.id)
    }
    try {
      if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
        window.addEventListener('pagehide', onPageHide)
        window.addEventListener('beforeunload', onPageHide)
        listening = true
      }
    } catch { /* host without DOM events */ }
    return () => {
      mountedRef.current = false
      if (listening) {
        try {
          window.removeEventListener('pagehide', onPageHide)
          window.removeEventListener('beforeunload', onPageHide)
        } catch { /* best effort */ }
      }
      for (const tab of tabsRef.current) workbenchCloseSession(tab.id)
      pendingOpensRef.current.clear()
    }
  }, [])

  const startDrag = (event) => {
    event.preventDefault()
    const container = splitRef.current
    if (!container) return
    const cleanup = () => {
      document.removeEventListener('mousemove', move)
      document.removeEventListener('mouseup', up)
      if (dragCleanupRef.current === cleanup) dragCleanupRef.current = null
    }
    const move = (moveEvent) => {
      const bounds = container.getBoundingClientRect()
      if (bounds.width <= 0) return
      const next = Math.min(Math.max((moveEvent.clientX - bounds.left) / bounds.width, 0.3), 0.8)
      ratioRef.current = next
      setRatio(next)
    }
    const up = () => {
      cleanup()
      try { window.localStorage.setItem(WORKBENCH_RATIO_KEY, String(ratioRef.current)) } catch { /* storage unavailable */ }
    }
    if (dragCleanupRef.current) {
      try { dragCleanupRef.current() } catch { /* stale listener */ }
      dragCleanupRef.current = null
    }
    dragCleanupRef.current = cleanup
    document.addEventListener('mousemove', move)
    document.addEventListener('mouseup', up)
  }
  // A drag interrupted by unmount must not keep document listeners alive (L5).
  useEffect(() => () => {
    if (dragCleanupRef.current) {
      try { dragCleanupRef.current() } catch { /* stale listener */ }
      dragCleanupRef.current = null
    }
  }, [])

  const activeTab = tabs.find((tab) => tab.id === activeId) || tabs[0] || null
  const activeLink = links[activeId]
  const terminalProps = activeLink && !activeLink.exited ? {
    terminalCwd: activeLink.follow ? activeLink.cwd : undefined,
    onTerminalCd: (dir, server) => {
      const command = terminalDirectoryCommand(dir, activeTab.windows)
      if (!command || server !== (activeTab.server || LOCAL_REF) || !activeTab.link.insert?.(command)) {
        setError(t('workbench.cdUnavailable'))
      } else {
        setError('')
      }
    },
  } : {}
  const reportDirectory = (tab, data) => {
    const path = terminalOscDirectory(data, {
      root: tab.root, windows: tab.windows,
      hosts: tab.target ? [tab.target.host, tab.target.facts?.hostname || tab.target.hostname] : ['localhost'],
    })
    if (path) updateLink(tab.id, (state) => state.cwd?.path === path ? state : {
      ...state, cwd: { session: tab.id, path },
    })
  }
  const activeRemoteRef = activeTab && activeTab.kind === 'remote' && activeTab.server ? activeTab.server : ''
  const activeRemoteHomeInfo = activeRemoteRef ? remoteHomes[activeRemoteRef] : undefined
  const activeRemoteHome = activeRemoteHomeInfo && activeRemoteHomeInfo.home ? activeRemoteHomeInfo.home : ''
  const remoteHomePending = activeRemoteRef !== '' && activeRemoteHomeInfo === undefined
  /** Files-panel open channel: the clicked file renders in the right pane. */
  const fileActions = {
    openTab: (kind, payload) => {
      const params = payload && payload.params ? payload.params : payload
      if (!params || typeof params.path !== 'string' || !params.path) {
        setError(t('files.viewerNoParams'))
        return
      }
      if (params.type === 'dir') {
        setError(t('workbench.previewUnsupported'))
        return
      }
      setError('')
      setPreview({
        server: params.server || (activeTab && activeTab.server) || LOCAL_REF,
        path: params.path,
        name: params.name,
      })
    },
  }
  const themeIcon = termTheme === 'dark'
    ? icon(16, [
        h('circle', { cx: 12, cy: 12, r: 4 }),
        h('line', { x1: 12, y1: 2.5, x2: 12, y2: 5 }),
        h('line', { x1: 12, y1: 19, x2: 12, y2: 21.5 }),
        h('line', { x1: 2.5, y1: 12, x2: 5, y2: 12 }),
        h('line', { x1: 19, y1: 12, x2: 21.5, y2: 12 }),
        h('line', { x1: 5.6, y1: 5.6, x2: 7.4, y2: 7.4 }),
        h('line', { x1: 16.6, y1: 16.6, x2: 18.4, y2: 18.4 }),
        h('line', { x1: 5.6, y1: 18.4, x2: 7.4, y2: 16.6 }),
        h('line', { x1: 16.6, y1: 7.4, x2: 18.4, y2: 5.6 }),
      ])
    : icon(16, [h('path', { d: 'M20.5 14.2A8.5 8.5 0 1 1 9.8 3.5a7 7 0 0 0 10.7 10.7z' })])
  // Match the official right-sidebar collapse glyph: DSH's native
  // panel-left icon, mirrored so its divider sits on the right.
  const DshPanelLeftIcon = primitives && primitives.IconPanelLeftOutlineRegular
  const filesPaneGlyph = DshPanelLeftIcon
    ? h('span', { style: { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', transform: 'scaleX(-1)' } }, h(DshPanelLeftIcon, { size: 16 }))
    : h('svg', {
        width: 16, height: 16, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1,
        'aria-hidden': 'true', style: { transform: 'scaleX(-1)' },
      }, h('rect', { x: 1.5, y: 1.5, width: 13, height: 13, rx: 1 }), h('path', { d: 'M5.5 1.5v13' }))
  const tabBar = h('div', {
    'data-sdh-workbench-bar': '',
    className: 'dsh-ssh-workbench-wb-strip',
  },
    h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, flex: 'none' } },
      h('button', {
        type: 'button',
        title: t('workbench.themeToggle'),
        'aria-label': t('workbench.themeToggle'),
        className: 'dsh-ssh-workbench-iconbtn dsh-ssh-workbench-wb-add',
        onClick: () => setTermTheme((value) => (value === 'dark' ? 'light' : 'dark')),
      }, themeIcon),
      h('div', { 'data-sdh-wb-menu': '', style: { position: 'relative', flex: 'none', display: 'flex', alignItems: 'center' } },
        h('button', {
          type: 'button',
          title: t('workbench.newTab'),
          'aria-label': t('workbench.newTab'),
          'aria-haspopup': 'menu',
          'aria-expanded': menuOpen ? 'true' : 'false',
          className: 'dsh-ssh-workbench-iconbtn dsh-ssh-workbench-wb-add',
          onClick: () => setMenuOpen((value) => !value),
        }, icon(16, [h('line', { x1: 12, y1: 5, x2: 12, y2: 19 }), h('line', { x1: 5, y1: 12, x2: 19, y2: 12 })])),
        menuOpen
          ? h('div', { className: 'dsh-ssh-workbench-select-menu', role: 'menu', style: { position: 'absolute', top: 38, right: 'auto', left: 0, width: 180 } },
              h('button', { type: 'button', role: 'menuitem', className: 'dsh-ssh-workbench-select-item', onClick: () => { void openTab('local') } }, t('workbench.newLocal')),
              servers.length > 0
                ? h('div', { style: { padding: '4px 8px 2px', fontSize: 11, color: 'var(--dsw-alias-label-tertiary)' } }, t('workbench.chooseServer'))
                : null,
              servers.map((server) => h('button', {
                key: server.name,
                type: 'button',
                role: 'menuitem',
                className: 'dsh-ssh-workbench-select-item',
                onClick: () => { void openTab('remote', server) },
              }, server.name)),
            )
          : null,
      ),
    ),
    h('div', { className: 'dsh-ssh-workbench-wb-scroll' },
      tabs.map((tab) => h('div', {
        key: tab.id,
        role: 'tab',
        'aria-selected': tab.id === activeId ? 'true' : 'false',
        className: 'dsh-ssh-workbench-wb-tab' + (tab.id === activeId ? ' is-active' : ''),
        onClick: () => setActiveId(tab.id),
      },
        h(WorkbenchTabArtwork, { size: 13 }),
        h('span', { className: 'dsh-ssh-workbench-wb-tab-title' }, tab.title),
        h('button', {
          type: 'button',
          title: t('workbench.close'),
          'aria-label': t('workbench.close'),
          className: 'dsh-ssh-workbench-wb-close',
          onClick: (event) => { event.stopPropagation(); void closeTab(tab) },
        }, icon(10, [h('path', { d: 'M18 6L6 18' }), h('path', { d: 'M6 6l12 12' })])),
      )),
      opening
        ? h('div', {
            'data-sdh-wb-opening': '',
            role: 'status',
            'aria-live': 'polite',
            className: 'dsh-ssh-workbench-wb-opening',
          },
            spinner(12),
            h('span', { className: 'dsh-ssh-workbench-wb-opening-text' },
              opening.label
                ? t('workbench.connecting', { name: opening.label })
                : t('workbench.connectingLocal')),
          )
        : null,
    ),
    h('button', {
      type: 'button',
      className: 'dsh-ssh-workbench-iconbtn dsh-ssh-workbench-wb-files-toggle',
      title: t(filesCollapsed ? 'workbench.showFiles' : 'workbench.hideFiles'),
      'aria-label': t(filesCollapsed ? 'workbench.showFiles' : 'workbench.hideFiles'),
      'aria-expanded': filesCollapsed ? 'false' : 'true',
      'aria-controls': 'dsh-ssh-workbench-wb-files',
      'data-sdh-workbench-files-toggle': filesCollapsed ? 'collapsed' : 'expanded',
      onClick: toggleFilesPane,
    }, filesPaneGlyph),
    typeof props.onClose === 'function'
      ? h('button', {
          type: 'button',
          className: 'dsh-ssh-workbench-iconbtn dsh-ssh-workbench-wb-dock-close',
          title: t('workbench.closeDock'),
          'aria-label': t('workbench.closeDock'),
          onClick: props.onClose,
        }, iconClose())
      : null,
  )

  return h('div', {
    'data-sdh-workbench-page': '',
    ...(typeof props.onClose === 'function' ? { className: 'dsh-ssh-workbench-wb-dock' } : {}),
    style: {
      boxSizing: 'border-box', display: 'flex', flexDirection: 'column', width: '100%', height: '100%', minHeight: 0,
      background: 'var(--dsw-alias-bg-base)',
    },
  },
    tabBar,
    repairTarget ? h(ServersManager, { t, repairTarget, onRepairClose: finishRepair }) : null,
    error ? h('div', { role: 'alert', style: { padding: '6px 12px 0', display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 4, color: 'var(--dsw-alias-state-error-primary)', fontSize: 'var(--dsh-content-font-size-secondary)' } },
      h('span', { style: { overflowWrap: 'anywhere' } }, failedResource ? `${failedResource.name} · ${error}` : error),
      failedOpen && (failedOpen.kind === 'local' || failedResource)
        ? h(UiButton, { size: 'sm', variant: 'outline', onClick: () => openTab(failedOpen.kind, failedOpen.server) }, t('panel.retry'))
        : null,
      failedResource ? h(UiButton, { size: 'sm', variant: 'outline', onClick: () => setRepairTarget(failedResource) }, t('settings.edit')) : null,
    ) : null,
    h('div', { ref: splitRef, style: { flex: 1, minHeight: 0, display: 'flex' } },
      h('div', { style: { width: filesCollapsed ? '100%' : `${ratio * 100}%`, minWidth: 0, display: 'flex', flexDirection: 'column' } },
        activeLink ? h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, padding: '4px 8px', fontSize: 'var(--dsh-content-font-size-secondary)' } },
          activeLink.exited ? [
            h('span', { key: 'status', role: 'status' }, t('workbench.terminalExited')),
            h(UiButton, { key: 'retry', size: 'sm', variant: 'outline', disabled: !!opening,
              onClick: () => openTab(activeTab.kind, activeTab.target),
            }, t('workbench.reconnect')),
          ] : h('label', { title: t('workbench.followHint'), style: { display: 'flex', gap: 4, alignItems: 'center' } },
            h('input', { type: 'checkbox', checked: activeLink.follow, onChange: () => {
              updateLink(activeId, (state) => ({ ...state, follow: !state.follow }))
            } }), t('workbench.followCwd'),
          ),
        ) : null,
        tabs.length === 0
          ? h('div', { className: 'dsh-ssh-workbench-empty', style: { flex: 1 } }, t('workbench.empty'))
          : tabs.map((tab) => h('div', {
              key: tab.id,
              style: { flex: 1, minHeight: 0, display: tab.id === activeId ? 'flex' : 'none', flexDirection: 'column' },
            }, h(WorkbenchTerminal, {
              t, sessionId: tab.id, active: tab.id === activeId, dark: termTheme !== 'light',
              suspendResize: props.suspendResize === true, link: tab.link,
              onDirectory: (data) => reportDirectory(tab, data),
              onExit: () => updateLink(tab.id, () => ({ exited: true })),
            }))),
      ),
      filesCollapsed ? null : h('div', {
        role: 'separator',
        'aria-label': t('workbench.split'),
        title: t('workbench.split'),
        className: 'dsh-ssh-workbench-wb-split',
        style: { flex: 'none', width: 5, cursor: 'col-resize' },
        onMouseDown: startDrag,
      }),
      h('div', {
        id: 'dsh-ssh-workbench-wb-files',
        'data-sdh-workbench-files-pane': filesCollapsed ? 'collapsed' : 'expanded',
        style: { flex: 1, minWidth: 0, display: filesCollapsed ? 'none' : 'flex', flexDirection: 'column', position: 'relative', overflow: 'hidden' },
      },
        activeTab && activeTab.kind === 'remote' && activeTab.server
          ? remoteHomePending
            ? h('div', { className: 'dsh-ssh-workbench-empty', style: { flex: 1 } }, t('panel.loading'))
            : h(RemoteFilesPanel, {
                t,
                useContextMenu: props.useContextMenu,
                renderFactorySlot: props.renderFactorySlot,
                controlledServer: activeTab.server,
                ...terminalProps,
                hideServerPicker: true,
                initialPath: activeRemoteHome || '/',
                rootPath: '/',
                actions: fileActions,
              })
          : activeTab && activeTab.kind === 'local'
            ? localRoot
              ? h(RemoteFilesPanel, {
                  t,
                  useContextMenu: props.useContextMenu,
                  renderFactorySlot: props.renderFactorySlot,
                  localMode: true,
                  controlledServer: LOCAL_REF,
                  ...terminalProps,
                  initialPath: localRoot,
                  rootPath: localRoot,
                  rootLabel: localRoot,
                  hideServerPicker: true,
                  actions: fileActions,
                })
              : h('div', { className: 'dsh-ssh-workbench-empty', style: { flex: 1 } }, t('panel.loading'))
            : opening
              ? h('div', { className: 'dsh-ssh-workbench-empty', style: { flex: 1 } }, t('panel.loading'))
              : h('div', { className: 'dsh-ssh-workbench-empty', style: { flex: 1 } }, t('workbench.filesNeedTab')),
        // The preview overlays the list instead of replacing it, so closing
        // it returns to the same directory the user was browsing (U1).
        preview
          ? h('div', {
              'data-sdh-workbench-preview': '',
              style: {
                position: 'absolute', inset: 0, zIndex: 2, display: 'flex', flexDirection: 'column',
                background: 'var(--dsw-alias-bg-base)',
              },
            }, h(RemoteFileViewer, { t, params: preview, onClose: () => setPreview(null) }))
          : null,
      ),
    ),
  )
}

export { WorkbenchPage }
