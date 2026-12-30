/**
 * Local-filesystem implementation of the files-panel API.
 *
 * The workbench reuses the very same files component for remote SFTP and the
 * local workspace. This adapter gives the local side the same method surface
 * as the SSH runtime (`sftpHome`, `sftpList`, `sftpRead`, chunked open/read/
 * write sessions, mkdir/remove/rename), so the panel and the file viewer stay
 * provider-blind. Every path is resolved through the scoped local filesystem
 * browser.
 */
import fsp from 'node:fs/promises'
import { constants } from 'node:fs'
import { randomUUID } from 'node:crypto'

export const LOCAL_FILE_REF = '__local__'

const SYMLINK_WRITE_ERROR = 'refusing to write through a symlink'
/** Mirrors the remote runtime: bounded session count and an idle reap. */
const MAX_LOCAL_SESSIONS = 8
const LOCAL_SESSION_IDLE_MS = 60000

export function createLocalFileApi(localfs) {
  const server = { id: LOCAL_FILE_REF, name: LOCAL_FILE_REF, platform: 'local' }
  const sessions = new Map()

  const sessionFor = (id, kind) => {
    const session = sessions.get(id)
    if (!session || session.kind !== kind) throw new Error(`local transfer session not found: ${id}`)
    return session
  }

  function clearIdleTimer(session) {
    if (session?.timer) {
      clearTimeout(session.timer)
      session.timer = null
    }
  }

  function closeQuietly(session) {
    clearIdleTimer(session)
    try { session.handle.close() } catch { /* best effort */ }
  }

  /**
   * Reap the oldest session when the cap is hit, so a leaky client cannot hold
   * unbounded descriptors (the remote runtime does the same).
   */
  function evictOldestSession() {
    if (sessions.size < MAX_LOCAL_SESSIONS) return
    const oldest = sessions.keys().next()
    if (oldest.done) return
    const session = sessions.get(oldest.value)
    sessions.delete(oldest.value)
    closeQuietly(session)
  }

  /** Idle reap: a stalled transfer releases its descriptor after 60s. */
  function armIdleTimer(session, id) {
    clearIdleTimer(session)
    session.timer = setTimeout(() => {
      if (sessions.get(id) !== session) return
      sessions.delete(id)
      closeQuietly(session)
    }, LOCAL_SESSION_IDLE_MS)
    session.timer.unref?.()
  }

  async function lstatOrNull(target) {
    try {
      return await fsp.lstat(target)
    } catch (error) {
      if (error && (error.code === 'ENOENT' || error.code === 'ENOTDIR')) return null
      throw error
    }
  }

  /**
   * Open a local path for a transfer session.
   *
   * Write sessions resolve the path as a directory entry (parents followed and
   * bounded by the root, final component not followed) and refuse to write
   * through a final symlink, so an uploaded file cannot escape via a link.
   * Read sessions keep follow semantics (a symlink inside the root is readable;
   * one leaving the root is rejected by `localfs.resolve`).
   */
  async function openLocal(target, flags, { noFollowFinal = false } = {}) {
    const resolved = noFollowFinal
      ? await localfs.resolveEntry(target)
      : await localfs.resolve(target)
    if (noFollowFinal) {
      const info = await lstatOrNull(resolved)
      if (info && info.isSymbolicLink()) throw new Error(SYMLINK_WRITE_ERROR)
    }
    const handle = await fsp.open(resolved, flags)
    return { resolved, handle }
  }

  /** Canonical local workspace root, mirroring the remote login home. */
  async function sftpHome(_server) {
    return await localfs.rootReal()
  }

  async function sftpList(_server, remotePath) {
    const target = typeof remotePath === 'string' && remotePath.trim() ? remotePath : await localfs.rootReal()
    const result = await localfs.list(target)
    return result.entries
  }

  async function sftpRead(_server, remotePath, options = {}) {
    const result = await localfs.read(remotePath, options.maxBytes)
    const buffer = Buffer.from(result.base64, 'base64')
    const binary = buffer.includes(0)
    const formatted = {
      path: result.path,
      size: result.size,
      bytesRead: buffer.length,
      truncated: result.truncated,
      binary,
      content: binary ? undefined : buffer.toString('utf8'),
    }
    if (options.base64 === true) formatted.base64 = result.base64
    return formatted
  }

  async function sftpOpenWrite(_server, remotePath, truncate = true, options = {}) {
    // Never recreate a vanished partial file: writing at an old offset would leave a hole.
    const flags = truncate ? (options.exclusive ? 'wx' : 'w') : constants.O_RDWR | (constants.O_NOFOLLOW ?? 0)
    const opened = await openLocal(remotePath, flags, { noFollowFinal: true })
    if (!truncate && options.resume) {
      try {
        const info = await opened.handle.stat()
        if (!info.isFile() || info.nlink !== 1 || options.resume.identity !== `${info.dev}:${info.ino}` || info.size !== options.resume.size || info.mtimeMs / 1000 !== options.resume.mtime) {
          throw new Error('Partial file changed; restart upload')
        }
      } catch (error) {
        await opened.handle.close()
        throw error
      }
    }
    const id = `locw_${randomUUID()}`
    evictOldestSession()
    sessions.set(id, { kind: 'write', path: opened.resolved, handle: opened.handle })
    armIdleTimer(sessions.get(id), id)
    if (options.exclusive) {
      const info = await opened.handle.stat()
      return { session: id, path: opened.resolved, identity: `${info.dev}:${info.ino}` }
    }
    return { session: id, path: opened.resolved }
  }

  async function sftpWriteChunk(sessionId, offset, buffer) {
    const session = sessionFor(sessionId, 'write')
    armIdleTimer(session, sessionId)
    let written = 0
    while (written < buffer.length) {
      const { bytesWritten } = await session.handle.write(buffer, written, buffer.length - written, offset + written)
      if (!bytesWritten) throw new Error('Partial file write stalled')
      written += bytesWritten
    }
    return { session: sessionId, bytes: buffer.length, offset }
  }

  async function sftpOpenRead(_server, remotePath) {
    const opened = await openLocal(remotePath, 'r')
    const info = await opened.handle.stat()
    if (!info.isFile()) {
      await opened.handle.close()
      throw new Error('not a file')
    }
    const id = `locr_${randomUUID()}`
    evictOldestSession()
    sessions.set(id, { kind: 'read', path: opened.resolved, handle: opened.handle, size: info.size })
    armIdleTimer(sessions.get(id), id)
    return { session: id, path: opened.resolved, size: info.size }
  }

  async function sftpReadChunk(sessionId, offset, length) {
    const session = sessionFor(sessionId, 'read')
    armIdleTimer(session, sessionId)
    const buffer = Buffer.alloc(length)
    const { bytesRead } = await session.handle.read(buffer, 0, length, offset)
    return { session: sessionId, bytesRead, base64: buffer.subarray(0, bytesRead).toString('base64') }
  }

  async function sftpCloseTransfer(sessionId) {
    const session = sessions.get(sessionId)
    // The remote runtime throws TRANSFER_SESSION here; a silent {ok:true} used
    // to make the client believe a dropped upload had finished cleanly.
    if (!session) throw new Error(`local transfer session not found: ${sessionId}`)
    sessions.delete(sessionId)
    clearIdleTimer(session)
    let bytes
    try {
      if (session.kind === 'write') bytes = (await session.handle.stat()).size
    } catch {
      // A failed stat still closes the descriptor below.
    }
    await session.handle.close()
    return { session: sessionId, path: session.path, bytes, server: LOCAL_FILE_REF }
  }

  async function sftpMkdir(_server, remotePath) {
    return await localfs.mkdir(remotePath)
  }

  async function sftpRemove(_server, remotePath) {
    return await localfs.remove(remotePath)
  }

  async function sftpStat(_server, remotePath) {
    // Entry-level lookup: a dangling or live symlink stats as a link, matching
    // the local rename/remove semantics that never follow the final entry.
    const resolved = await localfs.resolveEntry(remotePath)
    const info = await lstatOrNull(resolved)
    if (!info) throw Object.assign(new Error(`No such file or directory: ${resolved}`), { code: 'ENOENT' })
    return {
      path: resolved,
      identity: `${info.dev}:${info.ino}`,
      mtime: info.mtimeMs / 1000,
      nlink: info.nlink,
      size: info.isSymbolicLink() ? undefined : info.size,
      type: info.isDirectory() ? 'dir' : info.isSymbolicLink() ? 'link' : 'file',
    }
  }

  async function sftpRename(_server, fromPath, toPath, options = {}) {
    if (options.staged) {
      const source = await localfs.resolveEntry(fromPath)
      const destination = await localfs.resolveEntry(toPath)
      if (options.overwrite) {
        // Never remove the old file on rename failure (e.g. a locked Windows target).
        await fsp.rename(source, destination)
      } else {
        // link is atomic no-replace. If cleanup fails, do not retry the publish.
        await fsp.link(source, destination)
        await fsp.unlink(source).catch(() => {})
      }
      return { path: destination }
    }
    return await localfs.rename(fromPath, toPath, options)
  }

  async function dispose() {
    for (const session of [...sessions.values()]) {
      closeQuietly(session)
    }
    sessions.clear()
  }

  return {
    server,
    sftpHome,
    sftpList,
    sftpRead,
    sftpOpenWrite,
    sftpWriteChunk,
    sftpOpenRead,
    sftpReadChunk,
    sftpCloseTransfer,
    sftpMkdir,
    sftpRemove,
    sftpUnlink: async (_server, path) => fsp.unlink(await localfs.resolveEntry(path)),
    sftpRename,
    sftpStat,
    dispose,
  }
}
