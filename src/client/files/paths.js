import { icon } from '../ui/controls.js'
import { h } from '../platform.js'

// ── remote files (SFTP) ─────────────────────────────────────────────
// Luminax reference: features/terminal-workspace/remote-file-tree.tsx +
// dir-contents.tsx + file-channel.ts. Ported in the servers-manager shell:
// DSH toolbar band, card rows, inline dialogs, preview/edit below the list.
const refreshingIcon = () => icon(12, [h('path', { d: 'M20 12a8 8 0 1 1-2.34-5.66' }), h('polyline', { points: '20 4 20 10 14 10' })])

function filesFormatBytes(value) {
  const size = Number(value)
  if (!Number.isFinite(size) || size < 0) return '—'
  if (size < 1024) return `${size} B`
  const units = ['KiB', 'MiB', 'GiB', 'TiB']
  let v = size
  let i = -1
  do { v /= 1024; i += 1 } while (v >= 1024 && i < units.length - 1)
  return `${v >= 10 ? Math.round(v) : v.toFixed(1)} ${units[i]}`
}

function filesFormatTime(seconds) {
  const value = Number(seconds)
  if (!Number.isFinite(value) || value <= 0) return ''
  const date = new Date(value * 1000)
  const pad = (n) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

const FILES_IMAGE_TYPES = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif',
  webp: 'image/webp', bmp: 'image/bmp', ico: 'image/x-icon', svg: 'image/svg+xml',
}

/**
 * Grid-view thumbnails reuse `/sftp/read` with a tighter budget than the
 * 5 MiB preview cap: two mebibytes keeps a whole grid cheap on slow links
 * while covering screenshots and most web images; anything larger keeps
 * its file-type icon instead of paying for a download it cannot finish.
 */
const FILES_THUMB_MAX_BYTES = 2 * 1024 * 1024
/** At most three thumbnail reads share the connection pool at a time. */
const FILES_THUMB_CONCURRENCY = 3

/** Delimited text rendered as a grid; the value is the field separator. */
const FILES_TABLE_TYPES = { csv: ',', tsv: '\t' }
const FILES_TABLE_MAX_ROWS = 500
const FILES_TABLE_MAX_COLUMNS = 40

/**
 * The exclusion list DSH's own workspace search ships with. The rules are
 * literal names/paths, so the local page keeps the same results as the
 * native files page instead of searching `node_modules` or `.git`.
 */
const FILES_SEARCH_EXCLUDED = [
  '.git', '.hg', '.next', '.pnpm-store', '.svn', '.turbo', '.yarn', 'build', 'coverage', 'dist', 'node_modules',
  '.DS_Store', '.Spotlight-V100', '.Trashes', '.fseventsd', 'Thumbs.db', 'desktop.ini', '$RECYCLE.BIN', 'System Volume Information',
]

function filesExtension(name) {
  const text = String(name || '')
  const dot = text.lastIndexOf('.')
  return dot >= 0 ? text.slice(dot + 1).toLowerCase() : ''
}

/** Windows drive/UNC roots use `\`, everything else uses `/`. */
function pathSeparatorFor(value) {
  const text = String(value || '')
  return /^[A-Za-z]:[\\/]/.test(text) || text.startsWith('\\\\') ? '\\' : '/'
}

/** Join a directory and a child name with the separator that directory uses. */
function joinRemotePath(dir, name) {
  const sep = pathSeparatorFor(dir)
  const base = String(dir || sep).replace(/[\\/]+$/, '')
  return base === '' || base === sep ? `${sep}${name}` : `${base}${sep}${name}`
}

/** Parent directory; drive roots stay `C:\` instead of becoming `C:`. */
function parentRemotePath(value) {
  const trimmed = String(value || '/').replace(/[\\/]+$/, '')
  if (trimmed === '' || trimmed === '/') return '/'
  if (/^[A-Za-z]:$/.test(trimmed)) return `${trimmed}\\`
  const index = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\'))
  if (index > 0 && /^[A-Za-z]:$/.test(trimmed.slice(0, index))) return trimmed.slice(0, index + 1)
  return index <= 0 ? pathSeparatorFor(trimmed) : trimmed.slice(0, index)
}

/** Last path segment, separator-agnostic. */
function baseNameOf(value) {
  const trimmed = String(value || '').replace(/[\\/]+$/, '')
  const index = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\'))
  return index >= 0 ? trimmed.slice(index + 1) : trimmed
}

// ── cross-platform path comparison ────────────────────────────────────
// Drive letters and UNC hosts are case-insensitive and may arrive with
// either separator, so every comparison below normalizes separators first
// and folds the case of Windows-shaped roots only.
const DRIVE_ROOT_RE = /^[A-Za-z]:[\\/]/

/** True when `value` names an absolute path on any supported platform. */
function isAbsoluteFilePath(value) {
  const text = String(value || '').trim()
  if (text === '') return false
  return text.startsWith('/') || text.startsWith('\\') || DRIVE_ROOT_RE.test(text)
}

/** `C:/a/b` → `C:/a/b` (folded), `C:\a\b` → `C:/a/b`, `/a//b/` → `/a/b`. */
function normalizeFilePath(value) {
  const raw = String(value || '').trim()
  // A UNC share starts with two separators. Collapsing that run would turn
  // `\\host\share` into `/host/share`, which reads as a POSIX path and
  // loses the case folding Windows shares need, so restore the prefix.
  const unc = /^[\\/]{2}/.test(raw)
  let text = raw.replace(/[\\/]+/g, '/').replace(/\/+$/, '')
  if (text === '') return '/'
  if (unc && !text.startsWith('//')) text = `//${text.replace(/^\/+/, '')}`
  const folded = /^[A-Za-z]:/.test(text) || (unc && text.startsWith('//')) ? text.toLowerCase() : text
  return folded
}

/**
 * Path of `value` relative to `root`, or `null` when it is not inside it.
 * The comparison is segment-aware: `/a/b` never matches `/a/bc`, and
 * `C:/x` matches `c:\x` because Windows paths are case-insensitive.
 *
 * Only the comparison is folded: the returned segments keep the casing the
 * caller wrote, otherwise Windows breadcrumbs would render `Users\Duobao`
 * as `users\duobao`.
 */
function relativeToRoot(value, root) {
  const next = normalizeFilePath(value)
  const base = normalizeFilePath(root)
  if (base === '/') return next.startsWith('/') ? next.slice(1) : null
  if (next === base) return ''
  if (!next.startsWith(`${base}/`)) return null
  const skip = base.split('/').filter(Boolean).length
  return String(value || '')
    .replace(/[\\/]+/g, '/')
    .replace(/^\/+/, '')
    .split('/')
    .filter(Boolean)
    .slice(skip)
    .join('/')
}

/** True when `value` is `root` itself or lives below it. */
function isWithinFilePath(value, root) {
  return relativeToRoot(value, root) !== null
}

/** Nesting depth of a possibly-windows relative path (`a\b` → 1). */
function filePathDepth(value) {
  const parts = String(value || '').split(/[\\/]+/).filter(Boolean)
  return parts.length > 0 ? parts.length - 1 : 0
}

/** Directory portion of a possibly-windows relative path. */
function dirNameOf(value) {
  const text = String(value || '').replace(/[\\/]+$/, '')
  const index = Math.max(text.lastIndexOf('/'), text.lastIndexOf('\\'))
  return index > 0 ? text.slice(0, index) : ''
}

export { FILES_IMAGE_TYPES, FILES_SEARCH_EXCLUDED, FILES_TABLE_MAX_COLUMNS, FILES_TABLE_MAX_ROWS, FILES_TABLE_TYPES, FILES_THUMB_CONCURRENCY, FILES_THUMB_MAX_BYTES, baseNameOf, dirNameOf, filePathDepth, filesExtension, filesFormatBytes, filesFormatTime, isAbsoluteFilePath, isWithinFilePath, joinRemotePath, parentRemotePath, pathSeparatorFor, refreshingIcon, relativeToRoot }
