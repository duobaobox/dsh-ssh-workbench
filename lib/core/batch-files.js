import fs from 'node:fs/promises'
import path from 'node:path'

// Use the scoped local adapter for boundary checks. Its normal mkdir/remove
// are recursive, so batch operations instead create/remove exactly one entry.
export async function batchFileOperation(api, server, local, rel, body) {
  const localRoot = local ? await api.sftpHome(server) : null
  async function check(value, expected) {
    const drive = typeof value === 'string' && /^[A-Za-z]:[\\/]/.test(value)
    const paths = local ? path : drive ? path.win32 : path.posix
    const root = local ? localRoot : drive ? `${value.slice(0, 2)}\\` : '/'
    if (typeof value !== 'string' || value.length > 4096 || !paths.isAbsolute(value) ||
        /[\x00-\x1f]/.test(value) || (paths.sep === '/' && value.includes('\\')) ||
        value.split(/[\\/]/).some(part => part === '..' || part === '.')) throw new Error('Invalid batch path')
    const relative = paths.relative(root, value)
    const parts = relative.split(paths.sep)
    if (!relative || paths.isAbsolute(relative) || parts.length > 128 || parts.some(part => !part || part === '..' || /:/.test(part) || /[. ]$/.test(part))) {
      throw new Error('Outside batch root or unsafe path')
    }
    // Windows OpenSSH may expose the drive as C:/ rather than C:\.
    const render = drive && value[2] === '/' ? file => file.replaceAll('\\', '/') : file => file
    let current = root
    for (const part of parts.slice(0, -1)) {
      current = paths.join(current, part)
      await requireType(render(current), 'dir')
    }
    const full = render(paths.join(root, relative))
    if (!local && full !== value) throw new Error('Non-canonical batch path')
    if (expected) await requireType(full, expected)
    return full
  }
  async function requireType(file, expected) {
    let type
    if (local) {
      const entry = await api.sftpStat(server, file)
      if (path.relative(entry.path, file)) throw new Error('Linked parent path')
      const stats = await fs.lstat(entry.path)
      type = stats.isDirectory() ? 'dir' : stats.isFile() ? 'file' : 'other'
    } else {
      const info = await api.sftpLstat(server, file)
      const mode = info.mode & 0o170000
      type = info.type ?? (mode === 0o040000 ? 'dir' : mode === 0o100000 ? 'file' : 'other')
    }
    if (type !== expected) throw new Error(`Refusing link, special file or changed type: ${file}`)
  }
  if (rel === '/sftp/stage') {
    if (!['create', 'commit', 'discard'].includes(body.action)) throw new Error('Invalid batch stage action')
    const target = body.action === 'create' ? body.targetPath : body.stage?.targetPath
    if (await check(target) !== target || !body.copy || body.overwrite || Object.hasOwn(body, 'confirmed') ||
        (body.action !== 'create' && (body.stage.strict !== true || body.stage.target !== null))) throw new Error('Invalid batch stage')
    return
  }
  if (rel === '/sftp/open-read' || rel === '/sftp/list') {
    const file = await check(body.path, rel === '/sftp/list' ? 'dir' : 'file')
    if (file !== body.path) throw new Error('Non-canonical batch path')
    return
  }
  if (rel === '/sftp/mkdir') {
    const file = await check(body.path)
    if (local) await fs.mkdir(file)
    else await api.sftpMkdir(server, file)
    return { path: file }
  }
  if (rel === '/sftp/remove') {
    const dir = body.isDir === true
    const file = await check(body.path, dir ? 'dir' : 'file')
    if (local) await (dir ? fs.rmdir(file) : fs.unlink(file))
    else await api.sftpRemove(server, file, dir)
    return { path: file, removed: true }
  }
  if (rel === '/sftp/rename') {
    const source = await check(body.path, 'file')
    const destination = await check(body.targetPath)
    // Strict staged rename uses link + unlink, never a clobbering rename.
    await api.sftpRename(server, source, destination, { staged: true, strict: true, overwrite: false })
    // Stage cleanup is normally best-effort; for a move it is mandatory.
    try {
      await (local ? api.sftpStat : api.sftpLstat)(server, source)
    } catch (error) {
      if (error.missing || error.code === 'ENOENT') return { path: destination }
      throw error
    }
    throw new Error('Destination created but source still exists')
  }
  throw new Error('Unsupported batch operation')
}
