import { services } from '../state/services.js'
import { apiPath } from '../api.js'

function saveBytesAsFile(bytes, fileName, mime) {
  const blob = new Blob([bytes], { type: mime || 'application/octet-stream' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = fileName
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1500)
}


/**
 * Reveal one Host-local path in Finder/Explorer. Prefer DSH's native
 * `desktopFiles` service (it works for files and folders and picks the
 * platform's own file manager); fall back to the Host's `open-in-app`
 * catalog for older hosts. Only Host paths resolve here, so callers gate
 * this to local browsing.
 */
async function revealHostPath(path) {
  if (typeof path !== 'string' || !path) return false
  const remote = services.desktopFilesRemote
  if (remote && typeof remote.open === 'function') {
    try {
      const result = await remote.open({ path, action: 'reveal' })
      if (result && result.ok === true) return true
    } catch { /* fall back to the directory catalog */ }
  }
  return launchHostApplication(defaultFileManagerId(), path)
}

/** Launch one catalog application for an absolute Host path. */
async function launchHostApplication(appId, path) {
  if (typeof appId !== 'string' || !appId || typeof path !== 'string' || !path) return false
  try {
    const response = await fetch(apiPath('/open-in-app/open'), {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ app: appId, path }),
    })
    return response.ok
  } catch {
    return false
  }
}

/** File-manager id from a Host catalog, used only for the legacy reveal path. */
function defaultFileManagerId() {
  const platform = typeof navigator !== 'undefined' ? String(navigator.platform || '') : ''
  return /win/i.test(platform) ? 'explorer' : FILE_MANAGER_APPS[0]
}

/**
 * OS file-association metadata for one Host path, or null when the native
 * `desktopFiles` service is unavailable. Entries are
 * `{ id, name, default, icon }` exactly as the native file rows use them.
 */
async function loadHostFileApplications(path) {
  const remote = services.desktopFilesRemote
  if (!remote || typeof remote.applications !== 'function') return null
  try {
    const result = await remote.applications({ path })
    if (result && result.ok === true && Array.isArray(result.value)) {
      return result.value.filter((app) => app && typeof app.id === 'string' && typeof app.name === 'string')
    }
  } catch { /* unavailable carrier reads as no association list */ }
  return null
}

/**
 * Open (or reveal) one Host file through the OS association list. `id`
 * selects an explicit handler; without it the OS default handles the file.
 */
async function openHostFile(path, options) {
  const remote = services.desktopFilesRemote
  if (!remote || typeof remote.open !== 'function') return false
  try {
    const request = options && options.reveal === true
      ? { path, action: 'reveal' }
      : { path, ...(options && options.id ? { application: options.id } : {}) }
    const result = await remote.open(request)
    return !!(result && result.ok === true)
  } catch {
    return false
  }
}

/**
 * The Host's installed application catalog, in Host order. DSH 0.3 serves
 * it from `/open-in-app/apps`; older hosts answered through the Session
 * Remote, which is still tried first so a downgrade keeps working.
 */
async function loadHostApplications(t) {
  const session = services.sessionRemote
  if (session && typeof session.workspacePathApplications === 'function') {
    try {
      const result = await session.workspacePathApplications({ path: '/' })
      if (result && result.ok === true && Array.isArray(result.value)) {
        return result.value.filter((item) => item && typeof item.id === 'string' && typeof item.name === 'string')
      }
    } catch { /* fall through to the 0.3 route */ }
  }
  try {
    // The catalog lives at the Host root, not under this plugin's prefix,
    // so it bypasses apiPath(): the desktop carrier would prepend /api.
    const response = await fetch('/open-in-app/apps', { credentials: 'same-origin' })
    if (!response.ok) return []
    const body = await response.json()
    const ids = Array.isArray(body?.apps) ? body.apps : []
    // Keep the Host's order and its file manager entry: the first app is
    // the native control's default, which is Finder on macOS and Explorer
    // on Windows. Hiding Finder was what made the default VS Code.
    return ids
      .filter((id, index) => typeof id === 'string' && id && ids.indexOf(id) === index)
      .map((id) => ({
        id,
        name: hostApplicationName(id, t),
        icon: `/open-in-app/icon/${encodeURIComponent(id)}`,
      }))
      .map((app, index) => (index === 0 ? { ...app, default: true } : app))
  } catch {
    return []
  }
}

/**
 * Open one local directory with the catalog's default application. The
 * Host's open route validates the id; files use the OS association list
 * instead because that route accepts directories only.
 */
async function openHostEntryInApp(entry, t = services.translate) {
  if (entry && entry.type === 'file') {
    const apps = await loadHostFileApplications(entry.path)
    const preferred = apps ? (apps.find((app) => app.default === true) || apps[0]) : null
    if (preferred && await openHostFile(entry.path, { id: preferred.id })) return true
    return openHostFile(entry.path)
  }
  const list = await loadHostApplications(t)
  const target = list.find((app) => app.default === true) || list.find((app) => app.id === 'finder') || list[0]
  if (target && await launchHostApplication(target.id, entry.path)) return true
  return revealHostPath(entry.path)
}

/** Catalog ids that mean "show it in the file manager" rather than "open it". */
const FILE_MANAGER_APPS = ['finder', 'explorer']

/**
 * Display name for one catalog id. The Host's app list is ids only, so the
 * label comes from the caller's dictionary: passing `t` in keeps this
 * module-level helper free of component scope.
 */
function hostApplicationName(id, t) {
  const label = (key, fallback) => (typeof t === 'function' ? t(key) : fallback)
  const known = {
    finder: label('files.appFinder', 'Finder'),
    explorer: label('files.appExplorer', 'File Explorer'),
    filemanager: label('files.appFileManager', 'File Manager'),
    terminal: label('files.appTerminal', 'Terminal'),
    vscode: 'VS Code',
    github: 'GitHub Desktop',
    iterm: 'iTerm',
    xcode: 'Xcode',
  }
  return known[id] ?? id
}

/**
 * Workspace-wide search backed by the Host's ripgrep pass. Matches are
 * `/`-joined paths relative to the session workspace root.
 */
async function searchHostWorkspace(sessionId, request) {
  const files = services.workspaceFilesRemote
  if (!files || typeof files.search !== 'function') return null
  try {
    const result = await files.search(sessionId, request)
    if (!result || result.ok !== true) return null
    return result.value || null
  } catch {
    return null
  }
}

export { launchHostApplication, loadHostApplications, loadHostFileApplications, openHostEntryInApp, openHostFile, revealHostPath, saveBytesAsFile, searchHostWorkspace }
