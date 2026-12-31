import { Modal, Select, UiButton, ensurePanelStyle, icon, iconClose, iconEye, iconSearch, panelUi } from '../ui/controls.js'
import { api, messageOf, post } from '../api.js'
import { FILES_IMAGE_TYPES, FILES_SEARCH_EXCLUDED, FILES_THUMB_CONCURRENCY, FILES_THUMB_MAX_BYTES, baseNameOf, dirNameOf, filePathDepth, filesExtension, filesFormatBytes, filesFormatTime, isWithinFilePath, parentRemotePath, pathSeparatorFor, refreshingIcon, relativeToRoot } from './paths.js'
import { LOCAL_REF, React, h, primitives, useCallback, useEffect, useRef, useState } from '../platform.js'
import { takeUploadSelection, transferStore } from '../transfer/store.js'
import { transferCenter } from '../transfer/center.js'
import { useFilePlaces } from './places.js'
import { FileViewport } from './viewport.js'
import { BatchControls, batchIcon, useBatchSelection } from './BatchControls.js'
import { services } from '../state/services.js'
import { FILES_MENU_TARGET, filesMenuEntryOf, filesMenuPanels } from './menu.js'
import { launchHostApplication, loadHostApplications, loadHostFileApplications, openHostEntryInApp, openHostFile, revealHostPath, searchHostWorkspace } from './host.js'
import { useUploadActions } from '../transfer/actions.js'
import { createDownloadActions } from '../transfer/download.js'
import { createCopyAction } from '../transfer/copy.js'
import { createFileActions } from './actions.js'
import { activeConversationSessionId, fileMentionText, fileReference, insertComposerReference } from '../composer/bridge.js'
import { iconArrowLeft, iconArrowUp16, iconAt, iconFolderOpen, iconGrid, iconHistory, iconHome, iconList, iconMore, iconRightUp } from '../ui/fileActions.js'
import { createFileEntries } from './entries.js'
import { ServersTabArtwork } from '../inventory/guide.js'
import { iconFolderPlus, iconUpload, nativeFileIcon, nativeFolderIcon } from './icons.js'
import { filesSpeed } from '../transfer/chunks.js'
import { renderFileDialogs } from './dialogs.js'
import { renderTransferHistory } from '../transfer/history.js'

function RemoteFilesPanel(props) {
  // Hierarchical browser (Luminax `remote-file-tree` behaviour) rendered in
  // the native Files chrome: one directory per view, breadcrumb navigation,
  // back/home/up, upload/download/copy transfers, rename/delete/copy-path,
  // transfer history and upload resume.
  const t = props.t ?? ((key) => key)
  ensurePanelStyle()
  /** Workbench mode: the owner picks the resource and hides this picker. */
  const controlledServer = typeof props.controlledServer === 'string' ? props.controlledServer : undefined
  const hideServerPicker = props.hideServerPicker === true
  const localMode = props.localMode === true
  const initialPath = typeof props.initialPath === 'string' && props.initialPath ? props.initialPath : '/'
  const navRoot = typeof props.rootPath === 'string' && props.rootPath ? props.rootPath : '/'
  const rootLabel = typeof props.rootLabel === 'string' && props.rootLabel ? props.rootLabel : (navRoot === '/' ? '/' : navRoot)
  const lockRoot = props.lockRoot === true
  /**
   * Local hierarchy page: it browses the Host's own disk, so uploads, new
   * folders and the transfer log — which exist for slow remote copies —
   * only add noise. The page keeps navigation, refresh, hidden files and
   * gains "open in app" instead.
   */
  const localChrome = localMode && props.openNative === true
  /**
   * The hierarchy page asks the Host for the session workspace root. Local
   * file routes use this id to scope the browser to that workspace instead
   * of the workbench's localRoot (Windows workspaces may live elsewhere).
   */
  const localSession = localMode && typeof props.sessionId === 'string' && props.sessionId ? props.sessionId : undefined
  // Transfer handles take precedence over a workspace session id. Adding
  // the workspace session to chunk/close requests would make the Host
  // resolve a different local adapter than the one that opened the handle.
  const filesPost = (path, payload, options) => post(path, localSession && !Object.hasOwn(payload ?? {}, 'session') ? { session: localSession, ...payload } : payload, options)
  const withinRoot = (value) => isWithinFilePath(value, navRoot)
  const [servers, setServers] = useState([])
  const [server, setServer] = useState(localMode ? (controlledServer ?? LOCAL_REF) : (controlledServer ?? ''))
  const [dir, setDir] = useState(initialPath)
  const [backStack, setBackStack] = useState([])
  const [entries, setEntries] = useState([])
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [editingPath, setEditingPath] = useState(false)
  const [pathDraft, setPathDraft] = useState('')
  const [menuOpen, setMenuOpen] = useState(false)
  const [dialog, setDialog] = useState(null)
  const [renameTarget, setRenameTarget] = useState(null)
  const [renameValue, setRenameValue] = useState('')
  /** Pending rename that hit an existing destination; awaiting overwrite confirmation. */
  const [renameOverwrite, setRenameOverwrite] = useState(null)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [rowMenuPath, setRowMenuPath] = useState('')
  const [conflict, setConflict] = useState(null)
  const [transfer, setTransfer] = useState(null)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [jobs, setJobs] = useState([])
  useEffect(() => historyOpen ? transferCenter.subscribe(setJobs) : undefined, [historyOpen])
  const [records, setRecords] = useState(transferStore.read)
  const [volatileHistory, setVolatileHistory] = useState(false)
  useEffect(() => transferStore.subscribe((rows, volatile) => { setRecords(rows); setVolatileHistory(volatile) }), [])
  const [discardTarget, setDiscardTarget] = useState(null)
  const uploadInputRef = useRef(null)
  const uploadIntent = useRef(null)
  const folderInput = useRef(null), folderIntent = useRef(null)
  const [uploadOpen, setUploadOpen] = useState(false)
  const [folderSelection, setFolderSelection] = useState(null)
  const resource = servers.find(row => row.id === server || row.name === server)
  const resourceId = resource?.id || server
  const places = useFilePlaces({ localMode, navRoot, resourceId: localMode ? resourceId : resource?.id, server, dir })
  const target = { server: controlledServer ?? server, dir, session: localSession, resourceId }
  const currentTarget = useRef(target)
  currentTarget.current = target
  const [showHidden, setShowHidden] = useState(() => {
    try { return window.localStorage.getItem('dsh-ssh-workbench.files.showHidden') === '1' } catch { return false }
  })
  /** 'list' or 'grid'; shared by every mount, so the choice follows the user. */
  const [viewMode, setViewMode] = useState(() => {
    try { return window.localStorage.getItem('dsh-ssh-workbench.files.viewMode') === 'grid' ? 'grid' : 'list' } catch { return 'list' }
  })
  /** Grid thumbnails for the current directory: path -> {url} | {failed:true}. */
  const [thumbs, setThumbs] = useState({})
  const thumbsRef = useRef({})
  /** Bumped whenever the panel moves: queued or in-flight reads become stale. */
  const thumbSeqRef = useRef(0)
  const thumbPendingRef = useRef(new Set())
  const thumbActiveRef = useRef(0)
  const thumbQueueRef = useRef([])
  const thumbEntriesRef = useRef(new Map())
  const thumbObserverRef = useRef(null)
  const thumbGridRef = useRef(null)
  const enqueueThumbRef = useRef(null)

  const markThumb = (seq, filePath, value) => {
    if (seq !== thumbSeqRef.current) {
      if (value && typeof value.url === 'string') URL.revokeObjectURL(value.url)
      return
    }
    thumbsRef.current[filePath] = value
    setThumbs({ ...thumbsRef.current })
  }

  const loadThumb = async (job) => {
    const { entry, seq } = job
    const mime = FILES_IMAGE_TYPES[filesExtension(entry.name)]
    if (!mime) { markThumb(seq, entry.path, { failed: true }); return }
    try {
      const body = await filesPost('/sftp/read', { ref: server, path: entry.path, base64: true, maxBytes: FILES_THUMB_MAX_BYTES })
      const result = body && body.result
      if (seq !== thumbSeqRef.current) return
      // Truncated bytes cannot decode; oversize files keep their icon.
      if (!result || result.truncated === true || typeof result.base64 !== 'string' || !result.base64) {
        markThumb(seq, entry.path, { failed: true })
        return
      }
      const binary = atob(result.base64)
      const bytes = new Uint8Array(binary.length)
      for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
      markThumb(seq, entry.path, { url: URL.createObjectURL(new Blob([bytes], { type: mime })) })
    } catch {
      markThumb(seq, entry.path, { failed: true })
    }
  }

  const pumpThumbs = function pump() {
    while (thumbActiveRef.current < FILES_THUMB_CONCURRENCY && thumbQueueRef.current.length > 0) {
      const job = thumbQueueRef.current.shift()
      thumbPendingRef.current.delete(job.entry.path)
      if (job.seq !== thumbSeqRef.current || thumbsRef.current[job.entry.path] !== undefined) continue
      thumbActiveRef.current += 1
      void loadThumb(job).catch(() => {}).finally(() => {
        thumbActiveRef.current -= 1
        pump()
      })
    }
  }

  const enqueueThumb = (entry) => {
    const filePath = entry.path
    if (!filePath || thumbsRef.current[filePath] !== undefined) return
    // Listing data already carries the size, so oversize files never
    // start a download that would only end in a truncated fallback.
    if (Number.isFinite(entry.size) && entry.size > FILES_THUMB_MAX_BYTES) {
      thumbsRef.current[filePath] = { failed: true }
      setThumbs({ ...thumbsRef.current })
      return
    }
    if (thumbPendingRef.current.has(filePath)) return
    thumbPendingRef.current.add(filePath)
    thumbQueueRef.current.push({ entry, seq: thumbSeqRef.current })
    pumpThumbs()
  }

  const observeThumb = (node) => {
    if (node == null) return
    if (thumbObserverRef.current) thumbObserverRef.current.observe(node)
  }

  // Thumbnails belong to one directory: drop the blob URLs whenever the
  // panel moves, so memory stays bounded by what is on screen.
  useEffect(() => {
    const stale = thumbsRef.current
    thumbsRef.current = {}
    thumbSeqRef.current += 1
    thumbPendingRef.current = new Set()
    thumbQueueRef.current = []
    setThumbs({})
    return () => {
      for (const item of Object.values(stale)) {
        if (item && typeof item.url === 'string') URL.revokeObjectURL(item.url)
      }
    }
  }, [server, dir])

  useEffect(() => {
    const map = new Map()
    for (const entry of entries) map.set(entry.path, entry)
    thumbEntriesRef.current = map
  }, [entries])

  useEffect(() => { enqueueThumbRef.current = enqueueThumb })

  // Only grid tiles mount placeholders, so only they schedule reads; the
  // observer preloads a little beyond the viewport as the user scrolls.
  useEffect(() => {
    if (viewMode !== 'grid' || typeof IntersectionObserver === 'undefined') return undefined
    const observer = new IntersectionObserver((records, obs) => {
      for (const record of records) {
        if (!record.isIntersecting) continue
        const node = record.target
        obs.unobserve(node)
        const entry = thumbEntriesRef.current.get(node.getAttribute('data-sdh-thumb-path') || '')
        if (entry) enqueueThumbRef.current(entry)
      }
    }, { root: null, rootMargin: '120px' })
    thumbObserverRef.current = observer
    const root = thumbGridRef.current
    if (root) for (const node of root.querySelectorAll('[data-sdh-thumb-path]')) observer.observe(node)
    return () => { observer.disconnect(); thumbObserverRef.current = null }
  }, [viewMode])
  /** Local hierarchy page only: workspace-wide search driven by ripgrep on the Host. */
  const [searchOpen, setSearchOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [searchState, setSearchState] = useState(null)
  const searchSeqRef = useRef(0)
  /** Local hierarchy page only: the Host's own app list for "open in app". */
  const [hostApps, setHostApps] = useState(null)
  const [appsOpen, setAppsOpen] = useState(false)
  const Menu = primitives && primitives.Menu
  const Toast = primitives && primitives.Toast
  const ChevronIcon = primitives && primitives.IconChevronDownOutlineRegular
  const RefreshIcon = primitives && primitives.IconRefreshOutlineRegular
  /** Newest directory request wins; older responses are discarded (M8/R2). */
  const loadSeqRef = useRef(0)
  const [listingFailed, setListingFailed] = useState(false)
  /**
   * The official context menu resolves rows by target value, so each panel
   * publishes its handlers under a stable id while it is mounted.
   */
  const panelIdRef = useRef('')
  if (!panelIdRef.current) panelIdRef.current = `files-${++services.filesMenuSeq}`
  const menuBoxRef = useRef({ menuActions: null })
  // Transient row confirmations render through the shell Toast when it is
  // available, so they never reflow the file list.
  const [toast, setToast] = useState(null)
  const toastSeqRef = useRef(0)
  // Publish during render so an already-open menu sees fresh handlers, and
  // re-publish from the effect because StrictMode unmounts once on mount.
  filesMenuPanels.set(panelIdRef.current, menuBoxRef.current)
  useEffect(() => {
    const id = panelIdRef.current
    filesMenuPanels.set(id, menuBoxRef.current)
    return () => { filesMenuPanels.delete(id) }
  }, [])

  useEffect(() => {
    let live = true
    if (localMode) {
      setServers([{ name: LOCAL_REF, id: LOCAL_REF, enabled: true }])
      setServer(LOCAL_REF)
      return
    }
    api('/servers')
      .then((body) => {
        if (!live) return
        const list = (body.servers || []).filter((entry) => entry.enabled !== false)
        setServers(list)
        // Never pick a server automatically: the header picker asks first.
      })
      .catch((cause) => { if (live) setError(messageOf(cause)) })
    return () => { live = false }
  }, [localMode])

  // Workbench owns the resource selection; a change resets navigation so a
  // directory from the previous server never mixes with the new listing.
  useEffect(() => {
    if (controlledServer === undefined) return
    // Drop any response still in flight for the previous selection.
    loadSeqRef.current += 1
    setBackStack([])
    setDir(initialPath)
    setError('')
    setNotice('')
    setServer(controlledServer)
  }, [controlledServer, initialPath])

  const sortEntries = (list) => list.slice().sort((left, right) => {
    if (left.type !== right.type) return left.type === 'dir' ? -1 : 1
    return String(left.name).localeCompare(String(right.name))
  })

  // Directory requests can overlap when navigation outruns the network:
  // only the newest response may land, and only it may clear `loading`.
  const loadDir = useCallback(async (name, path, force = false) => {
    if (!name) return
    const seq = loadSeqRef.current + 1
    loadSeqRef.current = seq
    setListingFailed(false)
    setLoading(true)
    setError('')
    try {
      const body = await filesPost('/sftp/list', { ref: name, path, ...(force ? { refresh: true } : {}) })
      if (seq !== loadSeqRef.current) return
      setEntries(sortEntries(body.result || []))
      places.recordVisit(name, path)
    } catch (cause) {
      if (seq !== loadSeqRef.current) return
      setListingFailed(true)
      setError(messageOf(cause))
      setEntries([])
    } finally {
      if (seq === loadSeqRef.current) setLoading(false)
    }
  }, [localSession, resourceId])
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false; loadSeqRef.current += 1 }
  }, [])

  useEffect(() => {
    if (!server) { setEntries([]); return }
    // Warm the pooled connection while the directory listing is fetched.
    post('/server/warm', { ref: server }).catch(() => {})
    void loadDir(server, dir)
  }, [server, dir, loadDir])

  // Local hierarchy page: the Host's own app list, so "open in app" can
  // offer the same menu as DSH's native split button.
  useEffect(() => {
    if (!localChrome) return undefined
    let live = true
    void loadHostApplications(t).then((list) => { if (live) setHostApps(list) })
    return () => { live = false }
  }, [localChrome, dir])

  // Local hierarchy page: one workspace-wide search per settled query; a
  // newer query aborts the answer of the older one.
  useEffect(() => {
    if (!localChrome || !searchOpen) return undefined
    const text = String(query || '').trim()
    if (!text) {
      searchSeqRef.current += 1
      setSearchState(null)
      return undefined
    }
    if (typeof props.sessionId !== 'string' || !props.sessionId) return undefined
    const seq = searchSeqRef.current + 1
    searchSeqRef.current = seq
    setSearchState({ loading: true, matches: [], truncated: false, incomplete: false })
    const timer = setTimeout(() => {
      void searchHostWorkspace(props.sessionId, {
        query: text,
        excludedPaths: FILES_SEARCH_EXCLUDED,
        includeHidden: showHidden === true,
        respectGitignore: true,
      }).then((answer) => {
        if (seq !== searchSeqRef.current) return
        if (!answer) {
          setSearchState({ loading: false, failed: true, matches: [], truncated: false, incomplete: false })
          return
        }
        setSearchState({
          loading: false,
          failed: false,
          matches: Array.isArray(answer.matches) ? answer.matches : [],
          truncated: answer.truncated === true,
          incomplete: answer.incomplete === true,
        })
      })
    }, 180)
    return () => { clearTimeout(timer) }
  }, [localChrome, searchOpen, query, showHidden, props.sessionId])

  useEffect(() => () => { searchSeqRef.current += 1 }, [])

  const navigate = (next) => {
    const target = String(next || '/').trim() || '/'
    if (target === dir) return
    if (lockRoot && !withinRoot(target)) {
      setError(t('files.outsideRoot'))
      return
    }
    setBackStack((stack) => [...stack, dir])
    setDir(target)
    setNotice('')
  }
  useEffect(() => {
    if (props.terminalCwd?.path && server === controlledServer) navigate(props.terminalCwd.path)
  }, [props.terminalCwd, server, controlledServer])
  const goBack = () => {
    if (backStack.length === 0) return
    setDir(backStack[backStack.length - 1])
    setBackStack(backStack.slice(0, -1))
  }
  const goUp = () => {
    if (!dir || dir === navRoot) return
    const parent = parentRemotePath(dir) || navRoot
    navigate(isWithinFilePath(parent, navRoot) ? parent : navRoot)
  }
  const goHome = () => navigate(navRoot)
  const beginPathEdit = () => {
    setPathDraft(dir)
    setEditingPath(true)
  }
  const submitPath = () => {
    const next = pathDraft.trim() || '/'
    setEditingPath(false)
    navigate(next)
  }
  const writeClipboard = async (value) => {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(value)
      return
    }
    const area = document.createElement('textarea')
    area.value = value
    document.body.appendChild(area)
    area.select()
    document.execCommand('copy')
    area.remove()
  }
  const copyPathValue = async (value) => {
    try {
      await writeClipboard(value)
      setNotice(t('files.copyPathDone', { path: value }))
    } catch (cause) {
      setError(messageOf(cause))
    }
  }
  const toggleHidden = () => {
    setShowHidden((value) => {
      const next = !value
      try { window.localStorage.setItem('dsh-ssh-workbench.files.showHidden', next ? '1' : '0') } catch { /* storage unavailable */ }
      return next
    })
  }
  const chooseView = (next) => {
    if (next !== 'grid' && next !== 'list') return
    setViewMode(next)
    try { window.localStorage.setItem('dsh-ssh-workbench.files.viewMode', next) } catch { /* storage unavailable */ }
  }
  const openFile = (entry) => {
    const actions = (props.tabInfo && props.tabInfo.tab && props.tabInfo.tab.actions) || props.actions
    // In the takeover of DSH's native files page, use the official
    // resource protocol with an absolute path. DSH 0.4's workspace files
    // authorization rejects workspace-relative paths in this address
    // (path must be absolute), even though the tab is session-scoped.
    if (props.openNative === true && actions && typeof actions.openResource === 'function' && typeof props.sessionId === 'string' && typeof props.rootPath === 'string') {
      const root = String(props.rootPath).replace(/[\\/]+$/, '')
      const full = String(entry.path)
      const rootLower = root.toLowerCase()
      const fullLower = full.toLowerCase()
      const withinRoot = root === ''
        ? /^[\\/]/.test(full)
        : fullLower.startsWith(`${rootLower}/`) || fullLower.startsWith(`${rootLower}\\`)
      if (withinRoot && full) {
        const absolute = full.replace(/\\/g, '/')
        const encoded = absolute.split('/').map((part) => encodeURIComponent(part).replace(/%3A/gi, ':')).join('/')
        const address = `dsh-resource://file/session/${encodeURIComponent(props.sessionId)}/${encoded}`
        const panel = props.tabInfo && props.tabInfo.panel
        if (panel && panel.isFloating !== true && panel.id) actions.openResource(address, { paneId: panel.id })
        else actions.openResource(address)
        return
      }
    }
    if (!actions || typeof actions.openTab !== 'function') {
      setError(t('files.openUnavailable'))
      return
    }
    // The workbench renders its own preview pane from these params; the
    // sidebar host opens a `sdh-file` tab from the same payload.
    actions.openTab('sdh-file', { params: { server, path: entry.path, name: entry.name, type: entry.type } })
  }

  // Freeze the resource at dispatch; never refresh or toast on a different listing.
  const isCurrent = () => mounted.current && Object.keys(target).every(key => currentTarget.current[key] === target[key])
  const transferUI = {
    setBusy, setError: value => { if (isCurrent()) setError(value) },
    setNotice: value => { if (isCurrent()) setNotice(value) },
    loadDir: (...args) => isCurrent() && loadDir(...args),
    filesPost: (path, body, options) => {
      if (localMode || !body?.ref) return filesPost(path, body, options)
      if (!resource?.id || server !== target.server) throw new Error(t('workbench.targetChanged'))
      const { id, host, port, username } = resource
      return filesPost(path, { ...body, ref: id, expectedTarget: { id, host, port, username } }, options)
    },
  }
  const { pushRecord, removeRecord, clearRecords, beginTransfer, patchTransfer, endTransfer, cancelTransfer, transferProgress, resolveConflict, stageRequest, writeChunk, triggerUploadInput, discardPartial, onPickedFiles } = useUploadActions({ ...transferUI, server, setTransfer, dir, setConflict, t, uploadInputRef, busy, transfer, target, uploadIntent, setDiscardTarget, entries, currentTarget })
  const { downloadFile } = createDownloadActions({ ...transferUI, beginTransfer, t, server, patchTransfer, transferProgress, pushRecord, endTransfer, busy, transfer })
  const { copyFileEntry } = createCopyAction({ ...transferUI, server, busy, transfer, entries, dir, beginTransfer, t, stageRequest, patchTransfer, transferProgress, writeChunk, pushRecord, endTransfer })
  const { submitRename, submitRenameOverwrite, confirmDelete, submitDialog } = createFileActions({ renameTarget, renameValue, setError, t, setRenameTarget, setBusy, filesPost, server, setNotice, loadDir, dir, setRenameOverwrite, renameOverwrite, deleteTarget, setDeleteTarget, dialog, lockRoot, withinRoot, setDialog, navigate })
  // ── row menu ────────────────────────────────────────────────────────
  /** Flash the inline notice line, then clear it. */
  const flashNotice = (text) => {
    setNotice(text)
    setTimeout(() => setNotice(''), 2600)
  }
  // Row-level confirmations (mention/copy) go through the shell Toast when
  // the host exposes it: the inline line sits inside the column, so showing
  // it would push the whole file list down for the duration of the flash.
  const flashToast = (text) => {
    if (Toast == null) { flashNotice(text); return }
    toastSeqRef.current += 1
    setToast({ seq: toastSeqRef.current, text })
  }
  /**
   * Turn one row into an `@` reference in the conversation composer. Goes
   * through the same session-scoped event the `@` menu uses, so the chip
   * renders natively; falls back to plain mention text.
   */
  const mentionEntry = (entry) => {
    const isDir = entry.type === 'dir'
    // Remote rows carry their target in the reference: a bare path would
    // force the model to probe every managed resource to find the file.
    const remoteServer = !localMode && server && server !== LOCAL_REF
      ? (servers.find((row) => row.id === server || row.name === server)?.name ?? server)
      : ''
    if (!localMode && !remoteServer) {
      flashToast(t('files.mentionNoServer'))
      return
    }
    const mention = fileMentionText(entry.path, isDir, remoteServer)
    const bridge = services.composerBridge
    if (!mention || !bridge || !bridge.actions) {
      flashToast(t('files.mentionFailed'))
      return
    }
    const displayName = remoteServer ? `${remoteServer}:${entry.name}` : entry.name
    const label = t('files.mentioned', { name: displayName })
    try {
      const sessionId = localSession || bridge.sessionId || activeConversationSessionId()
      if (sessionId && insertComposerReference(sessionId, fileReference(mention, entry.name, isDir, remoteServer))) {
        flashToast(label)
        return
      }
      // A quoted directory keeps its quote open for completion, so it ends
      // without a closing quote and needs no trailing space either.
      const open = mention.startsWith('@"') && !mention.endsWith('"')
      const span = bridge.actions.captureInsertion()
      if (bridge.actions.insertText(open ? mention : `${mention} `, span)) flashToast(label)
      else flashToast(t('files.mentionFailed'))
    } catch {
      flashToast(t('files.mentionFailed'))
    }
  }
  const handleRowAction = (entry, action) => {
    if (action === 'download') { void downloadFile(entry); return }
    if (action === 'copyFile') { void copyFileEntry(entry); return }
    if (action === 'openInApp') { void openHostEntryInApp(entry); return }
    if (action === 'revealInApp') { void revealHostPath(entry.path); return }
    if (action === 'copyPath') { void copyPathValue(entry.path); return }
    if (action === 'rename') { setRenameTarget(entry); setRenameValue(entry.name); return }
    if (action === 'delete') { setDeleteTarget(entry); return }
  }
  const rowMenuItems = (entry) => {
    const isDir = entry.type === 'dir'
    const items = []
    if (!isDir && !localChrome) items.push({ id: 'download', label: t('files.downloadFile') })
    if (!isDir && !localChrome) items.push({ id: 'copyFile', label: t('files.copyFile') })
    if (localChrome) {
      const apps = Array.isArray(hostApps) ? hostApps : []
      const defaultApp = apps.find((app) => app.default === true) || apps[0] || null
      if (!isDir) {
        // Files go through the OS association list, never the directory
        // catalog: opening a file is the native default-application action.
        items.push({ id: 'openInApp', label: t('files.openInDefaultApp') })
      } else if (apps.length > 0) {
        items.push({
          id: 'openWith',
          label: defaultApp
            ? t('files.openInAppWith', { app: defaultApp.name })
            : t('files.openInApp'),
          submenu: apps.map((app) => ({
            id: `app:${app.id}`,
            label: app.default === true
              ? t('files.openInAppDefault', { app: app.name })
              : app.name,
          })),
        })
      } else {
        items.push({ id: 'openInApp', label: t('files.openInApp') })
      }
      items.push({ id: 'revealInApp', label: t('files.revealInApp') })
    }
    items.push({ id: 'copyPath', label: t('files.copyPathEntry') })
    items.push({ id: 'rename', label: t('files.rename') })
    items.push({ id: 'delete', label: t('files.delete') })
    return items
  }
  /** Run one row action, turning a rejection into the inline error line. */
  const runRowAction = (entry, action) => {
    try {
      handleRowAction(entry, action)
    } catch (cause) {
      setError(t('files.actionFailed', { message: messageOf(cause) }))
    }
  }
  /**
   * Official `MenuAction[]` for one row. The context menu service resolves
   * these lazily, so labels are evaluated at open time and stay localized.
   */
  const rowMenuActions = async (entry) => {
    const isDir = entry.type === 'dir'
    const actions = []
    if (!isDir) {
      actions.push({
        id: 'open',
        label: t('files.openFile'),
        run: () => openFile(entry),
      })
    }
    if (!isDir && !localChrome) {
      actions.push({
        id: 'download',
        label: t('files.downloadFile'),
        separatorBefore: actions.length > 0,
        run: () => runRowAction(entry, 'download'),
      })
      actions.push({
        id: 'copyFile',
        label: t('files.copyFile'),
        run: () => runRowAction(entry, 'copyFile'),
      })
    }
    if (localChrome) {
      if (!isDir) {
        // Native file rows open through the OS association list: the
        // default handler opens the file and "Show in Finder" reveals it.
        // The directory catalog cannot open files (its Host route only
        // accepts existing directories).
        const apps = await loadHostFileApplications(entry.path)
        const preferred = apps ? (apps.find((app) => app.default === true) || apps[0] || null) : null
        actions.push({
          id: 'openDefault',
          label: preferred
            ? t('files.openInAppWith', { app: preferred.name })
            : t('files.openInDefaultApp'),
          separatorBefore: actions.length > 0,
          run: () => { void openHostFile(entry.path, preferred ? { id: preferred.id } : undefined) },
        })
      } else if (Array.isArray(hostApps) && hostApps.length > 0) {
        // Directories keep the native split button's catalog shape: one
        // "Open with" submenu listing every installed application (the
        // default carries its marker), then a separate reveal row.
        const apps = hostApps
        const defaultApp = apps.find((app) => app.default === true) || apps[0] || null
        actions.push({
          id: 'openWith',
          label: defaultApp
            ? t('files.openInAppWith', { app: defaultApp.name })
            : t('files.openInApp'),
          separatorBefore: actions.length > 0,
          children: apps.map((app) => ({
            id: `app:${app.id}`,
            label: app.default === true
              ? t('files.openInAppDefault', { app: app.name })
              : app.name,
            run: () => { void launchHostApplication(app.id, entry.path) },
          })),
        })
      } else {
        actions.push({
          id: 'openInApp',
          label: t('files.openInApp'),
          separatorBefore: actions.length > 0,
          run: () => runRowAction(entry, 'openInApp'),
        })
      }
      actions.push({
        id: 'revealInApp',
        label: t('files.revealInApp'),
        run: () => runRowAction(entry, 'revealInApp'),
      })
    }
    actions.push({
      id: 'copyPath',
      label: t('files.copyPathEntry'),
      separatorBefore: actions.length > 0,
      run: () => runRowAction(entry, 'copyPath'),
    })
    actions.push({
      id: 'rename',
      label: t('files.rename'),
      run: () => runRowAction(entry, 'rename'),
    })
    actions.push({
      id: 'delete',
      label: t('files.delete'),
      danger: true,
      separatorBefore: true,
      run: () => runRowAction(entry, 'delete'),
    })
    return actions
  }
  /** What the context menu service captures for one row. */
  const menuTargetOf = (entry) => ({
    kind: FILES_MENU_TARGET,
    value: {
      panel: panelIdRef.current,
      path: entry.path,
      name: entry.name,
      type: entry.type === 'dir' ? 'dir' : 'file',
      size: Number.isFinite(entry.size) ? entry.size : 0,
    },
  })
  const useContextMenu = props.useContextMenu
  const renderFactorySlot = props.renderFactorySlot
  const getTriggerProps = (() => {
    if (typeof useContextMenu !== 'function') return null
    try {
      const bindings = useContextMenu()
      return bindings && typeof bindings.getTriggerProps === 'function' ? bindings.getTriggerProps : null
    } catch {
      return null
    }
  })()
  /**
   * Publish row handlers for the context menu service. Reassigned on every
   * render so the closure always sees the latest directory and state.
   */
  menuBoxRef.current.menuActions = (value) => {
    const row = filesMenuEntryOf(value)
    return row ? rowMenuActions(row) : []
  }
  const renderRowMenu = (entry) => {
    const mentionButton = h('button', {
      type: 'button',
      className: 'dsh-ssh-workbench-row-mention',
      title: t('files.mention'),
      'aria-label': `${t('files.mention')} ${entry.name}`,
      onClick: (event) => {
        event.stopPropagation()
        setRowMenuPath('')
        mentionEntry(entry)
      },
    }, iconAt())
    const moreButton = h('button', {
      type: 'button',
      className: 'dsh-ssh-workbench-row-more',
      title: t('files.more'),
      'aria-label': `${t('files.more')} ${entry.name}`,
      onClick: (event) => {
        event.stopPropagation()
        setRowMenuPath((current) => (current === entry.path ? '' : entry.path))
      },
    }, iconMore())
    const menuTarget = menuTargetOf(entry)
    // Prefer the official ellipsis trigger so right-click, Shift+F10 and the
    // button share one menu surface; fall back to our own Menu when the
    // renderer does not expose the factory slot.
    if (typeof renderFactorySlot === 'function') {
      const official = renderFactorySlot('contextMenu.button', {
        target: menuTarget,
        label: t('files.more'),
        // `row` is the shipped list-row geometry (24px target, 14px glyph),
        // matching the @ button beside it; omitting it renders a bare
        // native button, which is what broke on the 0.3 upgrade.
        size: 'row',
        className: 'dsh-ssh-workbench-row-more',
      }, {
        fallback: h('span', { className: 'dsh-ssh-workbench-row-actions' }, mentionButton, moreButton),
      })
      if (official != null) {
        return h('span', { className: 'dsh-ssh-workbench-row-actions' }, mentionButton, official)
      }
    }
    if (Menu == null) return h('span', { className: 'dsh-ssh-workbench-row-actions' }, mentionButton)
    return h(Menu, {
      open: rowMenuPath === entry.path,
      autoFocus: true,
      portal: true,
      dense: true,
      align: 'end',
      onClose: () => setRowMenuPath(''),
      items: rowMenuItems(entry),
      onSelect: (id) => {
        setRowMenuPath('')
        if (id.startsWith('app:')) {
          void launchHostApplication(id.slice(4), entry.path)
          return
        }
        handleRowAction(entry, id)
      },
      anchor: h('span', { className: 'dsh-ssh-workbench-row-actions' }, mentionButton, moreButton),
    })
  }

  const selection = useBatchSelection(entries, target, showHidden)
  const folderFiles = folderSelection?.scope === selection.scope ? folderSelection.files : null
  useEffect(() => { setUploadOpen(false); setFolderSelection(null) }, [selection.scope, historyOpen, !!selection.picked])
  useEffect(() => { if (historyOpen) selection.setPicked(null) }, [historyOpen])
  const onFolder = event => {
    const files = Array.from(event.target.files || [])
    event.target.value = ''
    const valid = takeUploadSelection(folderIntent, currentTarget.current)
    if (!files.length) return
    if (!valid || selection.picked || historyOpen || busy || server !== target.server) return setError(t('files.targetChanged'))
    if (files.some(file => !file.webkitRelativePath?.includes('/'))) return setError(t('files.folderUnsupported'))
    setFolderSelection({ scope: selection.scope, files })
  }
  const { visibleEntries, renderListRow, renderGridTile } = createFileEntries({ selection, showHidden, entries, navigate, openFile, getTriggerProps, menuTargetOf, renderRowMenu, thumbs, observeThumb })
  const upRow = dir === navRoot ? null : h('div', {
    className: 'dsh-ssh-workbench-files-row', role: 'button', tabIndex: 0, title: t('files.up'),
    onClick: goUp,
    onKeyDown: (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); goUp() } },
  },
    h('span', { style: { display: 'inline-flex', flexShrink: 0, color: 'var(--dsw-alias-label-tertiary)' } }, iconArrowUp16()),
    h('span', { style: { flex: 1, minWidth: 0, color: 'var(--dsw-alias-label-secondary)' } }, '..'),
  )
  const upTile = dir === navRoot ? null : h('div', {
    className: 'dsh-ssh-workbench-files-tile', role: 'button', tabIndex: 0, title: t('files.up'),
    onClick: goUp,
    onKeyDown: (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); goUp() } },
  },
    h('span', { className: 'dsh-ssh-workbench-files-tile-icon' }, iconArrowUp16()),
    h('span', { className: 'dsh-ssh-workbench-files-tile-name' }, '..'),
  )
  const crumbs = (() => {
    const list = [{ label: rootLabel, path: navRoot }]
    const rootText = String(navRoot || '/')
    const dirText = String(dir || navRoot || '/')
    const sep = pathSeparatorFor(rootText)
    if (!dirText) return list
    // Segment-aware and separator-agnostic: `/a/bc` is not inside `/a/b`,
    // and `C:\work` matches a root written as `C:/work`.
    const relative = relativeToRoot(dirText, rootText)
    if (relative === null || relative === '') return list
    let accumulated = rootText === '/' ? '' : rootText
    for (const part of relative.split(/[\\/]+/).filter(Boolean)) {
      accumulated = accumulated === '' ? `${sep}${part}` : `${accumulated.replace(/[\\/]+$/, '')}${sep}${part}`
      list.push({ label: part, path: accumulated })
    }
    return list
  })()
  const pickerButton = h('button', {
    type: 'button',
    className: 'main',
    title: server || t('files.chooseServer'),
    'aria-label': t('files.chooseServer'),
    'aria-haspopup': 'menu',
    'aria-expanded': menuOpen,
    disabled: servers.length === 0,
    onClick: () => setMenuOpen((value) => !value),
  },
    h(ServersTabArtwork, { size: 14 }),
    h('span', { style: { maxWidth: 100, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, server || t('files.chooseServer')),
  )
  const pickerChevron = h('button', {
    type: 'button',
    className: 'chevron',
    title: t('files.serverMenu'),
    'aria-label': t('files.serverMenu'),
    'aria-haspopup': 'menu',
    'aria-expanded': menuOpen,
    disabled: servers.length === 0,
    onClick: () => setMenuOpen((value) => !value),
  }, ChevronIcon ? h(ChevronIcon, { size: 12 }) : icon(12, [h('polyline', { points: '6 9 12 15 18 9' })]))
  const pickerAnchor = h('div', { style: { display: 'inline-flex' } }, h('div', { className: 'dsh-ssh-workbench-files-split' }, pickerButton, pickerChevron))
  const picker = Menu != null
    ? h(Menu, {
        open: menuOpen,
        autoFocus: true,
        portal: true,
        dense: true,
        align: 'end',
        onClose: () => setMenuOpen(false),
        items: servers.map((entry) => ({
          id: entry.name,
          icon: h(ServersTabArtwork, { size: 14 }),
          label: entry.name,
        })),
        onSelect: (id) => {
          setMenuOpen(false)
          if (id === server) return
          setBackStack([])
          setDir('/')
          setError('')
          setNotice('')
          setServer(id)
        },
        anchor: pickerAnchor,
      })
    : h('div', { style: { width: 120, flexShrink: 0 } },
        h(Select, {
          className: 'dsh-ssh-workbench-input dsh-ssh-workbench-input-compact',
          style: { height: 28 },
          value: server,
          options: [{ value: '', label: t('files.chooseServer') }].concat(servers.map((entry) => ({ value: entry.name, label: entry.name }))),
          ariaLabel: t('files.chooseServer'),
          onChange: (next) => {
            setBackStack([])
            setDir('/')
            setServer(next)
          },
        }),
      )

  const tool = (label, glyph, onClick, disabled, extra = {}) => h('button', {
    className: 'dsh-ssh-workbench-files-tool',
    title: label,
    'aria-label': label,
    disabled: disabled === true,
    onClick,
    ...extra,
  }, glyph)

  // ── local hierarchy page: search + "open in app" split button ───────
  // DSH's native files page ships a reload, a search toggle and an
  // "open in app" split button; the takeover keeps the same footprint and
  // only adds the hierarchy navigation around it.
  const searchActive = localChrome && searchOpen
  const searchText = String(query || '').trim()
  const searchResults = searchActive && searchText ? searchState : null
  // List/grid switch: the hierarchy page's source list and the remote
  // browser both read the same persisted preference, so flipping it in one
  // mount is reflected in the other on the next render.
  const viewSwitch = h('div', {
    className: 'dsh-ssh-workbench-view-switch',
    role: 'group',
    'aria-label': t('files.viewList') + ' / ' + t('files.viewGrid'),
    'data-sdh-files-view-switch': '',
  },
    tool(t('files.viewList'), iconList(), () => chooseView('list'), !server, { 'aria-pressed': viewMode === 'list', 'data-sdh-files-view': 'list' }),
    tool(t('files.viewGrid'), iconGrid(), () => chooseView('grid'), !server, { 'aria-pressed': viewMode === 'grid', 'data-sdh-files-view': 'grid' }),
  )
  const searchToggle = localChrome
    ? tool(t('files.search'), iconSearch(), () => {
        setSearchOpen((value) => {
          const next = !value
          if (!next) setQuery('')
          return next
        })
      }, !server, { 'aria-pressed': searchOpen, 'data-sdh-files-search-toggle': '' })
    : null
  const searchBar = searchActive
    ? h('div', { 'data-sdh-files-search-bar': '', className: 'dsh-ssh-workbench-files-search' },
        h('div', { className: 'dsh-ssh-workbench-files-search-field' },
          h('span', { className: 'dsh-ssh-workbench-files-search-glyph' }, iconSearch()),
          h('input', {
            autoFocus: true,
            className: 'dsh-ssh-workbench-files-search-input',
            value: query,
            placeholder: t('files.searchPlaceholder'),
            'aria-label': t('files.search'),
            onChange: (event) => setQuery(event.target.value),
            onKeyDown: (event) => {
              if (event.key !== 'Escape') return
              event.preventDefault()
              setSearchOpen(false)
              setQuery('')
            },
          }),
          query
            ? h('button', {
                type: 'button',
                className: 'dsh-ssh-workbench-files-search-clear',
                title: t('files.searchClear'),
                'aria-label': t('files.searchClear'),
                onClick: () => setQuery(''),
              }, iconClose())
            : null,
        ),
      )
    : null
  const searchResultPath = (match) => {
    const relative = String(match.path || '').replace(/^[\\/]+/, '')
    if (!relative) return dir
    // Keep the separator the navigation root uses so Windows results stay
    // `C:\a\b` instead of mixing in forward slashes.
    const sep = pathSeparatorFor(navRoot)
    const root = String(navRoot || sep).replace(/[\\/]+$/, '')
    if (root === '' || root === '/' || root === '\\') return `${sep}${relative.replace(/[\\/]+/g, sep)}`
    return `${root}${sep}${relative.replace(/[\\/]+/g, sep)}`
  }
  const searchView = searchResults
    ? h('div', { 'data-sdh-files-search-results': '', style: { display: 'flex', flexDirection: 'column' } },
        searchResults.loading
          ? h('div', { className: 'dsh-ssh-workbench-empty' }, t('files.searching'))
          : searchResults.failed
            ? h('div', { className: 'dsh-ssh-workbench-empty' }, t('files.searchFailed'))
            : searchResults.matches.length === 0
              ? h('div', { className: 'dsh-ssh-workbench-empty' }, t('files.searchEmpty'))
              : searchResults.matches.map((match) => {
                  const isDir = match.type === 'directory'
                  const full = searchResultPath(match)
                  const relative = String(match.path || '')
                  const depth = filePathDepth(relative)
                  const name = baseNameOf(relative) || relative
                  const entry = { path: full, name, type: isDir ? 'dir' : 'file' }
                  return h('div', {
                    key: relative,
                    className: 'dsh-ssh-workbench-files-row',
                    'data-sdh-files-search-row': isDir ? 'dir' : 'file',
                    'data-sdh-files-path': full,
                    role: 'button',
                    tabIndex: 0,
                    title: full,
                    style: { paddingLeft: 10 + depth * 18 },
                    onClick: () => { if (isDir) { setSearchOpen(false); setQuery(''); navigate(full) } else openFile(entry) },
                    onKeyDown: (event) => {
                      if (event.key !== 'Enter' && event.key !== ' ') return
                      event.preventDefault()
                      if (isDir) { setSearchOpen(false); setQuery(''); navigate(full) } else openFile(entry)
                    },
                  },
                    h('span', { style: { display: 'inline-flex', flexShrink: 0, color: isDir ? 'var(--dsw-alias-label-tertiary)' : undefined } }, isDir ? nativeFolderIcon(false) : nativeFileIcon(name)),
                    h('span', { style: { flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, name),
                    h('span', { className: 'dsh-ssh-workbench-files-search-dir', title: full }, dirNameOf(relative)),
                  )
                }),
        searchResults.matches.length > 0 && (searchResults.truncated || searchResults.incomplete)
          ? h('div', { className: 'dsh-ssh-workbench-files-search-note' }, searchResults.truncated ? t('files.searchTruncated') : t('files.searchIncomplete'))
          : null,
      )
    : null
  const appList = localChrome && Array.isArray(hostApps) ? hostApps : []
  const defaultApp = appList.find((app) => app.default === true) || appList[0] || null
  // Without a real handler the primary action reveals the directory, the
  // same fallback the native split control uses.
  const openInDefault = () => {
    const target = defaultApp && typeof defaultApp.id === 'string' ? defaultApp.id : null
    if (!target) { void revealHostPath(dir); return }
    void launchHostApplication(target, dir)
  }
  const appsAnchor = h('div', { style: { display: 'inline-flex' } },
    h('div', { className: 'dsh-ssh-workbench-files-split', 'data-sdh-open-in-app': '' },
      h('button', {
        type: 'button',
        className: 'main',
        title: defaultApp ? t('files.openInAppWith', { app: defaultApp.name }) : t('files.openInApp'),
        'aria-label': defaultApp ? t('files.openInAppWith', { app: defaultApp.name }) : t('files.openInApp'),
        disabled: !server,
        onClick: openInDefault,
      },
        defaultApp && defaultApp.icon
          ? h('img', { src: defaultApp.icon, alt: '', width: 14, height: 14, style: { display: 'block', flexShrink: 0 } })
          : iconRightUp(),
        h('span', { style: { maxWidth: 92, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } },
          defaultApp ? defaultApp.name : t('files.openInApp')),
      ),
      h('button', {
        type: 'button',
        className: 'chevron',
        title: t('files.openInAppMore'),
        'aria-label': t('files.openInAppMore'),
        'aria-haspopup': 'menu',
        'aria-expanded': appsOpen,
        disabled: !server,
        onClick: () => setAppsOpen((value) => !value),
      }, ChevronIcon ? h(ChevronIcon, { size: 12 }) : icon(12, [h('polyline', { points: '6 9 12 15 18 9' })])),
    ),
  )
  const appsMenu = Menu != null && appsAnchor && appList.length > 0
    ? h(Menu, {
        open: appsOpen,
        autoFocus: true,
        portal: true,
        dense: true,
        align: 'end',
        onClose: () => setAppsOpen(false),
        items: appList.map((app) => ({
          id: app.id,
          icon: app.icon ? h('img', { src: app.icon, alt: '', width: 16, height: 16, style: { display: 'block' } }) : undefined,
          label: app.default === true ? t('files.openInAppDefault', { app: app.name }) : app.name,
        })),
        onSelect: (id) => {
          setAppsOpen(false)
          void launchHostApplication(id, dir)
        },
        anchor: appsAnchor,
      })
    : null
  // `primitives.Menu` renders its own anchor, so hand it the split button
  // rather than rendering the anchor a second time next to the menu. With
  // no app list there is nothing to choose from, so fall back to a plain
  // "open in app" button that uses the system default.
  const appsControl = !localChrome
    ? null
    : appsMenu
      ? appsMenu
      : h('div', { style: { display: 'inline-flex', alignItems: 'center', gap: 2 } },
          tool(t('files.openInApp'), iconRightUp(), () => { void openHostEntryInApp({ path: dir }) }, !server),
          tool(t('files.revealInApp'), iconFolderOpen(), () => { void revealHostPath(dir) }, !server),
        )

  const transferBar = transfer
    ? h('div', {
        'data-sdh-transfer': transfer.kind,
        style: {
          display: 'flex', alignItems: 'center', gap: 8, margin: '6px 10px 0', padding: '6px 8px',
          borderRadius: 'var(--dsw-radius-sm)', background: 'var(--dsw-alias-bg-layer-2, rgba(128,128,128,.06))',
          border: '0.5px solid var(--dsw-alias-border-l3, #e8e8e8)', fontSize: 12, lineHeight: '18px',
        },
      },
        h('span', { title: transfer.destination, style: { flexShrink: 0, maxWidth: 170, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, transfer.destination + ' · ' + transfer.label),
        h('div', { style: { flex: 1, minWidth: 40, height: 4, borderRadius: 2, background: 'var(--dsw-alias-border-l2, rgba(128,128,128,.2))', overflow: 'hidden' } },
          h('div', {
            className: 'dsh-ssh-workbench-progress-fill',
            style: { transform: `scaleX(${Math.max(0, Math.min(100, transfer.percent || 0)) / 100})` },
          }),
        ),
        h('span', { style: { flexShrink: 0, color: 'var(--dsw-alias-label-secondary, inherit)' } }, `${transfer.percent || 0}% · ${filesSpeed(transfer.speed || 0)}`),
        h('button', { className: 'dsh-ssh-workbench-button dsh-ssh-workbench-button-ghost', style: { ...panelUi.ghostButton, padding: '2px 8px', flexShrink: 0 }, onClick: cancelTransfer }, t('files.transferCancel')),
      )
    : null

  const submitConflictRename = () => {
    if (!conflict) return
    const value = String(conflict.renameValue || '').trim()
    if (!value) { setError(t('files.conflictNameRequired')); return }
    if (value.includes('/') || value.includes('\\') || value === '.' || value === '..') { setError(t('files.conflictNameInvalid')); return }
    setError('')
    resolveConflict({ action: 'rename', name: value, applyAll: conflict.applyAll })
  }
  const changeDetails = (existing, size, resource = server) => {
    const mtime = existing?.mtime
    const resourceLabel = servers.find((item) => item.id === resource || item.name === resource)?.name ?? resource
    return h('p', { style: { ...panelUi.fieldLabel, margin: 0, wordBreak: 'break-all' } }, t('files.stageDetails', {
      server: resourceLabel, oldSize: filesFormatBytes(existing?.size), size: filesFormatBytes(size),
      time: filesFormatTime(mtime > 1e12 ? mtime / 1000 : mtime),
    }))
  }
  const conflictCard = conflict
    ? h(Modal, {
        open: true,
        name: 'files-conflict',
        title: conflict.review ? t('files.overwriteTitle') : t('files.conflictTitle', { kind: conflict.targetIsDirectory ? t('files.conflictKindDir') : t('files.conflictKindFile') }),
        closeLabel: t('common.close'),
        width: 440,
        onClose: () => resolveConflict({ action: 'cancel' }),
        footer: h(React.Fragment, null,
          h(UiButton, { variant: 'outline', onClick: () => resolveConflict({ action: 'cancel' }) }, t('files.cancel')),
          conflict.review ? null : h(UiButton, { variant: 'outline', onClick: () => resolveConflict({ action: 'skip', applyAll: conflict.applyAll }) }, t('files.skip')),
          !conflict.targetIsDirectory
            ? h(UiButton, { variant: 'outline', style: { color: 'var(--dsw-alias-state-error-primary)' }, onClick: () => resolveConflict({ action: 'overwrite', applyAll: conflict.applyAll }) }, t(conflict.review && !conflict.existing ? 'files.stageContinue' : 'files.conflictOverwrite'))
            : null,
          conflict.review ? null : conflict.renameMode
            ? h(UiButton, { variant: 'primary', onClick: submitConflictRename }, t('files.confirm'))
            : h(UiButton, { variant: 'outline', onClick: () => setConflict({ ...conflict, renameMode: true, renameValue: conflict.suggestedName || conflict.name }) }, t('files.renameAction')),
        ),
      },
        h('div', { 'data-sdh-conflict': '', style: { display: 'flex', flexDirection: 'column', gap: 12 } },
          conflict.review ? h('p', { role: 'alert', style: { margin: 0 } }, t('files.stageChanged')) : null,
          h('p', { style: { margin: 0, wordBreak: 'break-all' } }, conflict.review ? conflict.path : t('files.conflictUploadPath', { path: conflict.path })),
          changeDetails(conflict.existing, conflict.size, conflict.server),
          error ? h('div', { className: 'dsh-ssh-workbench-error', role: 'alert' }, error) : null,
          conflict.renameMode
            ? h('input', {
                autoFocus: true,
                className: 'dsh-ssh-workbench-input dsh-ssh-workbench-input-compact',
                style: { height: 28 },
                value: conflict.renameValue,
                onChange: (event) => setConflict({ ...conflict, renameValue: event.target.value }),
                onKeyDown: (event) => {
                  if (event.key !== 'Enter') return
                  submitConflictRename()
                },
              })
            : null,
          conflict.review ? null : h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' } },
            h('button', {
              type: 'button',
              role: 'switch',
              'aria-checked': conflict.applyAll ? 'true' : 'false',
              'aria-label': t('files.applyAll'),
              className: 'dsh-ssh-workbench-switch',
              onClick: () => setConflict({ ...conflict, applyAll: !conflict.applyAll }),
            }, h('span', { className: 'dsh-ssh-workbench-switch-thumb' })),
            h('span', { style: panelUi.fieldLabel }, t('files.applyAll')),
          ),
        ),
      )
    : null

  const { renameCard, renameOverwriteCard, deleteCard, newFolderModal } = renderFileDialogs({ renameTarget, t, busy, setRenameTarget, submitRename, error, renameValue, setRenameValue, renameOverwrite, setRenameOverwrite, submitRenameOverwrite, changeDetails, entries, deleteTarget, setDeleteTarget, confirmDelete, dialog, setDialog, submitDialog })
  const { historyPanel } = renderTransferHistory({ historyOpen, jobs, t, records, clearRecords, setHistoryOpen, volatileHistory, server, servers, setNotice, triggerUploadInput, busy, transfer, setDiscardTarget, removeRecord })
  // Portal the row confirmation out of the column so the list never
  // reflows while it is visible.
  const filesToastNode = toast && Toast
    ? h(Toast, {
        key: toast.seq,
        text: toast.text,
        onDone: () => setToast((current) => (current && current.seq === toast.seq ? null : current)),
      })
    : null

  return h('div', {
    'data-sdh-files-root': '',
    style: {
      display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0, boxSizing: 'border-box',
      fontSize: 'var(--dsh-content-font-size-secondary, 13px)', lineHeight: 1.5,
      color: 'var(--dsw-alias-label-primary, inherit)', background: 'transparent',
    },
  },
    props.resourceHeader?.(!!busy || !!transfer),
    h('div', {
      'data-sdh-files-header': '',
      className: 'dsh-ssh-workbench-files-header',
      style: {
        boxSizing: 'border-box', height: 38, flex: 'none', display: 'flex', alignItems: 'center', gap: 4,
        padding: '0 6px 0 16px', borderBottom: '0.5px solid var(--dsw-alias-border-l3, #e8e8e8)',
        overflowX: 'auto', overflowY: 'hidden',
      },
    },
      tool(t('files.back'), iconArrowLeft(), goBack, !server || backStack.length === 0),
      tool(t('files.home'), iconHome(), goHome, !server || dir === navRoot),
      editingPath
        ? h('input', {
            autoFocus: true,
            className: 'dsh-ssh-workbench-input dsh-ssh-workbench-input-compact',
            style: { flex: 1, minWidth: 40, height: 28, fontFamily: 'var(--ds-font-family-code)' },
            value: pathDraft,
            placeholder: t('files.enterPath'),
            onChange: (event) => setPathDraft(event.target.value),
            onFocus: (event) => { try { event.target.select() } catch { /* best effort */ } },
            onBlur: () => setEditingPath(false),
            onKeyDown: (event) => {
              if (event.key === 'Enter') submitPath()
              else if (event.key === 'Escape') setEditingPath(false)
            },
          })
        : h('div', {
            role: 'button', tabIndex: 0, title: dir,
            onClick: beginPathEdit,
            onKeyDown: (event) => {
              if (event.key !== 'Enter' && event.key !== ' ') return
              event.preventDefault()
              beginPathEdit()
            },
            style: { display: 'flex', alignItems: 'center', gap: 1, flex: 1, minWidth: 0, overflowX: 'auto', overflowY: 'hidden', cursor: 'text', paddingLeft: 2 },
          },
            server
              ? crumbs.map((crumb, index) => {
                  const isLast = index === crumbs.length - 1
                  return h('span', { key: crumb.path, style: { display: 'inline-flex', alignItems: 'center', flexShrink: 0 } },
                    index > 1 ? h('span', { style: { color: 'var(--dsw-alias-label-tertiary, inherit)', padding: '0 1px' } }, pathSeparatorFor(navRoot)) : null,
                    h('button', {
                      type: 'button',
                      className: 'dsh-ssh-workbench-files-crumb',
                      title: crumb.path,
                      style: {
                        border: 0, background: '0 0', cursor: isLast ? 'text' : 'pointer', padding: '1px 3px', borderRadius: 'var(--dsw-radius-xs)',
                        fontSize: 13, fontFamily: 'inherit',
                        color: isLast ? 'var(--dsw-alias-label-primary, inherit)' : 'var(--dsw-alias-label-secondary, inherit)',
                      },
                      onClick: (event) => {
                        event.stopPropagation()
                        if (isLast) beginPathEdit()
                        else navigate(crumb.path)
                      },
                    }, crumb.label),
                  )
                })
              : null,
          ),
      localChrome || selection.picked
        ? null
        : h('input', {
            ref: uploadInputRef,
            type: 'file',
            multiple: true,
            style: { display: 'none' },
            onChange: onPickedFiles,
          }),
      localChrome || selection.picked || historyOpen ? null : h('input', { type: 'file', hidden: true, webkitdirectory: '', multiple: true, ref: folderInput, onChange: onFolder }),
      localChrome || selection.picked || historyOpen ? null
        : tool(t('files.uploadMenu'), iconUpload(), () => setUploadOpen(open => !open), !server || !!busy || loading || listingFailed, { 'aria-expanded': uploadOpen }),
      localChrome || selection.picked || historyOpen
        ? null
        : tool(t('files.newFolder'), iconFolderPlus(), () => setDialog({ value: '' }), !server || transfer != null),
      !localChrome ? tool(t('files.batch'), batchIcon(), () => {
        setHistoryOpen(false); setSearchOpen(false); setQuery(''); setUploadOpen(false)
        selection.setPicked(selection.picked ? null : new Set())
      }, !server || !!busy || loading || listingFailed, { 'aria-pressed': !!selection.picked }) : null,
      places.button(t),
      props.onTerminalCd ? tool(t('workbench.terminalCd'), icon(15, [h('path', { d: 'M4 5l7 7-7 7M13 19h7' })]), () => props.onTerminalCd(dir, server), !server || loading || listingFailed) : null,
      tool(showHidden ? t('files.hideHidden') : t('files.showHidden'), iconEye(showHidden), toggleHidden, !server, { 'aria-pressed': showHidden }),
      tool(t('files.refresh'), RefreshIcon ? h(RefreshIcon, { size: 15 }) : refreshingIcon(), () => loadDir(server, dir, true), !server),
      searchToggle,
      localChrome
        ? null
        : tool(t('files.history'), iconHistory(), () => setHistoryOpen((value) => !value), false),
      viewSwitch,
      hideServerPicker ? null : picker,
      appsControl,
    ),
    searchBar,
    uploadOpen && !selection.picked && !historyOpen ? h('div', { role: 'group', 'aria-label': t('files.uploadMenu'), 'data-sdh-upload-options': '',
      style: { display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 6, padding: '6px 10px' },
      onKeyDown: e => { if (e.key === 'Escape') setUploadOpen(false) },
    },
      h(UiButton, { size: 'sm', variant: 'outline', onClick: () => { setUploadOpen(false); triggerUploadInput() } }, t('files.upload')),
      h(UiButton, { size: 'sm', variant: 'outline', onClick: () => { setUploadOpen(false); folderIntent.current = { ...target }; folderInput.current.click() } }, t('files.folderUpload')),
      tool(t('common.close'), iconClose(), () => setUploadOpen(false), false, { style: { marginLeft: 'auto' } }),
    ) : null,
    (selection.picked || folderFiles) && !historyOpen && !searchOpen && !loading ? h(BatchControls, {
      key: selection.scope, selection, visibleEntries, folderFiles, target, currentTarget, busy: !!busy || !!transfer, t, ...transferUI,
      beginTransfer, patchTransfer, endTransfer, pushRecord, onClose: () => { selection.setPicked(null); setFolderSelection(null) },
    }) : null,
    error ? h('div', { role: 'alert', style: { padding: '6px 10px 0', color: 'var(--dsw-alias-state-error-primary)', fontSize: 12, lineHeight: '18px', wordBreak: 'break-all' } }, error) : null,
    error && listingFailed && props.resourceHeader && !busy && !transfer
      ? h(UiButton, { size: 'sm', variant: 'outline', style: { alignSelf: 'flex-start', margin: '4px 10px' }, disabled: loading, onClick: () => loadDir(server, dir, true) }, t('panel.retry'))
      : null,
    notice && Toast == null ? h('div', { role: 'status', style: { padding: '6px 10px 0', color: 'var(--dsw-alias-label-secondary, inherit)', fontSize: 12, lineHeight: '18px' } }, notice) : null,
    filesToastNode,
    transferBar,
    conflictCard,
    places.dialog(t, path => { setHistoryOpen(false); setSearchOpen(false); setQuery(''); navigate(path) }, loading || !!busy, listingFailed),
    discardTarget ? h(Modal, { name: 'discard-part', open: true, width: 420, title: t('files.discardPart'), closeLabel: t('common.close'),
      onClose: () => setDiscardTarget(null), footer: h(React.Fragment, null,
        h(UiButton, { variant: 'outline', onClick: () => setDiscardTarget(null) }, t('files.cancel')),
        h(UiButton, { disabled: !!busy || !!transfer || discardTarget.targetServer !== server, onClick: () => discardPartial(discardTarget) }, t('files.discardPart'))),
    }, t('files.discardConfirm'), h('p', { style: { overflowWrap: 'anywhere' } }, discardTarget.targetServer + ' · ' + discardTarget.stage.partPath)) : null,
    renameCard,
    renameOverwriteCard,
    deleteCard,
    newFolderModal,
    historyOpen
      ? historyPanel
      : !server
        ? h('div', { className: 'dsh-ssh-workbench-files-status' },
            h('p', null, servers.length === 0 ? t('files.noServers') : t('files.pickServerHint')),
          )
        : searchView
          ? h('div', { style: { flex: 1, minHeight: 0, overflowY: 'auto', padding: '4px 0 8px', scrollbarGutter: 'stable' } }, searchView)
          : h(FileViewport, { key: JSON.stringify([server, dir, viewMode]), viewMode, visibleEntries, renderListRow, renderGridTile, upRow, upTile, thumbGridRef, loading, t }),
  )
}

export { RemoteFilesPanel }
