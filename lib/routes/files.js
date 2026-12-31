import path from 'node:path'
import { batchFileOperation } from '../core/batch-files.js'
import { createLocalFileApi, LOCAL_FILE_REF } from '../core/local-file-api.js'
import { stageTransfer } from '../core/transfer-stage.js'
import { createLocalFs } from '../core/localfs.js'
import { SshError } from '../core/errors.js'
import { findTarget, HttpStatusError, matchesExpectedTarget, resolveRef, send } from './shared.js'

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

export function createFileRoutes({ loadServers, localfs, getSessionCwd, runtime }, logActivity) {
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
  const stagedWrites = new Set()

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
    stagedWrites.clear()
    for (const api of apis) Promise.resolve().then(() => api.dispose?.()).catch(() => undefined)
  }

  const DIR_TTL_MS = 5000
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

  // Chunk and close requests carry only a transfer handle, not a resource ref.
  async function transfer({ rel, res, body }) {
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
          stagedWrites.delete(sessionId)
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
        stagedWrites.delete(sessionId)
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
      // Closing a part only checkpoints bytes. The commit records the final write.
      if (!stagedWrites.delete(sessionId)) {
        logActivity({ kind: 'file-write', server: serverName, summary: `${result?.path ?? ''} (${result?.bytes ?? 0} bytes)`, outcome: 'success' })
      }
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
  }

  async function handle({ method, rel, res, body, searchParams }) {
    if (method === 'GET' && rel === '/localfs/root') {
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
    if (method === 'GET' && rel === '/sftp/home') {
      const ref = resolveRef(searchParams.get('ref') ?? searchParams.get('server') ?? searchParams.get('name'))
      return await serveSftpHome(res, ref, searchParams.get('session'))
    }
    if (rel === '/sftp/home') {
      const ref = resolveRef(
        body.ref ?? body.server ?? body.name ?? searchParams.get('ref') ?? searchParams.get('server') ?? searchParams.get('name'),
      )
      return await serveSftpHome(res, ref, body.session)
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

    if (!localApi && body.expectedTarget !== undefined && !matchesExpectedTarget(target, body.expectedTarget)) {
      return send(res, 409, { ok: false, code: 'TARGET_CHANGED', error: 'Server changed; refresh and try again' })
    }
    if (body.batch === true) {
      const result = await fileOp('batch', body.path, () => batchFileOperation(fileApi, target, Boolean(localApi), rel, body))
      if (result) {
        clearDirCache(dirScopeOf(fileApi, target))
        logActivity({ kind: `file-${rel.slice(6)}`, server: target.name, summary: body.path, outcome: 'success' })
        return send(res, 200, { ok: true, result })
      }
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
      if (result.session && (body.action === 'create' || body.action === 'resume')) stagedWrites.add(result.session)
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
  }

  return {
    handle,
    transfer,
    dispose: disposeScopedLocalFiles,
    localServer: localFiles?.server,
    invalidateDirectory: serverId => clearDirCache(`srv:${serverId}`),
  }
}
