// Never infer a working directory from ordinary terminal text or prompts.
// Both OSC payloads and file names are untrusted, including encoded controls.
function validDirectory(path) {
  return typeof path === 'string' && path.length <= 4096 && path === path.trim() &&
    !/[\x00-\x1f\x7f-\x9f\u2028\u2029\u202a-\u202e\u2066-\u2069]/.test(path) &&
    !/(?:^|[\\/])\.{1,2}(?:[\\/]|$)/.test(path)
}

export function terminalDirectoryCommand(path, windows = false) {
  if (!validDirectory(path)) return null
  // Windows PTYs can be cmd or PowerShell. Use their common subset only;
  // don't interpolate environment variables, wildcards or command syntax.
  if (windows) {
    if (!/^[A-Za-z]:[\\/]/.test(path) || /["“”„‟%!?*`$&|<>^\[\]:]/.test(path.slice(2))) return null
    return `cd "${path.replaceAll('/', '\\')}"`
  }
  if (!/^\/(?!\/)/.test(path)) return null
  return `cd '${path.replaceAll("'", "'\\''")}'`
}

export function terminalOscDirectory(data, { hosts = [], windows = false, root } = {}) {
  if (typeof data !== 'string' || data.length > 16384 || /[?#\\]/.test(data)) return null
  const match = /^file:\/\/([^/]*)(\/.*)$/i.exec(data)
  if (!match) return null
  const host = match[1].toLowerCase()
  if (host && !hosts.some((entry) => typeof entry === 'string' && entry.toLowerCase() === host)) return null
  let path
  try { path = decodeURIComponent(match[2]) } catch { return null }
  if (!validDirectory(path) || /[\\]/.test(path) || path.startsWith('//')) return null
  if (windows) {
    if (!/^\/[A-Za-z]:\//.test(path)) return null
    path = path.slice(1).replaceAll('/', '\\')
  }
  if (root !== undefined) {
    if (!root) return null
    const normalize = (value) => windows ? value.replaceAll('\\', '/').toLowerCase() : value
    const prefix = normalize(root).replace(/\/+$/, '')
    if (normalize(path) !== prefix && !normalize(path).startsWith(prefix + '/')) return null
  }
  return path
}

export function terminalTarget(server) {
  if (!server || server.enabled === false) return null
  const { id, host, port, username } = server
  if (![id, host, username].every((value) => typeof value === 'string' && value.trim())) return null
  if (!Number.isInteger(port) || port < 1 || port > 65535) return null
  return { id, host, port, username }
}

export function resolveTerminalTarget(rows, selected) {
  const matches = rows.filter((row) => selected?.id ? row.id === selected.id : row.name === selected?.name)
  if (matches.length !== 1) return null
  const target = terminalTarget(matches[0])
  if (!target || (selected.id && Object.keys(target).some((key) => selected[key] !== target[key]))) return null
  return matches[0]
}

// Always open a fresh PTY. In particular never forward input, cwd, or a
// session id from the exited tab, even if an open is retried.
export function terminalOpenPayload(kind, server) {
  if (kind === 'local') return { kind, cols: 100, rows: 28 }
  const expectedTarget = terminalTarget(server)
  if (kind !== 'remote' || !expectedTarget) throw new Error('Invalid terminal target')
  return { kind, ref: expectedTarget.id, expectedTarget, cols: 100, rows: 28 }
}
