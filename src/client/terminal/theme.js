// ── SSH Workbench: left-rail page with a terminal and a file browser ──
// The page lives in the layout's main panel (opened by the left sidebar
// row); terminal sessions are hosted by the plugin and rendered with a
// vendored xterm chunk, so the transport stays on the authenticated routes.
const WORKBENCH_PANEL_ID = 'dsh-ssh-workbench/workbench'
const WORKBENCH_THEME_KEY = 'dsh-ssh-workbench.workbench.theme'
const WORKBENCH_RATIO_KEY = 'dsh-ssh-workbench.workbench.ratio'
const WORKBENCH_FILES_COLLAPSED_KEY = 'dsh-ssh-workbench.workbench.filesCollapsed'
const WORKBENCH_DARK_TERM_THEME = Object.freeze({
  background: '#1e1e1e',
  foreground: '#d4d4d4',
  cursor: '#d4d4d4',
  selectionBackground: 'rgba(255,255,255,.20)',
})
const WORKBENCH_LIGHT_TERM_THEME = Object.freeze({
  background: '#ffffff',
  foreground: '#1f2328',
  cursor: '#1f2328',
  selectionBackground: 'rgba(0,0,0,.12)',
})
// Opening a remote terminal connects before the route answers, so the click
// used to sit silent for the whole ssh2 handshake (15s by default). The
// client now shows a pending row immediately and gives up slightly later
// than the transport, so a slow-but-alive host still wins over this timer.
const WORKBENCH_OPEN_TIMEOUT_MS = 20000
// A failed login-home probe is retried instead of pinning the pane to '/'
// for the rest of the session. The cooldown keeps a sleeping host from
// costing an SSH handshake on every single tab switch.
const WORKBENCH_HOME_RETRY_MS = 2000
// Upper bound on a single home probe, so a hung fetch cannot keep the
// resource marked "in flight" and quietly block every later retry.
const WORKBENCH_HOME_PROBE_TIMEOUT_MS = 20000
// While a pane stays on an unreachable resource the probe backs off up to
// this cap, so a host that comes back is picked up without a tab switch
// while a dead one is not handshaked on a tight loop.
const WORKBENCH_HOME_MAX_RETRY_MS = 60000

/**
 * Exponential backoff for a pane parked on a resource that will not answer:
 * 2s, 4s, 8s … capped at a minute. Extracted so it can be unit-tested
 * without mounting the whole workbench.
 */
function homeRetryDelay(failures) {
  const count = Number.isFinite(failures) && failures > 0 ? Math.min(Math.floor(failures), 10) : 1
  return Math.min(WORKBENCH_HOME_RETRY_MS * 2 ** (count - 1), WORKBENCH_HOME_MAX_RETRY_MS)
}
const SIDEBAR_PREF_CACHE_KEY = 'dsh-ssh-workbench.sidebar.enabled'
const SIDEBAR_PREF_SOURCE = 'dsh-ssh-workbench-sidebar-pref'

function readSidebarPrefCache() {
  try {
    const stored = window.localStorage.getItem(SIDEBAR_PREF_CACHE_KEY)
    return stored == null ? true : stored === '1'
  } catch {
    return true
  }
}

function writeSidebarPrefCache(enabled) {
  try { window.localStorage.setItem(SIDEBAR_PREF_CACHE_KEY, enabled ? '1' : '0') } catch { /* storage unavailable */ }
}

export { SIDEBAR_PREF_CACHE_KEY, WORKBENCH_DARK_TERM_THEME, WORKBENCH_FILES_COLLAPSED_KEY, WORKBENCH_HOME_PROBE_TIMEOUT_MS, WORKBENCH_LIGHT_TERM_THEME, WORKBENCH_OPEN_TIMEOUT_MS, WORKBENCH_PANEL_ID, WORKBENCH_RATIO_KEY, WORKBENCH_THEME_KEY, homeRetryDelay, readSidebarPrefCache, writeSidebarPrefCache }
