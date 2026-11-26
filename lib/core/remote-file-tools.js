/**
 * Explicit-target remote file tools.
 *
 * Shell-only remote access makes ordinary troubleshooting possible, but a
 * single `cat`/`sed`/`grep` command cannot express "read this file", "replace
 * this unique string" or "list files matching a glob" without brittle shell
 * quoting. These tools add a small, deliberately non-transparent file layer:
 * every call names its managed resource, reads and writes go through SFTP,
 * writes are gated by configuration, and every operation is capped.
 *
 * They are additive conveniences, not a remote IDE: the native local
 * `read/write/edit/glob/grep` tools keep their local semantics.
 */
import { defineTool } from '@deepseek-ai/dsh-tools'

import { describeResultOutcome } from './activity.js'
import { loadPrefs, resolveRemoteFileWrite } from './prefs.js'
import { resolveDialect, sessionKeyOf } from './remote-shell-tool.js'
import { requireServerRef } from './server-ref.js'
import { win32Adapter } from './win32-adapter.js'

export const REMOTE_READ_TOOL_NAME = 'remote_read'
export const REMOTE_WRITE_TOOL_NAME = 'remote_write'
export const REMOTE_EDIT_TOOL_NAME = 'remote_edit'
export const REMOTE_GLOB_TOOL_NAME = 'remote_glob'
export const REMOTE_GREP_TOOL_NAME = 'remote_grep'

const textOut = {
  schema: { type: 'object', additionalProperties: false, properties: { text: { type: 'string', required: true } } },
  render: (_args, value) => [{ type: 'text', text: value.text }],
}

const MAX_READ_HARD_LIMIT = 64 * 1024 * 1024
const MAX_EDIT_HARD_LIMIT = 8 * 1024 * 1024
const MAX_RESULTS_HARD_LIMIT = 2000
const MAX_DEPTH_HARD_LIMIT = 12

function describeError(error) {
  return error instanceof Error ? error.message : String(error)
}

function integerIn(value, fallback, min, max) {
  return Number.isInteger(value) ? Math.max(min, Math.min(value, max)) : fallback
}

function loadServer({ loadInventory, serverRef, toolName }) {
  let servers
  try {
    servers = loadInventory()
  } catch (error) {
    throw new Error(`cannot read the managed server inventory: ${describeError(error)}`)
  }
  return requireServerRef(servers, serverRef, { label: `${toolName} server` })
}

function normalizeRemotePath(value, dialect) {
  let path = String(value ?? '').trim()
  if (!path) throw new Error('path is required')
  if (path.includes('\0')) throw new Error('path must not contain NUL bytes')
  if (path === '~' || path.startsWith('~/') || path.startsWith('~\\')) {
    return { home: true, path: path.slice(1) }
  }
  if (!(path.startsWith('/') || path.startsWith('\\\\') || /^[A-Za-z]:[\\/]/.test(path))) {
    throw new Error(`path must be absolute or start with ~: ${path}`)
  }
  if (dialect === 'windows') path = path.replace(/\\/g, '/')
  return { home: false, path }
}

async function resolveRemotePath({ runtime, server, rawPath, dialect }) {
  const normalized = normalizeRemotePath(rawPath, dialect)
  let resolved
  if (normalized.home) {
    let home
    try {
      home = await runtime.sftpHome(server)
    } catch (error) {
      throw new Error(`cannot resolve the remote home directory: ${describeError(error)}`)
    }
    resolved = normalized.path ? `${home.replace(/[\\/]+$/, '')}/${normalized.path.replace(/^[\\/]+/, '')}` : home
  } else {
    resolved = normalized.path
  }
  return dialect === 'windows' ? resolved.replace(/\\/g, '/') : resolved
}

function joinRemotePath(parent, child) {
  return `${String(parent ?? '').replace(/[\\/]+$/, '')}/${String(child ?? '').replace(/^[\\/]+/, '')}`
}

function joinRelative(parent, child) {
  return parent ? `${parent}/${child}` : child
}

function globToRegExp(pattern) {
  let source = '^'
  const value = String(pattern ?? '').replace(/\\/g, '/').replace(/^\.\//, '')
  for (let index = 0; index < value.length; index += 1) {
    const char = value[index]
    if (char === '*') {
      if (value[index + 1] === '*') {
        index += 1
        if (value[index + 1] === '/') {
          index += 1
          source += '(?:.*/)?'
        } else {
          source += '.*'
        }
      } else {
        source += '[^/]*'
      }
    } else if (char === '?') {
      source += '[^/]'
    } else {
      source += /[.+^${}()|[\]\\]/.test(char) ? `\\${char}` : char
    }
  }
  source += '$'
  return new RegExp(source)
}

function matchesGlob(pattern, relativePath) {
  const normalized = String(pattern ?? '').replace(/\\/g, '/').replace(/^\.\//, '')
  const target = normalized.includes('/') ? relativePath : relativePath.split('/').at(-1)
  return globToRegExp(normalized).test(target)
}

function renderHeader({ server, path, extra = [] }) {
  const target = `${server.username ?? 'root'}@${server.host}:${server.port ?? 22}`
  return [`target: ${server.name} (${target})`, path === undefined ? null : `path: ${path}`, ...extra].filter(
    (line) => line !== null,
  )
}

function describeActivityOutcome(outcome) {
  return typeof outcome === 'string' && outcome.length > 0 ? outcome : 'unknown'
}

function recordFileActivity({ recordActivity, server, sessionId, startedAt, command, outcome }) {
  if (typeof recordActivity !== 'function') return
  try {
    recordActivity({
      kind: 'exec',
      server: server.name,
      command,
      outcome,
      sessionId,
      durationMs: Date.now() - startedAt,
    })
  } catch {
    // Activity is best effort and must never fail a file operation.
  }
}

/**
 * The write switch can come from the plugin config or from the settings UI
 * override; both are resolved on every call so a toggle takes effect at once.
 */
function assertWritesEnabled(config) {
  if (resolveRemoteFileWrite(config, loadPrefs()) !== true) {
    throw new Error(
      'remote file writes are disabled; enable them in the plugin settings (远程工作台 → 远程写入) or with remoteFileWrite in the plugin config before using remote_write or remote_edit',
    )
  }
}

function byteLength(value) {
  return Buffer.byteLength(String(value ?? ''), 'utf8')
}

function randomTempSuffix() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

/**
 * Write one remote file with replace-on-success semantics.
 *
 * POSIX `rename(2)` over an existing path is atomic, so writing a sibling temp
 * file and renaming it into place means a dropped connection or a failed write
 * never leaves a half-written target. Windows OpenSSH cannot reliably rename
 * over an existing file, so Windows targets keep the direct write. A symlink
 * target is written through instead of replaced, so the link itself survives.
 *
 * When the target already exists, standard SFTP rename is refused by
 * OpenSSH-style servers, so the rename uses the overwrite variant: atomic
 * `posix-rename` where the server advertises it, otherwise a backup move that
 * restores the original if any step fails. A direct content write over the
 * old file is never the fallback — that is the exact window this helper
 * exists to close.
 */
async function writeRemoteFile({ runtime, server, path, content, dialect }) {
  const writeDirect = async (fallback) => {
    const result = await runtime.sftpWrite(server, path, content)
    return { ...result, atomic: false, fallback }
  }
  if (dialect === 'windows') return writeDirect('windows')
  if (typeof runtime.sftpRename !== 'function' || typeof runtime.sftpRemove !== 'function') {
    return writeDirect('no-rename-support')
  }

  let existing = null
  if (typeof runtime.sftpLstat === 'function') {
    try {
      existing = await runtime.sftpLstat(server, path)
    } catch {
      existing = null
    }
  }
  // Never turn a symlink into a regular file; write through the link instead.
  if (existing?.type === 'link') return writeDirect('symlink')

  const temp = `${path}.sdh-tmp-${randomTempSuffix()}`
  try {
    await runtime.sftpWrite(server, temp, content)
    if (existing && Number.isInteger(existing.mode) && typeof runtime.sftpChmod === 'function') {
      try {
        await runtime.sftpChmod(server, temp, existing.mode & 0o7777)
      } catch {
        // Preserving the mode is best effort; the content is what matters.
      }
    }
    const renamed = await runtime.sftpRename(server, temp, path, existing ? { overwrite: true } : {})
    return {
      path,
      bytes: byteLength(content),
      atomic: renamed?.atomic !== false,
      ...(renamed?.fallback ? { fallback: renamed.fallback } : {}),
    }
  } catch (error) {
    try {
      await runtime.sftpRemove(server, temp)
    } catch {
      // Best effort cleanup; the original target is untouched.
    }
    throw error
  }
}

export function createRemoteReadTool({ runtime, config, loadInventory, recordActivity }) {
  return defineTool({
    name: REMOTE_READ_TOOL_NAME,
    description:
      'Read a text file from a managed remote resource through SFTP. The path must be absolute or start with ~. Binary files and files over the read limit are rejected/truncated; use the workbench SFTP panel for large or binary downloads.',
    parameters: {
      server: { type: 'string', required: true, description: 'Managed resource name or id.' },
      path: { type: 'string', required: true, description: 'Absolute remote path, or a path under ~.' },
      maxBytes: { type: 'number', description: 'Optional read cap in bytes (clamped by plugin config).' },
    },
    output: textOut,
    isConcurrencySafe: () => true,
    async execute(args, exec) {
      const startedAt = Date.now()
      const server = loadServer({ loadInventory, serverRef: args?.server, toolName: 'remote_read' })
      const sessionId = sessionKeyOf(exec)
      try {
        const dialect = await resolveDialect(server, runtime)
        const path = await resolveRemotePath({ runtime, server, rawPath: args?.path, dialect })
        const cap = integerIn(config?.remoteFileReadBytes, 262144, 1024, MAX_READ_HARD_LIMIT)
        const maxBytes = integerIn(args?.maxBytes, cap, 1024, cap)
        const result = await runtime.sftpRead(server, path, { maxBytes })
        if (result?.binary === true) throw new Error(`remote file is binary: ${path}`)
        const lines = renderHeader({
          server,
          path,
          extra: [
            `size: ${result?.size ?? 'unknown'} bytes`,
            `read: ${result?.bytesRead ?? 0} bytes`,
            result?.truncated === true ? '[truncated by the configured read limit]' : null,
          ].filter(Boolean),
        })
        lines.push('content:')
        const content = typeof result?.content === 'string' ? result.content : ''
        lines.push(content.length === 0 ? '(empty)' : content.replace(/\n$/, ''))
        recordFileActivity({
          recordActivity,
          server,
          sessionId,
          startedAt,
          command: `remote_read ${path}`,
          outcome: 'success',
        })
        return { text: lines.join('\n') }
      } catch (error) {
        recordFileActivity({
          recordActivity,
          server,
          sessionId,
          startedAt,
          command: `remote_read ${String(args?.path ?? '')}`,
          outcome: `failed (${describeError(error)})`,
        })
        throw error
      }
    },
  })
}

export function createRemoteWriteTool({ runtime, config, loadInventory, recordActivity }) {
  return defineTool({
    name: REMOTE_WRITE_TOOL_NAME,
    description:
      'Write a UTF-8 text file on a managed remote resource through SFTP. Requires remote writes to be enabled in the plugin settings. The parent directory must already exist; the file is created or overwritten.',
    parameters: {
      server: { type: 'string', required: true, description: 'Managed resource name or id.' },
      path: { type: 'string', required: true, description: 'Absolute remote path, or a path under ~.' },
      content: { type: 'string', required: true, description: 'Complete UTF-8 file content.' },
    },
    output: textOut,
    isConcurrencySafe: () => false,
    async execute(args, exec) {
      assertWritesEnabled(config)
      const startedAt = Date.now()
      const server = loadServer({ loadInventory, serverRef: args?.server, toolName: 'remote_write' })
      const sessionId = sessionKeyOf(exec)
      try {
        const dialect = await resolveDialect(server, runtime)
        const path = await resolveRemotePath({ runtime, server, rawPath: args?.path, dialect })
        const content = String(args?.content ?? '')
        const bytes = byteLength(content)
        const cap = integerIn(config?.remoteFileEditBytes, 2097152, 1024, MAX_EDIT_HARD_LIMIT)
        if (bytes > cap) throw new Error(`file content is ${bytes} bytes, over the ${cap}-byte write limit`)
        const result = await writeRemoteFile({ runtime, server, path, content, dialect })
        recordFileActivity({
          recordActivity,
          server,
          sessionId,
          startedAt,
          command: `remote_write ${path}`,
          outcome: 'success',
        })
        const note =
          result?.atomic === true
            ? ' (atomic replace)'
            : result?.fallback === 'symlink'
              ? ' (written through symlink)'
              : result?.fallback === 'windows'
                ? ' (direct write: atomic replace is not available on Windows targets)'
                : result?.fallback === 'backup-replace'
                  ? ' (existing file replaced via backup move: not atomic on this server)'
                  : result?.fallback === 'no-rename-support'
                    ? ' (direct write: this runtime has no rename support)'
                    : ''
        return {
          text: renderHeader({
            server,
            path,
            extra: [`wrote: ${result?.bytes ?? bytes} bytes${note}`],
          }).join('\n'),
        }
      } catch (error) {
        recordFileActivity({
          recordActivity,
          server,
          sessionId,
          startedAt,
          command: `remote_write ${String(args?.path ?? '')}`,
          outcome: `failed (${describeError(error)})`,
        })
        throw error
      }
    },
  })
}

export function createRemoteEditTool({ runtime, config, loadInventory, recordActivity }) {
  return defineTool({
    name: REMOTE_EDIT_TOOL_NAME,
    description:
      'Replace text in a UTF-8 file on a managed remote resource. By default oldText must match exactly once; set replaceAll=true to replace every occurrence. Requires remote writes to be enabled in the plugin settings.',
    parameters: {
      server: { type: 'string', required: true, description: 'Managed resource name or id.' },
      path: { type: 'string', required: true, description: 'Absolute remote path, or a path under ~.' },
      oldText: { type: 'string', required: true, description: 'Exact text to find.' },
      newText: { type: 'string', required: true, description: 'Replacement text.' },
      replaceAll: { type: 'boolean', description: 'Replace every occurrence instead of requiring a unique match.' },
    },
    output: textOut,
    isConcurrencySafe: () => false,
    async execute(args, exec) {
      assertWritesEnabled(config)
      const startedAt = Date.now()
      const server = loadServer({ loadInventory, serverRef: args?.server, toolName: 'remote_edit' })
      const sessionId = sessionKeyOf(exec)
      try {
        const dialect = await resolveDialect(server, runtime)
        const path = await resolveRemotePath({ runtime, server, rawPath: args?.path, dialect })
        const oldText = String(args?.oldText ?? '')
        if (!oldText) throw new Error('oldText must not be empty')
        const newText = String(args?.newText ?? '')
        const cap = integerIn(config?.remoteFileEditBytes, 2097152, 1024, MAX_EDIT_HARD_LIMIT)
        const file = await runtime.sftpRead(server, path, { maxBytes: cap })
        if (file?.binary === true) throw new Error(`remote file is binary: ${path}`)
        if (file?.truncated === true) throw new Error(`remote file is larger than the ${cap}-byte edit limit: ${path}`)
        const source = typeof file?.content === 'string' ? file.content : ''
        const occurrences = source.split(oldText).length - 1
        if (occurrences === 0) throw new Error(`oldText was not found in ${path}`)
        if (occurrences > 1 && args?.replaceAll !== true) {
          throw new Error(`oldText occurs ${occurrences} times in ${path}; pass a longer unique string or set replaceAll=true`)
        }
        // Function replacer: `newText` must land verbatim. A string replacement
        // would interpret `$$`, `$&`, `` $` `` and `$'`, silently corrupting
        // edits that contain those sequences.
        const next = args?.replaceAll === true
          ? source.split(oldText).join(newText)
          : source.replace(oldText, () => newText)
        if (byteLength(next) > cap) throw new Error(`edited file would exceed the ${cap}-byte write limit`)
        const written = await writeRemoteFile({ runtime, server, path, content: next, dialect })
        recordFileActivity({
          recordActivity,
          server,
          sessionId,
          startedAt,
          command: `remote_edit ${path}`,
          outcome: 'success',
        })
        const modeNote =
          written?.atomic === true
            ? ', atomic replace'
            : written?.fallback === 'backup-replace'
              ? ', existing file replaced via backup move (not atomic on this server)'
              : ''
        return {
          text: renderHeader({
            server,
            path,
            extra: [`replacements: ${args?.replaceAll === true ? occurrences : 1}${modeNote}`],
          }).join('\n'),
        }
      } catch (error) {
        recordFileActivity({
          recordActivity,
          server,
          sessionId,
          startedAt,
          command: `remote_edit ${String(args?.path ?? '')}`,
          outcome: `failed (${describeError(error)})`,
        })
        throw error
      }
    },
  })
}

async function walkRemote({ runtime, server, root, pattern, maxDepth, maxResults }) {
  const results = []
  const queue = [{ directory: root, relative: '', depth: 0 }]
  let visited = 0
  while (queue.length > 0 && results.length < maxResults && visited < maxResults * 20) {
    const current = queue.shift()
    let entries
    try {
      entries = await runtime.sftpList(server, current.directory)
    } catch (error) {
      if (current.depth === 0) throw error
      continue
    }
    for (const entry of Array.isArray(entries) ? entries : []) {
      if (!entry || entry.type === 'link' || typeof entry.name !== 'string') continue
      visited += 1
      const relative = joinRelative(current.relative, entry.name)
      const path = entry.path ?? joinRemotePath(current.directory, entry.name)
      if (entry.type === 'dir') {
        if (current.depth < maxDepth) queue.push({ directory: path, relative, depth: current.depth + 1 })
      } else if (matchesGlob(pattern, relative)) {
        results.push({ path, relative, type: entry.type })
        if (results.length >= maxResults) break
      }
    }
  }
  // The visited cap is a budget guard against pathological trees; if the walk
  // exited with directories still queued, the results are INCOMPLETE and the
  // caller must be told — "(no matches)" would be a lie in that case.
  return { results, truncated: results.length >= maxResults || queue.length > 0 }
}

export function createRemoteGlobTool({ runtime, config, loadInventory, recordActivity }) {
  return defineTool({
    name: REMOTE_GLOB_TOOL_NAME,
    description:
      'Find files on a managed remote resource by glob through SFTP. Supports *, ? and **. Search path defaults to the remote home; symlinks are not followed; depth and result count are capped.',
    parameters: {
      server: { type: 'string', required: true, description: 'Managed resource name or id.' },
      pattern: { type: 'string', required: true, description: 'Glob pattern, e.g. "**/*.log" or "etc/*.conf".' },
      path: { type: 'string', description: 'Directory to search; defaults to the remote home directory.' },
      maxResults: { type: 'number', description: 'Optional result cap (clamped by plugin config).' },
      maxDepth: { type: 'number', description: 'Optional recursion depth (clamped by plugin config).' },
    },
    output: textOut,
    isConcurrencySafe: () => true,
    async execute(args, exec) {
      const startedAt = Date.now()
      const server = loadServer({ loadInventory, serverRef: args?.server, toolName: 'remote_glob' })
      const sessionId = sessionKeyOf(exec)
      try {
        const dialect = await resolveDialect(server, runtime)
        const root = args?.path
          ? await resolveRemotePath({ runtime, server, rawPath: args.path, dialect })
          : await resolveRemotePath({ runtime, server, rawPath: '~', dialect })
        const pattern = String(args?.pattern ?? '').trim()
        if (!pattern) throw new Error('pattern is required')
        const maxResults = integerIn(args?.maxResults, config?.remoteGlobMaxResults ?? 200, 1, MAX_RESULTS_HARD_LIMIT)
        const maxDepth = integerIn(args?.maxDepth, config?.remoteGlobMaxDepth ?? 4, 0, MAX_DEPTH_HARD_LIMIT)
        const walked = await walkRemote({ runtime, server, root, pattern, maxDepth, maxResults })
        const lines = renderHeader({
          server,
          path: root,
          extra: [`pattern: ${pattern}`, `matches: ${walked.results.length}`],
        })
        if (walked.results.length === 0) lines.push('(no matches)')
        else for (const match of walked.results) lines.push(match.path)
        if (walked.truncated) lines.push('[results truncated by the configured limit]')
        recordFileActivity({
          recordActivity,
          server,
          sessionId,
          startedAt,
          command: `remote_glob ${pattern}`,
          outcome: 'success',
        })
        return { text: lines.join('\n') }
      } catch (error) {
        recordFileActivity({
          recordActivity,
          server,
          sessionId,
          startedAt,
          command: `remote_glob ${String(args?.pattern ?? '')}`,
          outcome: `failed (${describeError(error)})`,
        })
        throw error
      }
    },
  })
}

function shellQuote(value) {
  return `'${String(value ?? '').replace(/'/g, "'\\''")}'`
}

function powershellQuote(value) {
  return `'${String(value ?? '').replace(/'/g, "''")}'`
}

function posixGrepCommand({ path, pattern, ignoreCase, maxResults }) {
  const flags = ['-R', '-I', '-n', '-E']
  if (ignoreCase === true) flags.push('-i')
  return [
    `grep ${flags.join(' ')} --exclude-dir=.git --exclude-dir=node_modules -e ${shellQuote(pattern)} -- ${shellQuote(path)}`,
    `head -n ${maxResults}`,
  ].join(' | ')
}

function windowsGrepScript({ path, pattern, ignoreCase, maxResults }) {
  const caseSwitch = ignoreCase === true ? '' : ' -CaseSensitive'
  return [
    `$path = ${powershellQuote(path)}`,
    `$item = Get-Item -LiteralPath $path -ErrorAction SilentlyContinue`,
    `if ($null -eq $item) { Write-Error ('path not found: ' + $path); exit 3 }`,
    `if ($item.PSIsContainer) { $files = @(Get-ChildItem -LiteralPath $path -Recurse -File -ErrorAction SilentlyContinue) } else { $files = @($item) }`,
    `$files | Select-String -Pattern ${powershellQuote(pattern)}${caseSwitch} | Select-Object -First ${maxResults} | ForEach-Object { "$($_.Path):$($_.LineNumber):$($_.Line)" }`,
  ].join('\n')
}

export function createRemoteGrepTool({ runtime, config, loadInventory, recordActivity }) {
  return defineTool({
    name: REMOTE_GREP_TOOL_NAME,
    description:
      'Search text in files on a managed remote resource. Uses grep on POSIX targets and Select-String on Windows targets; the path may be a file or directory and results are capped. Binary files are skipped on POSIX.',
    parameters: {
      server: { type: 'string', required: true, description: 'Managed resource name or id.' },
      pattern: { type: 'string', required: true, description: 'Pattern to search for (POSIX extended regex / PowerShell regex).' },
      path: { type: 'string', description: 'File or directory to search; defaults to the remote home directory.' },
      ignoreCase: { type: 'boolean', description: 'Case-insensitive search.' },
      maxResults: { type: 'number', description: 'Optional result cap (clamped by plugin config).' },
    },
    output: textOut,
    isConcurrencySafe: () => true,
    async execute(args, exec) {
      const startedAt = Date.now()
      const server = loadServer({ loadInventory, serverRef: args?.server, toolName: 'remote_grep' })
      const sessionId = sessionKeyOf(exec)
      try {
        const dialect = await resolveDialect(server, runtime)
        const path = args?.path
          ? await resolveRemotePath({ runtime, server, rawPath: args.path, dialect })
          : await resolveRemotePath({ runtime, server, rawPath: '~', dialect })
        const pattern = String(args?.pattern ?? '')
        if (!pattern) throw new Error('pattern is required')
        if (pattern.includes('\n') || pattern.includes('\r')) throw new Error('pattern must not contain newlines')
        const maxResults = integerIn(args?.maxResults, config?.remoteGrepMaxResults ?? 200, 1, MAX_RESULTS_HARD_LIMIT)
        let command
        if (dialect === 'windows') {
          const built = win32Adapter.buildCommand(
            windowsGrepScript({ path, pattern, ignoreCase: args?.ignoreCase === true, maxResults }),
            undefined,
            server,
          )
          if (built?.error !== undefined) throw new Error(built.error)
          command = built.command
        } else {
          // Validate the root first so a missing path is an error rather than
          // an empty "no matches" result.
          await runtime.sftpStat(server, path)
          command = posixGrepCommand({ path, pattern, ignoreCase: args?.ignoreCase === true, maxResults })
        }
        const result = await runtime.exec(server, command, {
          timeoutMs: config?.commandTimeoutMs ?? 120000,
          signal: exec?.signal,
          readOnly: true,
          cap: config?.maxOutputBytes ?? 102400,
          stderrCap: config?.maxStderrBytes ?? 16384,
        })
        const exitCode = Number.isInteger(result?.exitCode) ? result.exitCode : null
        if (exitCode !== null && exitCode > 1 && dialect !== 'windows') {
          throw new Error(`remote grep failed (exit ${exitCode}): ${result?.stderr || 'no stderr'}`)
        }
        const stdout = typeof result?.stdout === 'string' ? result.stdout : ''
        const lines = renderHeader({
          server,
          path,
          extra: [`pattern: ${pattern}`, `matches: ${stdout.trim() ? stdout.trim().split('\n').length : 0}`],
        })
        lines.push(stdout.trim() ? stdout.replace(/\n$/, '') : '(no matches)')
        // grep exits 0/1 behind `head` but still reports per-directory
        // warnings (permission denied, removed files, binary skips) on
        // stderr; surfacing the first line keeps searches debuggable.
        const stderrText = typeof result?.stderr === 'string' ? result.stderr.trim() : ''
        if (stderrText) {
          const stderrLines = stderrText.split('\n')
          const more = stderrLines.length > 1 ? ` (+${stderrLines.length - 1} more stderr lines)` : ''
          lines.push(`[stderr] ${stderrLines[0].slice(0, 200)}${more}`)
        }
        if (result?.truncated?.stdout === true) lines.push('[stdout truncated by the plugin output cap]')
        recordFileActivity({
          recordActivity,
          server,
          sessionId,
          startedAt,
          command: `remote_grep ${pattern}`,
          outcome: describeResultOutcome(result),
        })
        return { text: lines.join('\n') }
      } catch (error) {
        recordFileActivity({
          recordActivity,
          server,
          sessionId,
          startedAt,
          command: `remote_grep ${String(args?.pattern ?? '')}`,
          outcome: `failed (${describeError(error)})`,
        })
        throw error
      }
    },
  })
}

/** Build all five definitions in the canonical registration order. */
export function createRemoteFileTools({ runtime, config, loadInventory, recordActivity }) {
  return [
    createRemoteReadTool({ runtime, config, loadInventory, recordActivity }),
    createRemoteWriteTool({ runtime, config, loadInventory, recordActivity }),
    createRemoteEditTool({ runtime, config, loadInventory, recordActivity }),
    createRemoteGlobTool({ runtime, config, loadInventory, recordActivity }),
    createRemoteGrepTool({ runtime, config, loadInventory, recordActivity }),
  ]
}
