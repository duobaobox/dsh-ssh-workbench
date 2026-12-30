/**
 * JSON data plane for the settings page and the right-sidebar panel.
 *
 * One handler serves both carriers:
 *  - Web: `ctx.webServer.register({kind:'prefix', path:'/dsh-ssh-workbench'})`.
 *  - Desktop: the Electron shell has no webServer, so the same operations are
 *    registered as exact Connection Fetch routes under `/api/dsh-ssh-workbench/*`
 *    (GET/POST only, matching the host's route registry).
 *
 * Every browser-facing request is fenced: the WebServer carrier registers with
 * `auth: 'required'` (DSH 0.3 runs its `webserver/authorize` waterfall there)
 * and, on hosts that still expose it, `ctx.connection.requestRejection` is
 * consulted directly.
 */
import path from 'node:path'
import { Readable } from 'node:stream'

import { createLocalFileApi, LOCAL_FILE_REF } from './core/local-file-api.js'
import { stageTransfer } from './core/transfer-stage.js'
import { createLocalFs } from './core/localfs.js'
import { effectiveDialect } from './core/dialect.js'
import { SshError } from './core/errors.js'
import { summarizeExecution } from './core/execution-stats.js'
import { categoryTab, defaultTabOrder, mergeCategoriesWithServers, normalizeCategoryName, normalizeTabOrder } from './core/categories.js'

const PREFIX = '/dsh-ssh-workbench'
const MAX_BODY = 8 * 1024 * 1024

/** Marker error for request-level failures that carry their own HTTP status. */
class HttpStatusError extends Error {
  constructor(status, message) {
    super(message)
    this.name = 'HttpStatusError'
    this.status = status
  }
}

/**
 * Add user-facing operation/path context to a filesystem failure while keeping
 * the original error type (`SshError` code, Node `code`). B6/B12: a bare
 * `Failure` or `No such file` from SFTP tells the user nothing.
 */
function contextualFileError(operation, remotePath, error) {
  const detail = error instanceof Error ? error.message : String(error)
  const label = typeof remotePath === 'string' && remotePath ? ` "${remotePath}"` : ''
  const message = `${operation}${label} failed: ${detail}`
  if (error instanceof SshError) {
    const wrapped = new SshError(error.code, message)
    if (error.fingerprint !== undefined) wrapped.fingerprint = error.fingerprint
    return wrapped
  }
  if (error instanceof HttpStatusError) return error
  const wrapped = new Error(message)
  wrapped.cause = error
  if (error && typeof error === 'object' && typeof error.code === 'string') wrapped.code = error.code
  return wrapped
}

/** Exact routes exposed to the Desktop Connection Fetch carrier. */
export const FETCH_ROUTES = [
  { path: `${PREFIX}/servers`, methods: ['GET'] },
  { path: `${PREFIX}/state`, methods: ['GET'] },
  { path: `${PREFIX}/categories`, methods: ['GET'] },
  { path: `${PREFIX}/categories/create`, methods: ['POST'] },
  { path: `${PREFIX}/categories/rename`, methods: ['POST'] },
  { path: `${PREFIX}/categories/remove`, methods: ['POST'] },
  { path: `${PREFIX}/categories/reorder`, methods: ['POST'] },
  { path: `${PREFIX}/known-hosts`, methods: ['GET'] },
  { path: `${PREFIX}/target`, methods: ['GET'] },
  { path: `${PREFIX}/tasks`, methods: ['GET'] },
  { path: `${PREFIX}/tasks/check`, methods: ['POST'] },
  { path: `${PREFIX}/activity`, methods: ['GET'] },
  { path: `${PREFIX}/activity/clear`, methods: ['POST'] },
  { path: `${PREFIX}/prefs`, methods: ['GET', 'POST'] },
  { path: `${PREFIX}/terminal/open`, methods: ['POST'] },
  { path: `${PREFIX}/terminal/input`, methods: ['POST'] },
  { path: `${PREFIX}/terminal/resize`, methods: ['POST'] },
  { path: `${PREFIX}/terminal/close`, methods: ['POST'] },
  { path: `${PREFIX}/terminal/read`, methods: ['GET'] },
  { path: `${PREFIX}/localfs/root`, methods: ['GET'] },
  { path: `${PREFIX}/sftp/home`, methods: ['GET', 'POST'] },
  { path: `${PREFIX}/server/create`, methods: ['POST'] },
  { path: `${PREFIX}/server/update`, methods: ['POST'] },
  { path: `${PREFIX}/server/remove`, methods: ['POST'] },
  { path: `${PREFIX}/server/test`, methods: ['POST'] },
  { path: `${PREFIX}/server/warm`, methods: ['POST'] },
  { path: `${PREFIX}/server/trust`, methods: ['POST'] },
  { path: `${PREFIX}/server/credential`, methods: ['POST'] },
  { path: `${PREFIX}/server/credential/reveal`, methods: ['POST'] },
  { path: `${PREFIX}/server/reorder`, methods: ['POST'] },
  { path: `${PREFIX}/sftp/list`, methods: ['POST'] },
  { path: `${PREFIX}/sftp/read`, methods: ['POST'] },
  { path: `${PREFIX}/sftp/open-write`, methods: ['POST'] },
  { path: `${PREFIX}/sftp/stage`, methods: ['POST'] },
  { path: `${PREFIX}/sftp/write-chunk`, methods: ['POST'] },
  { path: `${PREFIX}/sftp/close-write`, methods: ['POST'] },
  { path: `${PREFIX}/sftp/open-read`, methods: ['POST'] },
  { path: `${PREFIX}/sftp/read-chunk`, methods: ['POST'] },
  { path: `${PREFIX}/sftp/close-read`, methods: ['POST'] },
  { path: `${PREFIX}/sftp/mkdir`, methods: ['POST'] },
  { path: `${PREFIX}/sftp/remove`, methods: ['POST'] },
  { path: `${PREFIX}/sftp/rename`, methods: ['POST'] },
]

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    let tooLarge = false
    req.on('data', (chunk) => {
      if (tooLarge) return
      size += chunk.length
      if (size > MAX_BODY) {
        // 413, matching the Desktop Connection Fetch carrier below. Keep
        // draining the request instead of destroying the socket: the client
        // then reads this JSON response instead of a bare ECONNRESET.
        tooLarge = true
        chunks.length = 0
        reject(new HttpStatusError(413, 'request body too large'))
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      if (tooLarge) return
      const text = Buffer.concat(chunks).toString('utf8')
      if (!text.trim()) return resolve({})
      try {
        resolve(JSON.parse(text))
      } catch (error) {
        reject(new Error(`invalid JSON body: ${error instanceof Error ? error.message : String(error)}`))
      }
    })
    req.on('error', (error) => {
      if (!tooLarge) reject(error)
    })
  })
}

function send(res, status, body, headers = {}) {
  const text = JSON.stringify(body)
  res.statusCode = status
  res.setHeader?.('content-type', 'application/json; charset=utf-8')
  res.setHeader?.('cache-control', 'no-store')
  for (const [key, value] of Object.entries(headers)) res.setHeader?.(key, value)
  res.end(text)
}

function errorBody(error) {
  const body = { ok: false, error: error instanceof Error ? error.message : String(error) }
  // Additive structured fields: the client distinguishes host-key refusals
  // and future error classes without parsing localized message text.
  if (error instanceof SshError) {
    if (error.code) body.code = error.code
    if (error.fingerprint) body.fingerprint = error.fingerprint
  }
  return body
}

function parsePath(url) {
  const parsed = new URL(url, 'http://localhost')
  return { pathname: parsed.pathname, searchParams: parsed.searchParams }
}

function resolveRef(value) {
  return typeof value === 'string' && value ? value : undefined
}

/**
 * @param {object} deps
 * @param {() => object[]} deps.loadServers
 * @param {(servers: object[]) => object[]} deps.saveServers
 * @param {object} deps.runtime
 * @param {object} deps.secrets
 * @param {object} deps.knownHosts
 * @param {{ load: () => object, save: (patch: object) => object }} [deps.prefs]
 * @param {object} [deps.terminals] interactive terminal hub
 * @param {object} [deps.localfs] local filesystem browser
 * @param {() => object} deps.publicConfig
 * @param {{ append: Function, list: Function }} [deps.activity] bounded local activity store
 */
/** Read the bounded activity log without letting a store failure break /target. */
function targetActivityEntries(activity, limit = 200) {
  try {
    return typeof activity?.list === 'function' ? activity.list(limit) : []
  } catch {
    return []
  }
}

/** Latest remote execution for one Session, derived from the activity ledger. */
function lastExecutedServer(entries, session) {
  const entry = (Array.isArray(entries) ? entries : []).find(
    (item) => item?.kind === 'exec' && item.sessionId === session && typeof item.server === 'string',
  )
  return entry?.server ?? null
}

export function createRoutes({ loadServers, saveServers, runtime, secrets, knownHosts, targets, liveExecutions, taskHistory, refreshFacts, prefs, categories, terminals, localfs, getSessionCwd, publicConfig, activity }) {
  const prefsApi = prefs ?? {
    load: () => ({ sidebar: true }),
    save: () => ({ sidebar: true }),
  }
  const categoriesApi = categories ?? {
    load: () => ({ categories: [], tabs: defaultTabOrder([]) }),
    save: (layout) => layout,
  }
  /** Current category names plus the complete tab order (including all/none). */
  const categoryStateFor = (servers) => {
    const loaded = categoriesApi.load() ?? {}
    const stored = Array.isArray(loaded) ? loaded : loaded.categories
    const storedTabs = Array.isArray(loaded) ? defaultTabOrder(stored) : loaded.tabs
    const categories = mergeCategoriesWithServers(stored, servers)
    return { categories, tabs: normalizeTabOrder(storedTabs, categories) }
  }
  // Reuse the files panel for the local workspace by giving it the same
  // method surface as the SSH runtime under the synthetic `__local__` ref.
  const localFiles = localfs ? createLocalFileApi(localfs) : null
  /**
   * Session-scoped local file APIs. The hierarchy page browses a session's
   * cwd, which may sit outside the local-pane root (e.g. `C:\A\B\lumina` on
   * Windows). The scoped API keeps the same boundary checks, just rooted at the
   * live session workspace instead of `localRoot`.
   */
  const SCOPED_LOCAL_LIMIT = 8
  const scopedLocalFiles = new Map()
  /** Local transfer session id → the API instance that opened it. */
  const localTransferOwners = new Map()

  /**
   * Drop one cached scope. A scope with open transfers keeps its adapter: the
   * running upload holds a file handle, so closing it here would corrupt the
   * transfer. The cache entry goes away either way; the next access reopens it.
   */
  function releaseScopedLocal(api) {
    let busy = false
    for (const openApi of localTransferOwners.values()) {
      if (openApi === api) { busy = true; break }
    }
    if (!busy) Promise.resolve().then(() => api.dispose?.()).catch(() => undefined)
  }

  function rememberScopedLocal(cwd, api) {
    scopedLocalFiles.delete(cwd)
    scopedLocalFiles.set(cwd, api)
    while (scopedLocalFiles.size > SCOPED_LOCAL_LIMIT) {
      const oldest = scopedLocalFiles.entries().next()
      if (oldest.done) break
      const [oldCwd, oldApi] = oldest.value
      scopedLocalFiles.delete(oldCwd)
      releaseScopedLocal(oldApi)
    }
  }

  function localApiForSession(sessionId) {
    if (!localfs || !getSessionCwd || typeof sessionId !== 'string' || !sessionId) return localFiles
    let cwd
    try {
      cwd = getSessionCwd(sessionId)
    } catch {
      return localFiles
    }
    if (typeof cwd !== 'string' || !cwd || !path.isAbsolute(cwd)) return localFiles
    let api = scopedLocalFiles.get(cwd)
    if (!api) api = createLocalFileApi(createLocalFs({ getRoot: () => cwd }))
    rememberScopedLocal(cwd, api)
    return api
  }

  /**
   * Chunked transfers carry only a session id, so the adapter that opened it is
   * the only source of truth. The old "loc" prefix guess could route an unknown
   * session into the local adapter and silently mis-handle it.
   */
  function localTransferApi(sessionId) {
    return localTransferOwners.get(sessionId) ?? null
  }

  /** Release every cached scope; called from the composition's disposer. */
  function disposeScopedLocalFiles() {
    const apis = new Set(scopedLocalFiles.values())
    for (const api of localTransferOwners.values()) apis.add(api)
    scopedLocalFiles.clear()
    localTransferOwners.clear()
    for (const api of apis) Promise.resolve().then(() => api.dispose?.()).catch(() => undefined)
  }
  // Small UI-facing caches: a repeated directory view or connection test should
  // not pay another round trip. Write operations invalidate the affected server.
  const TEST_TTL_MS = 30000
  const DIR_TTL_MS = 5000
  const testCache = new Map()
  const dirCache = new Map()
  /**
   * Directory cache scope. Remote entries key by server id. Local entries key
   * by the *adapter instance*: every session-scoped local adapter shares the
   * synthetic `__local__` id, so keying by id would let one session's listing
   * of `/x` be served to another session whose `/x` is a different directory.
   */
  const dirScopes = new WeakMap()
  let localScopeSeq = 0
  const dirScopeOf = (fileApi, server) => {
    if (server && typeof server.id === 'string' && server.id !== LOCAL_FILE_REF) return `srv:${server.id}`
    let scope = fileApi ? dirScopes.get(fileApi) : undefined
    if (!scope) {
      localScopeSeq += 1
      scope = `loc-${localScopeSeq}`
      if (fileApi) dirScopes.set(fileApi, scope)
    }
    return scope
  }
  const dirKey = (fileApi, server, remotePath) => `${dirScopeOf(fileApi, server)}:${remotePath}`
  const clearDirCache = (scope) => {
    for (const key of [...dirCache.keys()]) if (key.startsWith(`${scope}:`)) dirCache.delete(key)
  }
  const invalidateServer = (serverId) => {
    testCache.delete(serverId)
    clearDirCache(`srv:${serverId}`)
    try {
      runtime.invalidate?.(serverId)
    } catch {
      // pool invalidation is best effort
    }
    // A server edit/removal must not leave uploads/downloads writing through a
    // connection to the old host/credentials.
    try {
      void Promise.resolve(runtime.closeTransferSessionsForServer?.(serverId)).catch(() => {})
    } catch {
      // session cleanup is best effort
    }
  }

  function stateRows(servers) {
    return servers.map((server) => {
      const hasSecret =
        server.authRef.type === 'password' ? secrets.has(`server:${server.id}:password`) : true
      return {
        id: server.id,
        name: server.name,
        host: server.host,
        port: server.port,
        username: server.username,
        platform: server.platform,
        dialect: effectiveDialect(server),
        tags: server.tags,
        group: server.group,
        description: server.description,
        defaultShell: server.defaultShell,
        enabled: server.enabled,
        keyPath: server.authRef.type === 'sshKey' ? server.authRef.path : undefined,
        authType: server.authRef.type,
        credentialConfigured: hasSecret,
        hostKeyKnown: knownHosts.has(server),
        hostname: server.facts?.hostname,
        facts: server.facts
          ? {
              hostname: server.facts.hostname,
              kernel: server.facts.kernel,
              uptime: server.facts.uptime,
              rootDisk: server.facts.rootDisk,
              collectedAt: server.facts.collectedAt,
            }
          : undefined,
      }
    })
  }

  function findTarget(servers, ref) {
    return servers.find((server) => server.id === ref || server.name === ref)
  }

  function logActivity(entry) {
    try {
      activity?.append(entry)
    } catch {
      // activity recording is best effort
    }
  }

  /** Wrap one filesystem operation so failures name the operation and path. */
  async function fileOp(operation, remotePath, action) {
    try {
      return await action()
    } catch (error) {
      throw contextualFileError(operation, remotePath, error)
    }
  }

  /**
   * Local "home" for the files panel: the canonical workspace root.
   *
   * `localFileApi.sftpHome()` is the intended interface (added by the localfs
   * workstream); fall back to `localfs.rootReal()` and finally the lexical
   * `localfs.root()` so this route keeps working while the two land.
   */
  async function localHomeDirectory(sessionId) {
    const sources = []
    const api = localApiForSession(sessionId)
    if (typeof api?.sftpHome === 'function') sources.push(() => api.sftpHome())
    if (typeof localfs?.rootReal === 'function') sources.push(() => localfs.rootReal())
    if (typeof localfs?.root === 'function') sources.push(() => localfs.root())
    if (sources.length === 0) throw new Error('local files are unavailable on this host')
    let lastMessage
    for (const source of sources) {
      try {
        const value = await source()
        if (typeof value === 'string' && value.trim()) return value
        lastMessage = 'the local workspace root is empty'
      } catch (error) {
        lastMessage = error instanceof Error ? error.message : String(error)
      }
    }
    throw new Error(`the local workspace root is unavailable${lastMessage ? `: ${lastMessage}` : ''}`)
  }

  async function remoteHomeDirectory(server) {
    if (typeof runtime.sftpHome !== 'function') {
      throw new Error('home directory lookup is unavailable on this host')
    }
    const home = await runtime.sftpHome(server)
    if (typeof home !== 'string' || !home.trim()) throw new Error('the server returned an empty home directory')
    return home
  }

  /** GET/POST /sftp/home → `{ ok:true, result:{ home } }` (U5). */
  async function serveSftpHome(res, ref, sessionId) {
    if (!ref) return send(res, 400, { ok: false, error: 'ref is required' })
    try {
      if (ref === LOCAL_FILE_REF) {
        const home = await localHomeDirectory(sessionId)
        return send(res, 200, { ok: true, result: { home } })
      }
      const server = findTarget(loadServers(), ref)
      if (!server) return send(res, 404, { ok: false, error: `unknown server "${ref}"` })
      const home = await remoteHomeDirectory(server)
      return send(res, 200, { ok: true, result: { home } })
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error)
      return send(res, 502, { ok: false, error: `could not resolve the home directory for "${ref}": ${detail}` })
    }
  }

  async function handle(req, res) {
    if (req.method === 'OPTIONS') return send(res, 204, {})
    const { pathname, searchParams } = parsePath(req.url)
    const rel = pathname.startsWith(PREFIX) ? pathname.slice(PREFIX.length) || '/' : pathname

    try {
      if (req.method === 'GET' && rel === '/servers') {
        return send(res, 200, { ok: true, servers: loadServers() })
      }
      if (req.method === 'GET' && rel === '/state') {
        const servers = loadServers()
        const categoryState = categoryStateFor(servers)
        return send(res, 200, {
          ok: true,
          servers: stateRows(servers),
          categories: categoryState.categories,
          tabs: categoryState.tabs,
          config: publicConfig(),
        })
      }
      if (req.method === 'GET' && rel === '/categories') {
        return send(res, 200, { ok: true, ...categoryStateFor(loadServers()) })
      }
      if (req.method === 'GET' && rel === '/known-hosts') {
        return send(res, 200, { ok: true, entries: knownHosts.list() })
      }
      if (req.method === 'GET' && rel === '/target') {
        const session = String(searchParams.get('session') ?? '')
        const state = session && typeof targets?.get === 'function' ? targets.get(session) : undefined
        const entries = targetActivityEntries(activity)
        return send(res, 200, {
          ok: true,
          candidates: state?.candidates ?? [],
          lastExecuted: lastExecutedServer(entries, session),
          running: typeof liveExecutions?.snapshot === 'function'
            ? liveExecutions.snapshot(session)
            : { count: 0, servers: [] },
          version: state?.version ?? 0,
          // The dock is a read-only projection of this Session's executions:
          // only servers that actually ran appear (zero-count candidates would
          // make the total disagree with the rows).
          stats: summarizeExecution(entries, { sessionId: session, candidates: [] }),
        })
      }
      if (req.method === 'GET' && rel === '/tasks') {
        return send(res, 200, { ok: true, entries: taskHistory?.snapshot(loadServers()) ?? [] })
      }
      if (req.method === 'POST' && rel === '/tasks/check') {
        const servers = loadServers()
        const pending = taskHistory?.verifiable?.(servers) ?? []
        for (const item of pending) {
          if (item.unavailable) continue
          let patch
          try {
            if (!item.statusPath || typeof runtime?.sftpRead !== 'function') throw new Error('status evidence unavailable')
            const data = await runtime.sftpRead(item.server, item.statusPath, { maxBytes: 512 })
            const match = /^exit (-?\d+)\s*$/m.exec(String(data?.content ?? ''))
            if (match) {
              const code = Number(match[1])
              patch = { status: code === 0 ? 'success' : 'failed', exitCode: code, outcome: code === 0 ? 'success' : `exit ${code}` }
            } else {
              patch = { status: 'unknown' }
            }
          } catch {
            patch = { status: 'unknown' }
          }
          taskHistory.updateStatus?.(item.taskId, { ...patch, verifiedAt: new Date().toISOString() })
        }
        return send(res, 200, { ok: true, checked: pending.filter(item => !item.unavailable).length, entries: taskHistory?.snapshot(servers) ?? [] })
      }
      if (req.method === 'GET' && rel === '/activity') {
        const entries = typeof activity?.list === 'function' ? activity.list(200) : []
        return send(res, 200, { ok: true, entries, total: entries.length })
      }
      if (req.method === 'POST' && rel === '/activity/clear') {
        const cleared = typeof activity?.clear === 'function' ? activity.clear() : false
        return send(res, 200, { ok: true, cleared })
      }

      if (req.method === 'GET' && rel === '/prefs') {
        return send(res, 200, { ok: true, prefs: prefsApi.load() })
      }

      if (req.method === 'GET' && rel === '/terminal/read') {
        const session = String(searchParams.get('session') ?? '')
        if (!session) return send(res, 400, { ok: false, error: 'session is required' })
        if (!terminals) return send(res, 503, { ok: false, error: 'terminals are unavailable on this host' })
        const cursor = Number.parseInt(searchParams.get('cursor') ?? '0', 10)
        const waitMs = Number.parseInt(searchParams.get('wait') ?? '0', 10)
        return send(res, 200, { ok: true, result: await terminals.read(session, { cursor, waitMs }) })
      }

      if (req.method === 'GET' && rel === '/localfs/root') {
        if (!localfs) return send(res, 503, { ok: false, error: 'local files are unavailable on this host' })
        // S3: list()/entry paths are canonicalized through realpath, so the
        // navigation root handed to the client must use the same form. A
        // `session` query scopes this to the session workspace (hierarchy page).
        const api = localApiForSession(searchParams.get('session'))
        const root = typeof api?.sftpHome === 'function'
          ? await api.sftpHome()
          : typeof localfs.rootReal === 'function'
            ? await localfs.rootReal()
            : await Promise.resolve(localfs.root())
        return send(res, 200, { ok: true, result: { root } })
      }
      if (req.method === 'GET' && rel === '/sftp/home') {
        const ref = resolveRef(searchParams.get('ref') ?? searchParams.get('server') ?? searchParams.get('name'))
        return await serveSftpHome(res, ref, searchParams.get('session'))
      }
      if (req.method !== 'POST') return send(res, 404, { ok: false, error: 'not found' })
      const body = await readBody(req)

      if (rel === '/sftp/home') {
        const ref = resolveRef(
          body.ref ?? body.server ?? body.name ?? searchParams.get('ref') ?? searchParams.get('server') ?? searchParams.get('name'),
        )
        return await serveSftpHome(res, ref, body.session)
      }

      if (rel === '/prefs') {
        const patch = {}
        if (typeof body.sidebar === 'boolean') patch.sidebar = body.sidebar
        if (typeof body.logMetadataOnly === 'boolean') patch.logMetadataOnly = body.logMetadataOnly
        // `null` clears the override and falls back to the plugin config.
        if (typeof body.remoteFileWrite === 'boolean' || body.remoteFileWrite === null) {
          patch.remoteFileWrite = body.remoteFileWrite
        }
        if (typeof body.systemFileHierarchy === 'boolean' || body.systemFileHierarchy === null) {
          patch.systemFileHierarchy = body.systemFileHierarchy
        }
        if (Object.keys(patch).length === 0) {
          return send(res, 400, { ok: false, error: 'prefs patch must contain sidebar, remoteFileWrite, logMetadataOnly or systemFileHierarchy' })
        }
        const saved = prefsApi.save(patch)
        return send(res, 200, {
          ok: true,
          prefs: saved,
          config: typeof publicConfig === 'function' ? publicConfig() : undefined,
        })
      }

      if (rel.startsWith('/categories/')) {
        const servers = loadServers()
        const { categories: current, tabs: currentTabs } = categoryStateFor(servers)
        if (rel === '/categories/create') {
          const name = normalizeCategoryName(body.name)
          if (!name) return send(res, 400, { ok: false, error: 'category name is required' })
          if (current.some((entry) => entry.toLowerCase() === name.toLowerCase())) {
            return send(res, 409, { ok: false, error: `category "${name}" already exists`, code: 'CATEGORY_EXISTS' })
          }
          const tabs = currentTabs.slice()
          // Keep user categories together: append after the last existing
          // category, not after whichever fixed tab currently happens to be last.
          let lastCategoryIndex = -1
          tabs.forEach((token, index) => { if (token.startsWith('cat:')) lastCategoryIndex = index })
          tabs.splice(lastCategoryIndex + 1, 0, categoryTab(name))
          const saved = categoriesApi.save({ categories: [...current, name], tabs })
          return send(res, 200, { ok: true, categories: saved.categories, tabs: saved.tabs })
        }
        if (rel === '/categories/rename') {
          const from = normalizeCategoryName(body.from)
          const to = normalizeCategoryName(body.to)
          if (!from || !to) return send(res, 400, { ok: false, error: 'from and to are required' })
          if (!current.includes(from)) return send(res, 404, { ok: false, error: `unknown category "${from}"` })
          if (current.some((entry) => entry !== from && entry.toLowerCase() === to.toLowerCase())) {
            return send(res, 409, { ok: false, error: `category "${to}" already exists`, code: 'CATEGORY_EXISTS' })
          }
          if (to === from) return send(res, 200, { ok: true, categories: current, tabs: currentTabs, updated: 0 })
          const saved = categoriesApi.save({
            categories: current.map((entry) => (entry === from ? to : entry)),
            tabs: currentTabs.map((token) => (token === categoryTab(from) ? categoryTab(to) : token)),
          })
          const updated = servers.filter((server) => String(server.group ?? '').trim() === from).length
          if (updated > 0) saveServers(servers.map((server) => (
            String(server.group ?? '').trim() === from ? { ...server, group: to } : server
          )))
          logActivity({ kind: 'server-update', summary: `category "${from}" -> "${to}" (${updated})`, outcome: 'saved' })
          return send(res, 200, { ok: true, categories: saved.categories, tabs: saved.tabs, updated })
        }
        if (rel === '/categories/remove') {
          const name = normalizeCategoryName(body.name)
          if (!name) return send(res, 400, { ok: false, error: 'name is required' })
          if (!current.includes(name)) return send(res, 404, { ok: false, error: `unknown category "${name}"` })
          const saved = categoriesApi.save({
            categories: current.filter((entry) => entry !== name),
            tabs: currentTabs.filter((token) => token !== categoryTab(name)),
          })
          const affected = servers.filter((server) => String(server.group ?? '').trim() === name)
          if (affected.length > 0) {
            saveServers(servers.map((server) => (String(server.group ?? '').trim() === name ? { ...server, group: '' } : server)))
          }
          logActivity({ kind: 'server-update', summary: `category "${name}" removed (${affected.length} unassigned)`, outcome: 'saved' })
          return send(res, 200, { ok: true, categories: saved.categories, tabs: saved.tabs, unassigned: affected.length })
        }
        if (rel === '/categories/reorder') {
          const requested = Array.isArray(body.tabs) ? body.tabs.filter((token) => typeof token === 'string') : []
          if (requested.length !== currentTabs.length
            || new Set(requested).size !== requested.length
            || requested.some((token) => !currentTabs.includes(token))) {
            return send(res, 400, { ok: false, error: 'tabs must list every current tab once' })
          }
          const orderedCategories = requested
            .filter((token) => token.startsWith('cat:'))
            .map((token) => token.slice(4))
          const saved = categoriesApi.save({ categories: orderedCategories, tabs: requested })
          return send(res, 200, { ok: true, categories: saved.categories, tabs: saved.tabs })
        }
        return send(res, 404, { ok: false, error: 'not found' })
      }

      if (rel === '/server/reorder') {
        const servers = loadServers()
        const order = Array.isArray(body.order) ? body.order : []
        const picked = []
        const seen = new Set()
        for (const key of order) {
          const server = servers.find((entry) => entry.id === key || entry.name === key)
          if (!server || seen.has(server.id)) {
            return send(res, 400, { ok: false, error: 'order must name every server exactly once' })
          }
          seen.add(server.id)
          picked.push(server)
        }
        if (picked.length !== servers.length) {
          return send(res, 400, { ok: false, error: 'order must name every server exactly once' })
        }
        const saved = saveServers(picked)
        return send(res, 200, { ok: true, servers: saved })
      }

      if (rel === '/terminal/open') {
        if (!terminals) return send(res, 503, { ok: false, error: 'terminals are unavailable on this host' })
        const kind = body.kind === 'remote' ? 'remote' : 'local'
        let server
        if (kind === 'remote') {
          server = findTarget(loadServers(), body.ref)
          if (!server) return send(res, 404, { ok: false, error: `unknown resource "${String(body.ref ?? '')}"` })
          if (server.enabled === false) return send(res, 400, { ok: false, error: `resource "${server.name}" is disabled` })
        }
        const opened = await terminals.open({
          kind,
          server,
          cols: body.cols,
          rows: body.rows,
          cwd: typeof body.cwd === 'string'
            ? body.cwd
            : (kind === 'local' && localfs ? await Promise.resolve(localfs.root()) : undefined),
        })
        return send(res, 200, { ok: true, result: opened })
      }
      if (rel === '/terminal/input') {
        if (!terminals) return send(res, 503, { ok: false, error: 'terminals are unavailable on this host' })
        const accepted = terminals.input(String(body.session ?? ''), String(body.data ?? ''))
        return send(res, accepted ? 200 : 404, { ok: accepted, accepted })
      }
      if (rel === '/terminal/resize') {
        if (!terminals) return send(res, 503, { ok: false, error: 'terminals are unavailable on this host' })
        const accepted = terminals.resize(String(body.session ?? ''), body.cols, body.rows)
        return send(res, accepted ? 200 : 404, { ok: accepted, accepted })
      }
      if (rel === '/terminal/close') {
        if (!terminals) return send(res, 200, { ok: true, closed: false })
        return send(res, 200, { ok: true, closed: terminals.close(String(body.session ?? '')) })
      }
      if (rel === '/server/create') {
        const record = body.record ?? body
        const name = String(record?.name ?? '').trim()
        // Names are the user-facing ref (@name) and the model-facing `server`
        // argument, so a duplicate would silently bind to the first match.
        if (name && loadServers().some((server) => server.name === name)) {
          return send(res, 409, { ok: false, error: `a resource named "${name}" already exists`, code: 'NAME_EXISTS' })
        }
        const saved = saveServers([...loadServers(), record])
        logActivity({ kind: 'server-create', server: String(record.name ?? ''), outcome: 'saved' })
        return send(res, 200, { ok: true, server: saved.find((server) => server.name === record.name) ?? saved.at(-1) })
      }

      // Chunked transfer sessions: the client holds a session id, so these
      // routes do not take a server ref. They must run before ref resolution.
      const sessionId = typeof body.session === 'string' ? body.session : ''
      const localTransfer = localTransferApi(sessionId)
      // A close for a session that never existed (or already reaped) is a 404,
      // not a silent success: the client must not mistake it for a finished
      // transfer.
      const closeTransfer = async (api, options) => {
        try {
          return await api.sftpCloseTransfer(sessionId, options)
        } catch (error) {
          if (/local transfer session not found|unknown transfer session/.test(String(error?.message ?? ''))) {
            localTransferOwners.delete(sessionId)
            throw new HttpStatusError(404, `unknown transfer session ${sessionId}`)
          }
          throw error
        }
      }
      if (rel === '/sftp/write-chunk') {
        if (!sessionId) return send(res, 400, { ok: false, error: 'session is required' })
        // B10: offset used to be silently coerced to 0 by the runtime, which
        // could corrupt a resumed upload; it must be an explicit non-negative
        // integer from the client.
        if (!Number.isInteger(body.offset) || body.offset < 0) {
          return send(res, 400, { ok: false, error: 'offset must be a non-negative integer' })
        }
        if (typeof body.contentBase64 !== 'string' || !body.contentBase64) {
          return send(res, 400, { ok: false, error: 'contentBase64 is required' })
        }
        const buffer = Buffer.from(body.contentBase64, 'base64')
        if (buffer.length > 4 * 1024 * 1024) return send(res, 413, { ok: false, error: 'chunk too large (4 MiB limit)' })
        const api = localTransfer ?? runtime
        const result = await fileOp('write chunk', undefined, () => api.sftpWriteChunk(sessionId, body.offset, buffer))
        return send(res, 200, { ok: true, result })
      }
      if (rel === '/sftp/close-write') {
        if (!sessionId) return send(res, 400, { ok: false, error: 'session is required' })
        const api = localTransfer ?? runtime
        if (body.abort === true) {
          const result = await fileOp('abort upload', undefined, () => closeTransfer(api, { verify: false }))
          localTransferOwners.delete(sessionId)
          return send(res, 200, { ok: true, result })
        }
        const result = await fileOp('finish upload', undefined, () => closeTransfer(api, { verify: true }))
        localTransferOwners.delete(sessionId)
        // F1/B5/B8: the local adapter used to return no `server`, so the dir
        // cache was cleared for `undefined` and the activity log said
        // "unknown". The local adapter now reports LOCAL_FILE_REF itself; keep
        // the owner map as the fallback for adapters that still omit it.
        const serverId = typeof result?.server === 'string' && result.server
          ? result.server
          : (localTransfer ? LOCAL_FILE_REF : undefined)
        const inventory = loadServers()
        const serverName = localTransfer
          ? LOCAL_FILE_REF
          : (inventory.find((entry) => entry.id === serverId)?.name ?? serverId ?? 'unknown')
        // Scope the invalidation: a local transfer clears only the owning
        // session-scoped adapter's listings; remote clears by server id.
        if (localTransfer) clearDirCache(dirScopeOf(localTransfer, localTransfer.server))
        else if (serverId) clearDirCache(`srv:${serverId}`)
        logActivity({ kind: 'file-write', server: serverName, summary: `${result?.path ?? ''} (${result?.bytes ?? 0} bytes)`, outcome: 'success' })
        return send(res, 200, { ok: true, result })
      }
      if (rel === '/sftp/read-chunk') {
        if (!sessionId) return send(res, 400, { ok: false, error: 'session is required' })
        if (!Number.isInteger(body.offset) || body.offset < 0) {
          return send(res, 400, { ok: false, error: 'offset must be a non-negative integer' })
        }
        const length = Number.isInteger(body.length) ? body.length : 2 * 1024 * 1024
        if (length <= 0 || length > 4 * 1024 * 1024) return send(res, 400, { ok: false, error: 'length must be 1..4 MiB' })
        const api = localTransfer ?? runtime
        const result = await fileOp('read chunk', undefined, () => api.sftpReadChunk(sessionId, body.offset, length))
        return send(res, 200, { ok: true, result })
      }
      if (rel === '/sftp/close-read') {
        if (!sessionId) return send(res, 400, { ok: false, error: 'session is required' })
        const api = localTransfer ?? runtime
        const result = await fileOp('close download', undefined, () => closeTransfer(api))
        localTransferOwners.delete(sessionId)
        return send(res, 200, { ok: true, result })
      }

      const ref = resolveRef(body.ref ?? body.server ?? body.name)
      const servers = loadServers()
      let target
      let fileApi = runtime
      let localApi = null
      if (ref === LOCAL_FILE_REF && localFiles) {
        localApi = localApiForSession(body.session)
        target = localApi.server
        fileApi = localApi
      } else {
        target = ref ? findTarget(servers, ref) : undefined
      }
      if (!target) return send(res, 404, { ok: false, error: `unknown server "${ref ?? ''}"` })

      if (rel === '/server/update') {
        const patch = body.patch ?? {}
        const nextName = typeof patch.name === 'string' ? patch.name.trim() : undefined
        if (nextName && servers.some((server) => server.id !== target.id && server.name === nextName)) {
          return send(res, 409, { ok: false, error: `a resource named "${nextName}" already exists`, code: 'NAME_EXISTS' })
        }
        const next = servers.map((server) => (server.id === target.id ? { ...server, ...patch, id: target.id } : server))
        const saved = saveServers(next)
        terminals?.closeForServer?.(target.id)
        invalidateServer(target.id)
        logActivity({ kind: 'server-update', server: target.name, outcome: 'saved' })
        return send(res, 200, { ok: true, server: saved.find((server) => server.id === target.id) })
      }
      if (rel === '/server/remove') {
        saveServers(servers.filter((server) => server.id !== target.id))
        terminals?.closeForServer?.(target.id)
        invalidateServer(target.id)
        logActivity({ kind: 'server-remove', server: target.name, outcome: 'removed' })
        return send(res, 200, { ok: true, removed: target.name })
      }

      if (rel === '/server/test') {
        const cached = testCache.get(target.id)
        if (cached && Date.now() - cached.at < TEST_TTL_MS && body.refresh !== true) {
          return send(res, 200, { ok: true, result: { ...cached.result, cached: true } })
        }
        const result = await runtime.test(target)
        if (result.ok) testCache.set(target.id, { at: Date.now(), result })
        // A successful test is a good moment to refresh host facts for the UI.
        let facts
        if (result.ok && typeof refreshFacts === 'function') {
          try {
            facts = await refreshFacts(target)
          } catch {
            // facts are optional metadata
          }
        }
        logActivity({ kind: 'test', server: target.name, outcome: result.ok ? 'ok' : (result.errorCode ?? 'failed') })
        return send(res, 200, { ok: true, result: facts ? { ...result, facts } : result })
      }
      if (rel === '/server/warm') {
        if (target.id === LOCAL_FILE_REF) return send(res, 200, { ok: true, warmed: false })
        const config = typeof publicConfig === 'function' ? publicConfig() : undefined
        if (config && config.prewarm === false) {
          return send(res, 200, { ok: true, warmed: false, skipped: 'prewarm disabled' })
        }
        try {
          runtime.warm?.(target)
        } catch {
          // warm-up is best effort
        }
        return send(res, 200, { ok: true, warmed: target.name })
      }

      if (rel === '/server/trust') {
        if (typeof body.fingerprint !== 'string' || !body.fingerprint) {
          return send(res, 400, { ok: false, error: 'fingerprint is required' })
        }
        knownHosts.trust(target, body.fingerprint)
        logActivity({ kind: 'trust', server: target.name, outcome: 'trusted' })
        return send(res, 200, { ok: true })
      }
      if (rel === '/server/credential') {
        if (typeof body.password === 'string' && body.password) {
          secrets.set(`server:${target.id}:password`, body.password)
          // The explicit "set password" action also selects password auth:
          // otherwise the stored secret would be ignored by a key-auth record.
          if (target.authRef.type !== 'password') {
            saveServers(servers.map((server) => (server.id === target.id ? { ...server, authRef: { type: 'password' } } : server)))
            logActivity({ kind: 'server-update', server: target.name, summary: 'auth -> password', outcome: 'saved' })
          }
          invalidateServer(target.id)
        }
        if (typeof body.passphrase === 'string' && body.passphrase) secrets.set(`server:${target.id}:passphrase`, body.passphrase)
        return send(res, 200, { ok: true })
      }
      if (rel === '/server/credential/reveal') {
        // Explicit, per-server plaintext read used by the edit form's "password
        // notebook" view. Passwords are never included in /servers or /state.
        if (target.authRef.type !== 'password') return send(res, 200, { ok: true, password: null })
        const password = secrets.get(`server:${target.id}:password`)
        return send(res, 200, { ok: true, password: typeof password === 'string' ? password : null })
      }
      if (rel === '/sftp/list') {
        if (typeof body.path !== 'string') return send(res, 400, { ok: false, error: 'path is required' })
        const key = dirKey(fileApi, target, body.path)
        const cached = dirCache.get(key)
        if (body.refresh !== true && cached && Date.now() - cached.at < DIR_TTL_MS) {
          return send(res, 200, { ok: true, result: cached.entries, cached: true })
        }
        const entries = await fileOp('list', body.path, () => fileApi.sftpList(target, body.path))
        dirCache.set(key, { at: Date.now(), entries })
        return send(res, 200, { ok: true, result: entries })
      }
      if (rel === '/sftp/read') {
        if (typeof body.path !== 'string') return send(res, 400, { ok: false, error: 'path is required' })
        const wantsBase64 = body.base64 === true
        const result = await fileOp('read', body.path, () => fileApi.sftpRead(target, body.path, {
          maxBytes: Number.isInteger(body.maxBytes) ? body.maxBytes : undefined,
          base64: wantsBase64,
        }))
        if (result.binary && !wantsBase64) return send(res, 200, { ok: true, result: { ...result, content: undefined } })
        return send(res, 200, { ok: true, result })
      }

      if (rel === '/sftp/stage') {
        const result = await fileOp('transfer', body.stage?.targetPath ?? body.targetPath, () => stageTransfer(fileApi, target, body))
        if (localApi && result.session) localTransferOwners.set(result.session, localApi)
        if (result.committed || result.removed) clearDirCache(dirScopeOf(fileApi, target))
        if (result.committed) logActivity({ kind: 'file-write', server: target.name, summary: body.stage.targetPath, outcome: 'success' })
        return send(res, 200, { ok: true, result })
      }
      if (rel === '/sftp/open-write') {
        if (typeof body.path !== 'string') return send(res, 400, { ok: false, error: 'path is required' })
        const result = await fileOp('open for writing', body.path, () => fileApi.sftpOpenWrite(target, body.path, body.truncate !== false))
        if (localApi && typeof result?.session === 'string') localTransferOwners.set(result.session, localApi)
        return send(res, 200, { ok: true, result })
      }
      if (rel === '/sftp/open-read') {
        if (typeof body.path !== 'string') return send(res, 400, { ok: false, error: 'path is required' })
        const result = await fileOp('open for reading', body.path, () => fileApi.sftpOpenRead(target, body.path))
        if (localApi && typeof result?.session === 'string') localTransferOwners.set(result.session, localApi)
        return send(res, 200, { ok: true, result })
      }


      if (rel === '/sftp/mkdir') {
        if (typeof body.path !== 'string') return send(res, 400, { ok: false, error: 'path is required' })
        const result = await fileOp('mkdir', body.path, () => fileApi.sftpMkdir(target, body.path))
        clearDirCache(dirScopeOf(fileApi, target))
        logActivity({ kind: 'file-mkdir', server: target.name, summary: body.path, outcome: 'success' })
        return send(res, 200, { ok: true, result })
      }
      if (rel === '/sftp/remove') {
        if (typeof body.path !== 'string') return send(res, 400, { ok: false, error: 'path is required' })
        const result = await fileOp('remove', body.path, () => fileApi.sftpRemove(target, body.path, body.isDir === true))
        clearDirCache(dirScopeOf(fileApi, target))
        logActivity({ kind: 'file-remove', server: target.name, summary: body.path, outcome: 'success' })
        return send(res, 200, { ok: true, result })
      }
      if (rel === '/sftp/rename') {
        if (typeof body.path !== 'string' || typeof body.targetPath !== 'string') {
          return send(res, 400, { ok: false, error: 'path and targetPath are required' })
        }
        const normalize = (value) => String(value).replace(/\/+$/, '') || '/'
        if (normalize(body.path) === normalize(body.targetPath)) {
          return send(res, 400, { ok: false, error: 'source and target path are the same' })
        }
        const overwrite = body.overwrite === true
        if (!overwrite && typeof fileApi.sftpStat === 'function') {
          // OpenSSH refuses rename onto an existing target, but some servers
          // overwrite silently. Refuse here so the client can ask the user
          // before anything is lost; skip the check when overwriting.
          let existing = null
          try {
            existing = await fileApi.sftpStat(target, body.targetPath)
          } catch (error) {
            const message = String(error?.message ?? '')
            if (!/no such file|does not exist/i.test(message)) throw error
          }
          if (existing) {
            return send(res, 409, {
              ok: false,
              error: `destination already exists${existing.type === 'dir' ? ' and is a directory' : ''}: ${body.targetPath}`,
              code: 'TARGET_EXISTS',
              ...(existing.type ? { targetType: existing.type } : {}),
            })
          }
        }
        const result = await fileOp(`rename "${body.path}" to`, body.targetPath, () => fileApi.sftpRename(target, body.path, body.targetPath, { overwrite }))
        clearDirCache(dirScopeOf(fileApi, target))
        logActivity({ kind: 'file-rename', server: target.name, summary: `${body.path} -> ${body.targetPath}`, outcome: 'success' })
        return send(res, 200, { ok: true, result })
      }
      return send(res, 404, { ok: false, error: 'not found' })
    } catch (error) {
      const status = error instanceof HttpStatusError ? error.status : 400
      return send(res, status, errorBody(error))
    }
  }

  /** Host teardown hook: closes every cached session-scoped local adapter. */
  handle.dispose = disposeScopedLocalFiles
  return handle
}

/** Wrap one descriptor as an exact Connection Fetch route (Desktop carrier). */
export function connectionRoute(descriptor, handler) {
  return {
    path: `/api${descriptor.path}`,
    methods: ['GET', 'POST'],
    requestBody: 'buffered',
    async fetch(request) {
      const url = new URL(request.url)
      const chunks = []
      let size = 0
      const reader = request.body?.getReader?.()
      if (reader) {
        try {
          while (true) {
            const { done, value } = await reader.read()
            if (done) break
            size += value.byteLength
            if (size > MAX_BODY) {
              await reader.cancel()
              return Response.json({ ok: false, error: 'request body too large' }, { status: 413 })
            }
            chunks.push(Buffer.from(value))
          }
        } finally {
          reader.releaseLock()
        }
      }
      const req = Readable.from(chunks.length ? [Buffer.concat(chunks)] : [])
      req.method = request.method
      req.url = descriptor.path + url.search
      req.headers = Object.fromEntries(request.headers)

      const headers = new Headers()
      let bodyText = ''
      const res = {
        statusCode: 200,
        setHeader(key, value) {
          headers.set(key, value)
        },
        end(text) {
          bodyText = text ?? ''
        },
      }
      await handler(req, res)
      return new Response(bodyText, { status: res.statusCode, headers })
    },
  }
}

/** Register the data plane on whichever carriers the composition provides. */
export function registerRoutes(ctx, handler, { fetchRoutes = FETCH_ROUTES } = {}) {
  if (typeof ctx.inject !== 'function') return () => {}

  /**
   * The Connection service, captured through an injection because a Cordis
   * `ctx.get()` on a service the plugin never injected returns nothing.
   */
  let connectionService
  ctx.inject(['connection'], (inner) => {
    connectionService = inner.get('connection') ?? inner.connection
    inner.effect(() => () => { connectionService = undefined }, 'dsh-ssh-workbench: connection handle')
  })

  /**
   * Browser-trust fence for the WebServer carrier.
   *
   * DSH 0.3 moved browser trust and credential verification into the
   * `webserver/authorize` waterfall: a route registered with `auth: 'required'`
   * is admitted (or refused with 401/403/503) before this handler runs, so no
   * per-request verdict is needed and the service may expose no fence method at
   * all. Hosts that still expose `connection.requestRejection` are honored.
   */
  const fence = (req, res) => {
    const connection = connectionService ?? ctx.get?.('connection')
    if (!connection) {
      // Fail closed: without Connection nothing has verified the caller.
      send(res, 503, { ok: false, error: 'connection approval fence unavailable', code: 'FENCE_UNAVAILABLE' })
      return false
    }
    if (typeof connection.requestRejection !== 'function') return true
    const rejection = connection.requestRejection(req)
    if (rejection !== undefined) {
      res.statusCode = rejection
      res.end(rejection === 401 ? 'unauthorized' : 'forbidden')
      return false
    }
    return true
  }

  ctx.inject(['webServer'], (inner) => {
    const webServer = inner.get('webServer') ?? inner.webServer
    if (!webServer || typeof webServer.register !== 'function') return
    const fenced = (req, res) => (fence(req, res) ? handler(req, res) : undefined)
    inner.effect(
      // `auth: 'required'` makes DSH's own browser-trust and credential
      // waterfall gate this route on 0.3+; older hosts ignore the field and
      // rely on the fence above.
      () => webServer.register({ kind: 'prefix', path: PREFIX, auth: 'required', handler: fenced }),
      'dsh-ssh-workbench: web routes',
    )
  })

  ctx.inject(['connection'], (inner) => {
    const connection = inner.get('connection')
    if (typeof connection?.fetch?.register !== 'function') return
    const registered = []
    for (const descriptor of fetchRoutes) {
      try {
        registered.push(connection.fetch.register(connectionRoute(descriptor, handler)))
      } catch (error) {
        ctx.logger?.warn?.('dsh-ssh-workbench: fetch route not registered', {
          path: descriptor.path,
          error: error instanceof Error ? error.message : String(error),
        })
      }
    }
    inner.effect(
      () => () => registered.map((dispose) => {
        try {
          return dispose()
        } catch {
          return undefined
        }
      }),
      'dsh-ssh-workbench: fetch routes',
    )
  })

  return () => {}
}
